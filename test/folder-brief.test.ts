/**
 * What a conversation without a mainline is told about its folder: the hand-off notes in it and the
 * latest conversations there, so that work left in one of them can be picked up.
 */
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Scanner } from "../src/backend/scanner.js";
import { run, type CliIo } from "../src/cli/main.js";
import { folderBrief, NOTE, type FolderNote } from "../src/core/folder-brief.js";
import { emptyStateV2, type Conversation, type StateV2 } from "../src/core/conversation.js";
import { emptyIndex, NO_START, normalizeIndex, type RefIndex, type ScanRecord } from "../src/core/refs.js";
import type { ApiTurn, ExternalApi, ListedThread } from "../src/node/external-api.js";
import { folderKey, folderKeys, lookInto } from "../src/node/folder.js";
import { readIndex, refsPaths, updateIndex } from "../src/node/refs-store.js";
import { storePaths, updateState } from "../src/node/store.js";

const day = (date: string) => Date.parse(`2026-12-${date}T12:00:00Z`);
const KEY = folderKey("/work/商店官网");

function add(state: StateV2, index: RefIndex, threadId: string, at: number, conversation: Partial<Conversation> = {}, record: Partial<ScanRecord> = {}): void {
  state.conversations[threadId] = { threadId, title: `对话 ${threadId}`, tags: [], status: "active", milestones: [], spinoffs: [], createdAt: 1, updatedAt: 1, ...conversation };
  index.threads[threadId] = { turns: 1, updatedAt: new Date(at).toISOString(), scannedAt: 1, cwd: "商店官网", folder: KEY, ...record };
}

describe("folderBrief", () => {
  let state: StateV2;
  let index: RefIndex;
  beforeEach(() => {
    state = emptyStateV2();
    index = emptyIndex();
  });
  const brief = (notes: FolderNote[] = []) => folderBrief(state, index, "me", { key: KEY, name: "商店官网", notes }, day("28"));
  const ids = (notes?: FolderNote[]) => brief(notes)?.conversations.map(({ threadId }) => threadId);

  it("lists the folder's latest conversations, four at most, with where each stands", () => {
    for (const [offset, id] of ["a", "b", "c", "d", "e"].entries()) add(state, index, id, day(`1${offset}`));
    state.conversations.e!.milestones = [
      { id: "1", title: "定布局", state: "done", tasks: [] },
      { id: "2", title: "接上支付", state: "current", tasks: [] },
    ];
    expect(ids()).toEqual(["e", "d", "c", "b"]);
    expect(brief()!.conversations[0]).toEqual({ threadId: "e", title: "对话 e", at: day("14"), done: 1, total: 2, current: "接上支付" });
  });

  it("does not take another folder of the same name for this one", () => {
    add(state, index, "elsewhere", day("20"), {}, { folder: folderKey("/other/商店官网") });
    add(state, index, "unknown", day("20"));
    delete index.threads.unknown!.folder;
    expect(brief()).toBeUndefined();
  });

  it("leaves out this conversation, finished and archived ones, child conversations and those on other computers", () => {
    add(state, index, "me", day("20"));
    add(state, index, "done", day("19"), { status: "done" });
    add(state, index, "child", day("18"), { parentId: "a" });
    add(state, index, "remote", day("17"), {}, { hostId: "remote-peer:1" });
    add(state, index, "archived", day("16"), {}, { unlisted: true });
    add(state, index, "a", day("10"), { status: "paused" });
    expect(ids()).toEqual(["a"]);
  });

  it("counts copies of one conversation once: the one that moved last", () => {
    add(state, index, "original", day("10"), {}, { start: "1".repeat(16), turns: 200 });
    add(state, index, "fork", day("15"), {}, { start: "1".repeat(16), turns: 30 });
    add(state, index, "older", day("09"), {}, { start: "1".repeat(16), turns: 300 });
    add(state, index, "other", day("12"), {}, { start: "2".repeat(16) });
    expect(ids()).toEqual(["fork", "other"]);
    // When that one is finished, the next one of them counts.
    state.conversations.fork!.status = "done";
    expect(ids()).toEqual(["other", "original"]);
  });

  it("takes no conversations without a first reply for copies of each other", () => {
    add(state, index, "a", day("10"), {}, { start: NO_START });
    add(state, index, "b", day("11"), {}, { start: NO_START });
    expect(ids()).toEqual(["b", "a"]);
  });

  it("names the newest hand-off notes, and then only conversations that moved after the newest", () => {
    add(state, index, "before", day("10"));
    add(state, index, "after", day("20"));
    const notes = [
      { name: "HANDOFF.md", at: day("01") },
      { name: "接续简报_1215.md", at: day("15") },
      { name: "交接_旧.md", at: day("02") },
    ];
    expect(brief(notes)!.notes.map(({ name }) => name)).toEqual(["接续简报_1215.md", "交接_旧.md"]);
    expect(ids(notes)).toEqual(["after"]);
  });

  it("is nothing for a folder with neither", () => {
    expect(brief()).toBeUndefined();
  });

  it("knows hand-off notes by their names", () => {
    for (const name of ["接续简报_20261228.md", "交接.md", "HANDOFF.md", "handoff-2026.txt", "hand-off.md"]) expect(NOTE.test(name), name).toBe(true);
    for (const name of ["._接续简报.md", "README.md", "接续简报.docx", "handler.md", "my handoff.md"]) expect(NOTE.test(name), name).toBe(false);
  });
});

describe("looking into a folder", () => {
  let root: string;
  beforeEach(async () => {
    root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mainline-look-")));
  });
  afterEach(async () => {
    delete process.env.NODE_OPTIONS;
    await rm(root, { recursive: true, force: true });
  });

  it("follows links, so that two ways to one folder are the same, and leaves out what is no readable file", async () => {
    await mkdir(path.join(root, "real"));
    await symlink(path.join(root, "real"), path.join(root, "link"));
    await writeFile(path.join(root, "real/HANDOFF.md"), "…");
    await mkdir(path.join(root, "real/交接.md"));
    await symlink(path.join(root, "gone"), path.join(root, "real/接续.md"));
    const [look] = await lookInto([path.join(root, "link")], { waitMs: 20_000, note: NOTE });
    expect(look!.real).toBe(path.join(root, "real"));
    expect(look!.notes.map(({ name }) => name)).toEqual(["HANDOFF.md"]);
    const keys = await folderKeys([path.join(root, "link"), path.join(root, "real"), path.join(root, "gone")]);
    expect(keys.get(path.join(root, "link"))).toBe(keys.get(path.join(root, "real")));
    expect(keys.get(path.join(root, "gone"))).toBeNull();
  });

  it("does not mind what a preloaded module prints", async () => {
    await writeFile(path.join(root, "loud.cjs"), `process.stdout.write("[dotenv] injected 3\\n7\\nnull\\n")`);
    process.env.NODE_OPTIONS = `--require ${path.join(root, "loud.cjs")}`;
    expect((await lookInto([root], { waitMs: 20_000 })).map(({ real }) => real)).toEqual([root]);
  });

  it("lets go of a folder that takes too long, and keeps what was known by then", async () => {
    await writeFile(path.join(root, "slow.cjs"), `const fs=require("node:fs"),real=fs.realpathSync.native;fs.realpathSync.native=(p)=>{if(String(p).endsWith("slow"))Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20000);return real(p)}`);
    process.env.NODE_OPTIONS = `--require ${path.join(root, "slow.cjs")}`;
    const began = Date.now();
    const looks = await lookInto([root, path.join(root, "slow")], { waitMs: 3000 });
    expect(looks.map(({ folder }) => folder)).toEqual([root]);
    expect(Date.now() - began).toBeLessThan(10_000);
    // For the index it goes on after the one that hangs, which gets no entry.
    const keys = await folderKeys([root, path.join(root, "slow"), os.tmpdir()], 3000);
    expect([...keys.keys()]).toEqual([root, os.tmpdir()]);
  }, 30_000);
});

describe("the index", () => {
  it("keeps what tells folders and copies apart, and what codexhost no longer lists", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mainline-index-"));
    try {
      const turn = (user: string, agent: string, status = "completed"): ApiTurn => ({ turnNumber: 1, status, messages: [{ role: "user", text: user }, { role: "agent", text: agent }] });
      const turns: Record<string, ApiTurn> = { a: turn("继续", "好"), copy: turn("继续", "好"), same: turn("继续", "先看数据"), begun: turn("继续", "", "running"), away: turn("继续", "好"), silent: turn("继续", " "), old: turn("继续", "好"), settled: turn("继续", "好") };
      let listed: ListedThread[] = Object.keys(turns).map((threadId) => ({ threadId, updatedAt: "2026-12-01T00:00:00Z", cwd: threadId === "a" ? "/x/商店官网" : "/y/商店官网", ...(threadId === "away" ? { hostId: "remote-peer:1" } : {}) }));
      const api = { listThreads: async () => ({ threads: listed, nextCursor: null }), readTurns: async (id: string) => ({ totalTurns: 1, turns: [turns[id]!] }) } as unknown as ExternalApi;
      let mounted = true;
      // "old" was read by an earlier version, which kept neither.
      await updateIndex(refsPaths(dir), (draft) => {
        draft.threads.old = { turns: 1, updatedAt: "2026-12-01T00:00:00Z", scannedAt: 1, cwd: "商店官网" };
        draft.threads.settled = { turns: 1, updatedAt: "2026-12-01T00:00:00Z", scannedAt: 1, cwd: "商店官网" };
      });
      const scan = async () => {
        const scanner = new Scanner(api, refsPaths(dir), { info: () => undefined, error: () => undefined }, { recentEveryMs: () => 60_000, pauseMs: 0, keep: () => ["a"], briefed: () => ["old", "a"], folderKeys: async (folders) => new Map(folders.map((folder) => [folder, mounted ? folderKey(folder) : null])) });
        for (let round = 0; round < 14; round += 1) await scanner.tick();
        await scanner.stop();
        return (await readIndex(refsPaths(dir))).threads;
      };
      const threads = await scan();
      expect(threads.a!.folder).toBe(folderKey("/x/商店官网"));
      expect(threads.copy!.folder).toBe(folderKey("/y/商店官网"));
      expect(threads.away!.folder).toBeUndefined();
      expect(threads.a!.start).toMatch(/^[0-9a-f]{16}$/u);
      expect(threads.copy!.start).toBe(threads.a!.start);
      expect(threads.same!.start).not.toBe(threads.a!.start);
      expect(threads.begun?.start).toBeUndefined();
      expect(threads.silent!.start).toBe(NO_START);
      // What an earlier version left out is made up for: every folder, and the first turn of what can be listed.
      expect(threads.old).toMatchObject({ folder: folderKey("/y/商店官网"), start: threads.a!.start });
      expect(threads.settled!.folder).toBe(folderKey("/y/商店官网"));
      expect(threads.settled!.start).toBeUndefined();
      expect(threads.a!.unlisted).toBeUndefined();
      listed = listed.filter(({ threadId }) => threadId !== "a");
      mounted = false; // the disk the folders are on is not plugged in
      const later = await scan();
      expect(later.a!.unlisted).toBe(true);
      expect(later.copy!.folder).toBe(folderKey("/y/商店官网"));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("reads the new fields only when they are well formed", () => {
    const record = { turns: 1, updatedAt: "x", scannedAt: 1 };
    const { threads } = normalizeIndex({ version: 1, threads: { a: { ...record, folder: KEY, start: KEY, unlisted: true }, b: { ...record, folder: "/Users/me", start: 5, unlisted: "yes" } } });
    expect(threads.a).toMatchObject({ folder: KEY, start: KEY, unlisted: true });
    expect(threads.b).toEqual(record);
  });
});

describe("at the start of a conversation", () => {
  const ID = "aaaaaaaa-0000-4000-8000-000000000001";
  let root: string;
  let data: string;
  let folder: string;
  beforeEach(async () => {
    root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mainline-folder-")));
    data = path.join(root, "data");
    folder = path.join(root, "商店官网");
    await mkdir(data);
    await mkdir(folder);
    await put({ title: "重做结算页" }, day("10"));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function put(conversation: Partial<Conversation>, at: number): Promise<void> {
    await updateState(storePaths(data), (draft) => add(draft, emptyIndex(), ID, at, conversation));
    await updateIndex(refsPaths(data), (draft) => add(emptyStateV2(), draft, ID, at, {}, { folder: folderKey(folder) }));
  }

  async function cli(argv: string[], options: { cwd?: () => string; stdin?: Record<string, unknown>; env?: Record<string, string>; lang?: string } = {}): Promise<string> {
    let out = "";
    const io: CliIo = {
      env: { MAINLINE_DATA_DIR: data, LANG: options.lang ?? "zh_CN.UTF-8", CODEXHOST_THREAD_ID: "t1", HOME: root, ...options.env },
      stdout: (text) => {
        out += text;
      },
      stderr: () => {},
      now: () => day("20"),
      folderWaitMs: 20_000,
      cwd: options.cwd ?? (() => folder),
      ...(options.stdin ? { readStdin: async () => JSON.stringify(options.stdin) } : {}),
    };
    expect(await run(argv, io)).toBe(0);
    return out;
  }
  const hook = async (stdin: Record<string, unknown> = {}, lang?: string) => {
    const out = await cli(["hook", "claude-prompt"], { stdin: { prompt: "接着做", session_id: "s1", cwd: folder, ...stdin }, cwd: () => "/", ...(lang ? { lang } : {}) });
    return out ? (JSON.parse(out) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput.additionalContext : "";
  };

  it("tells Claude Code (the hook) and Codex (mainline show) about the folder, once", async () => {
    await writeFile(path.join(folder, "接续简报_1205.md"), "…");
    await utimes(path.join(folder, "接续简报_1205.md"), day("05") / 1000, day("05") / 1000);
    for (const text of [await hook(), await cli(["show"])]) {
      expect(text).toContain("「商店官网」");
      expect(text).toContain("接续简报_1205.md（12-05）");
      expect(text).toContain("「重做结算页」（12-10）");
      expect(text).toContain(ID);
      expect(text).toContain("codexhost thread read <编号>");
      expect(text).toContain("没提到就不用管");
    }
    expect(await hook()).toBe("");
  });

  it("says it in English too, and names the year of an old one", async () => {
    await put({ title: "重做结算页" }, Date.parse("2025-12-10T12:00:00Z"));
    const text = await hook({}, "en_US.UTF-8");
    expect(text).toContain('"重做结算页" (2025-12-10)');
    expect(text).toContain("codexhost thread read <id>");
  });

  it("names a hand-off note in full, however long", async () => {
    const name = `handoff-${"refactor-the-login-page-".repeat(5)}.md`;
    await writeFile(path.join(folder, name), "…");
    expect(await hook()).toContain(name);
  });

  it("masks secrets in what it says of another conversation", async () => {
    const secret = `ghp_${"a1B2".repeat(9)}`;
    await put({ title: `部署 ${secret}`, milestones: [{ id: "1", title: `用 ${secret}`, state: "current", tasks: [] }] }, day("10"));
    const text = await hook();
    expect(text).toContain("部署");
    expect(text).not.toContain(secret.slice(0, 20));
  });

  it("says nothing of this folder when asked about another conversation", async () => {
    expect(await cli(["show", "--full", "--thread", "bbbbbbbb-0000-4000-8000-000000000002"])).not.toContain("重做结算页");
    expect(await cli(["show", "--full"])).toContain("重做结算页");
  });

  it("says nothing of it once the conversation has a mainline, or when the setting is off", async () => {
    await writeFile(path.join(data, "settings.json"), JSON.stringify({ values: { folderBrief: false } }));
    expect(await hook()).not.toContain("重做结算页");
    await writeFile(path.join(data, "settings.json"), "{}");
    await cli(["new", "写发布说明"]);
    expect(await hook({ session_id: "s2" })).not.toContain("重做结算页");
  });

  it("says nothing in the home folder or in a folder codexhost made for one conversation", async () => {
    const dated = path.join(root, "2026-12-28", "商店官网");
    await mkdir(path.dirname(dated));
    await symlink(folder, dated);
    expect(await hook({ cwd: dated })).not.toContain("重做结算页");
    const home = await cli(["hook", "claude-prompt"], { stdin: { prompt: "x", session_id: "s3", cwd: folder }, env: { HOME: folder } });
    expect(home).not.toContain("重做结算页");
  });

  it("goes on without the notes when the folder cannot be read", async () => {
    await rm(folder, { recursive: true });
    expect(await hook()).toContain("「重做结算页」");
  });

  it("still answers when the folder it runs in was deleted", async () => {
    const gone = () => {
      throw new Error("ENOENT: uv_cwd");
    };
    expect(await cli(["show"], { cwd: gone })).toContain("约定");
    const out = await cli(["hook", "claude-prompt"], { cwd: gone, stdin: { prompt: "x", session_id: "s4" }, env: { CODEXHOST_THREAD_ID: "t2" } });
    expect(out).toContain("约定");
  });
});

it("documents the setting and what an agent is told", async () => {
  const manifest = JSON.parse(await readFile("manifest.json", "utf8")) as { settingsSchema: Array<{ key: string; default: unknown }>; details: Record<string, string> };
  expect(manifest.settingsSchema.find(({ key }) => key === "folderBrief")).toMatchObject({ type: "boolean", default: true });
  expect(manifest.details["zh-CN"]).toContain("会离开本机的有三样");
  expect(manifest.details.en).toContain("Three things leave it");
  const readme = await readFile("README.md", "utf8");
  expect(readme).toContain("同一文件夹");
  expect(readme).toContain("the same folder");
});
