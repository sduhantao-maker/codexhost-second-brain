/**
 * Where the summarizer looks for `claude` and `codex` (issue #1): on Windows, OpenAI's standalone
 * installer (install.ps1) puts codex.exe under %LOCALAPPDATA%\Programs\OpenAI\Codex\bin, and a
 * custom install folder is on PATH; neither was looked at, so a working Codex was "not found".
 * Made-up user names and folders only.
 */
import { describe, expect, it } from "vitest";
import { executableCandidates } from "../src/backend/models.js";

const HOME = "C:\\Users\\dev";
const WIN_ENV = { APPDATA: `${HOME}\\AppData\\Roaming`, LOCALAPPDATA: `${HOME}\\AppData\\Local`, PATH: "D:\\tools\\codex;C:\\Windows\\System32" };

describe("where claude and codex are looked for", () => {
  it("keeps local bin, standalone Codex and npm in order when Windows app data is redirected", () => {
    const env = { ...WIN_ENV, LOCALAPPDATA: "D:\\Local Data", APPDATA: "E:\\Roaming Data" };
    expect(executableCandidates("codex", "win32", env, HOME).slice(0, 3)).toEqual([
      `${HOME}\\.local\\bin\\codex.exe`,
      "D:\\Local Data\\Programs\\OpenAI\\Codex\\bin\\codex.exe",
      "E:\\Roaming Data\\npm\\codex.cmd",
    ]);
  });

  it("takes the local app data folder from the home when the variable is missing", () => {
    expect(executableCandidates("codex", "win32", { PATH: "" }, HOME)).toContain(`${HOME}\\AppData\\Local\\Programs\\OpenAI\\Codex\\bin\\codex.exe`);
  });

  it("takes an empty LOCALAPPDATA as missing, never as a folder relative to wherever it runs (PR #2)", () => {
    const list = executableCandidates("codex", "win32", { LOCALAPPDATA: "", PATH: "" }, HOME);
    expect(list).toContain(`${HOME}\\AppData\\Local\\Programs\\OpenAI\\Codex\\bin\\codex.exe`);
    expect(list.every((candidate) => /^[A-Z]:\\/u.test(candidate))).toBe(true);
  });

  it("does not look in OpenAI's folder for claude", () => {
    expect(executableCandidates("claude", "win32", WIN_ENV, HOME).some((candidate) => candidate.includes("OpenAI"))).toBe(false);
  });

  it("looks on PATH last, for an install in a folder of its own: codex.exe on Windows", () => {
    const list = executableCandidates("codex", "win32", WIN_ENV, HOME);
    expect(list.slice(-2)).toEqual(["D:\\tools\\codex\\codex.exe", "C:\\Windows\\System32\\codex.exe"]);
  });

  it("looks on PATH last elsewhere too, skipping folders that are not absolute", () => {
    const list = executableCandidates("codex", "darwin", { PATH: "/opt/tools/bin:relative/bin:" }, "/Users/dev");
    expect(list[0]).toBe("/Users/dev/.local/bin/codex");
    expect(list.at(-1)).toBe("/opt/tools/bin/codex");
    expect(list.some((candidate) => candidate.includes("relative"))).toBe(false);
  });
});
