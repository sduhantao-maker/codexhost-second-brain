/**
 * Looks into working folders from a process of its own. A disk that has to wake up, or a share that
 * is gone, can keep a read waiting for a long time, and Node cannot end before the read has: in the
 * hook that would hold up the user's message, in the backend every other file it reads.
 */
import { spawn } from "node:child_process";
import type { FolderNote } from "../core/folder-brief.js";
import { fingerprint } from "./context-record.js";

export interface FolderLook {
  folder: string;
  /** Its real path, so that two ways to one folder (a symbolic link) are the same; missing when it is not there now. */
  real?: string;
  /** Its files whose names match, when `note` was given. */
  notes: FolderNote[];
}

// One line per folder, as soon as it is known, in order: the first one missing is the one that hangs.
const SCRIPT = `
const fs = require("node:fs"), path = require("node:path");
const { folders, note } = JSON.parse(fs.readFileSync(0, "utf8"));
for (const folder of folders) {
  let real;
  const notes = [];
  try { real = fs.realpathSync.native(folder); } catch {}
  if (note) {
    let names = [];
    try { names = fs.readdirSync(folder).filter((name) => new RegExp(note, "iu").test(name)); } catch {}
    for (const name of names) try { const info = fs.statSync(path.join(folder, name)); if (info.isFile()) notes.push({ name, at: info.mtimeMs }); } catch {}
  }
  fs.writeSync(1, JSON.stringify({ folder, real, notes }) + "\\n");
}`;

/** One line of the answer; whatever else a preloaded module prints there is none. */
function readLook(line: string): FolderLook[] {
  try {
    const look = JSON.parse(line) as FolderLook | null;
    return typeof look?.folder === "string" && Array.isArray(look.notes) ? [look] : [];
  } catch {
    return [];
  }
}

/** What is known of `folders` after `waitMs` at most; those that took longer are missing. Never fails. */
export function lookInto(folders: readonly string[], options: { waitMs: number; note?: RegExp }): Promise<FolderLook[]> {
  return new Promise((resolve) => {
    let text = "";
    const child = spawn(process.execPath, ["-e", SCRIPT], { stdio: ["pipe", "pipe", "ignore"], detached: true, windowsHide: true });
    const finish = () => {
      clearTimeout(timer);
      child.kill("SIGKILL");
      // Not even a process that cannot be killed yet, because its read still waits, keeps this one alive.
      child.stdout.destroy();
      child.stdin.destroy();
      child.unref();
      resolve(text.split("\n").flatMap(readLook));
    };
    const timer = setTimeout(finish, options.waitMs);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      text += chunk;
    });
    child.on("error", finish);
    child.on("close", finish);
    child.stdin.on("error", () => undefined);
    child.stdin.end(JSON.stringify({ folders, ...(options.note ? { note: options.note.source } : {}) }));
  });
}

/** How the index names a folder: a short digest of its real path. Two folders with one name differ, and no path is stored. */
export const folderKey = (real: string): string => fingerprint(real);

const KEYS_WAIT_MS = 5000;
const KEYS_ROUNDS = 3;

/**
 * The keys of folders, for the backend: null for one that is not there now (a disk not plugged in),
 * and no entry for one that hangs. After such a one it goes on with the next, a few times.
 */
export async function folderKeys(folders: readonly string[], waitMs = KEYS_WAIT_MS): Promise<Map<string, string | null>> {
  const keys = new Map<string, string | null>();
  let rest = folders;
  for (let round = 0; rest.length && round < KEYS_ROUNDS; round += 1) {
    const looks = await lookInto(rest, { waitMs });
    for (const { folder, real } of looks) keys.set(folder, real === undefined ? null : folderKey(real));
    rest = rest.slice(looks.length + 1);
  }
  return keys;
}
