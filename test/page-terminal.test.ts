// @vitest-environment jsdom
/**
 * The overview in the terminal look (docs/superpowers/specs/2026-11-30-terminal-style-design.md):
 * "Needs you" on top, one merged state per row, the keys, the tags worth showing, and no emoji.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StateV2 } from "../src/core/conversation.js";
import type { ThreadInfo } from "../src/core/model.js";
import type { RefView } from "../src/core/refs.js";
import type { SnapshotResultV2 } from "../src/core/rpc.js";
import type { PageApi } from "../src/host/types.js";
import { mount } from "../src/page/index.js";
import { needsOf, rowState } from "../src/page/rows.js";
import { pageStrings } from "../src/page/strings.js";
import { NOW, ref42, refWidgets, sampleSearchResults, sampleSnapshot, sampleState, sampleView, T } from "./fixtures/v2.js";

type Respond = (method: string, params: unknown) => unknown;

const disposers: Array<() => void> = [];
beforeEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  vi.useRealTimers();
});

/** The page against a stand-in backend with the shared samples; `respond` answers first when it gives something. */
async function setup(options: { locale?: string; respond?: Respond; snapshot?: () => SnapshotResultV2 } = {}) {
  const invoke = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    const custom = options.respond?.(method, params);
    if (custom !== undefined) return custom;
    switch (method) {
      case "snapshot":
        return options.snapshot?.() ?? sampleSnapshot();
      case "conversation":
        return sampleView((params as { threadId: string }).threadId);
      case "search":
        return sampleSearchResults();
      case "refs.list":
        return { status: { conversations: { scanned: 2, listed: 2, done: true, unreadable: 0 }, refs: 2, github: { enabled: true } }, refs: [ref42, refWidgets] };
      case "favorites.list":
        return { items: [], titles: {}, total: 0 };
      case "integration.status":
        return [];
      default:
        return { ok: true };
    }
  });
  const api: PageApi = {
    id: "second-brain",
    apiVersion: 1,
    hostTarget: "desktop",
    locale: options.locale ?? "zh-CN",
    onLocaleChange: () => () => undefined,
    colorScheme: "light",
    onColorSchemeChange: () => () => undefined,
    signal: new AbortController().signal,
    storage: { get: async () => ({}), set: async (values) => values, onChange: () => () => undefined },
    backend: { invoke },
  };
  const root = document.createElement("div");
  document.body.append(root);
  disposers.push(await mount(root, api));
  await flush();
  const calls = (method: string) => invoke.mock.calls.filter(([name]) => name === method).map(([, params]) => params);
  return { root, invoke, calls };
}

async function flush(): Promise<void> {
  for (let round = 0; round < 4; round += 1) {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
    else await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** A key as a browser handles it: keydown where the focus is (the body when nothing has it); Enter or Space on a button then clicks it. */
async function press(key: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const target = document.activeElement ?? document.body;
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  if (!event.defaultPrevented && target.tagName === "BUTTON" && (key === "Enter" || key === " ")) (target as HTMLButtonElement).click();
  await flush();
  return event;
}

function buttonIn(scope: ParentNode, name: string): HTMLButtonElement {
  const button = [...scope.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === name || item.getAttribute("aria-label") === name);
  if (!button) throw new Error(`No button "${name}"`);
  return button;
}

function listenForOpen(): string[] {
  const opened: string[] = [];
  const listen = (event: Event) => {
    const detail = (event as CustomEvent<{ threadId: string; handled?: boolean }>).detail;
    detail.handled = true;
    opened.push(detail.threadId);
  };
  window.addEventListener("codexhost-mainline:open-thread", listen);
  disposers.push(() => window.removeEventListener("codexhost-mainline:open-thread", listen));
  return opened;
}

const needRows = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>(".mlp-need")];
const needRow = (root: ParentNode, kind: string, threadId: string) => root.querySelector<HTMLElement>(`.mlp-need[data-need="${kind}"][data-thread-id="${threadId}"]`)!;
const line = (root: ParentNode, threadId: string) => root.querySelector<HTMLElement>(`.mlp-node[data-thread-id="${threadId}"] > .mlp-row`)!;
const cursorKey = (root: ParentNode) => root.querySelector<HTMLElement>("[data-cursor]")?.dataset.rowKey;

// ---------------------------------------------------------------------------------------------

describe("the merged state of a row", () => {
  it("is the one that matters most: failed, waiting, running, summarizing, done, paused, idle", () => {
    expect(rowState("failed", "done", true)).toBe("failed");
    expect(rowState("failed", undefined)).toBe("failed");
    expect(rowState("waiting", "done", true)).toBe("waiting");
    expect(rowState("running", "done", true)).toBe("running");
    expect(rowState("idle", "done", true)).toBe("summarizing");
    expect(rowState("unknown", "done")).toBe("done");
    expect(rowState("idle", "paused")).toBe("paused");
    expect(rowState("idle", "active")).toBe("idle");
    expect(rowState(undefined, undefined)).toBe("idle");
  });

  it("shows as one glyph with its word: the dot matrix while running, ◐ when waiting, ✓ done, ○ paused, · idle", async () => {
    const snapshot = sampleSnapshot();
    snapshot.state!.conversations[T.other] = { ...snapshot.state!.conversations[T.main]!, threadId: T.other, title: "整理发布流程", status: "paused", spinoffs: [], updatedAt: NOW - 60_000 };
    snapshot.info![T.other] = { status: "idle" };
    const { root } = await setup({ snapshot: () => snapshot });
    const glyph = (threadId: string) => line(root, threadId).querySelector<HTMLElement>(".mlp-glyph")!;
    expect(glyph(T.main).dataset.state).toBe("running");
    expect(glyph(T.main).getAttribute("aria-label")).toBe("运行中");
    expect(glyph(T.main).querySelectorAll(".mlp-dots > i")).toHaveLength(9);
    root.querySelector<HTMLButtonElement>('[data-status-tab="paused"]')!.click();
    await flush();
    expect([glyph(T.other).dataset.state, glyph(T.other).textContent, glyph(T.other).getAttribute("role")]).toEqual(["paused", "○", "img"]);
    // The line itself: title, what it does now, reached/total, the bar, the age.
    const row = line(root, T.other);
    expect(row.querySelector(".mlp-row-current")?.textContent).toBe("维护者审查");
    expect(row.querySelector(".mlp-row-progress")?.textContent).toBe("2/4");
    expect(row.querySelector<HTMLElement>(".mlp-bar > i")!.style.width).toBe("50%");
    expect(row.querySelector(".mlp-row-time")?.textContent).toMatch(/^(刚刚|\d+[mhdy])$/u);
  });

  it("says it is summarizing after a summary is asked for here, until the new summary arrives", async () => {
    let state: StateV2 = sampleState();
    let version = 1;
    const { root } = await setup({ snapshot: () => ({ ...sampleSnapshot(), version: `v${version}`, state, info: { [T.main]: { status: "idle" } } }) });
    line(root, T.main).click();
    await flush();
    buttonIn(root.querySelector(".mlp-detail")!, "重新凝练").click();
    await flush();
    expect(line(root, T.main).dataset.state).toBe("summarizing");
    expect(line(root, T.main).querySelector(".mlp-row-current")?.textContent).toBe("凝练中…");
    expect(line(root, T.main).querySelector(".mlp-glyph")?.getAttribute("aria-label")).toBe("凝练中");
    // The new summary arrives with the next snapshot.
    state = sampleState();
    state.conversations[T.main]!.summary = { at: Date.now() + 1000, model: "claude-haiku" };
    version += 1;
    await vi.waitFor(() => expect(line(root, T.main).dataset.state).toBe("idle"), { timeout: 5000 });
    expect(line(root, T.main).querySelector(".mlp-row-current")?.textContent).toBe("维护者审查");
  });
});

// ---------------------------------------------------------------------------------------------

describe("a failed last turn", () => {
  /** The sample with the main conversation's last turn failed (codexhost: `failed`). */
  const failedSnapshot = () => {
    const snapshot = sampleSnapshot();
    snapshot.info![T.main] = { ...snapshot.info![T.main], status: "failed" };
    return snapshot;
  };

  it("comes first in Needs you, before the waiting ones", () => {
    const state = sampleState();
    const needs = needsOf({ state, info: { [T.child]: { status: "waiting" }, [T.main]: { status: "failed" }, [T.old]: { status: "idle" } } }, []);
    expect(needs.map((need) => [need.kind, need.threadId])).toEqual([
      ["failed", T.main],
      ["waiting", T.child],
      ["spinoff", T.main],
    ]);
  });

  it("is a row of Needs you, ✗ and why, and the line says it in words beside its ✗; Go opens it", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const { root } = await setup({ snapshot: failedSnapshot });
    const opened = listenForOpen();
    expect(needRows(root).map((row) => [row.dataset.need, row.querySelector(".mlp-need-title")?.textContent, row.querySelector(".mlp-why")?.textContent])).toEqual([
      ["failed", "修复结算页在窄屏下错位", "上一轮失败"],
      ["waiting", "修复手机端菜单图标和标题重叠", "等你回答"],
      ["news", "修复结算页在窄屏下错位", "#42 有新评论"],
      ["spinoff", "修复结算页在窄屏下错位", "引申问题：商品页的视频点开没反应"],
    ]);
    const glyph = needRow(root, "failed", T.main).querySelector<HTMLElement>(".mlp-glyph")!;
    expect([glyph.textContent, glyph.dataset.state, glyph.getAttribute("aria-label")]).toEqual(["✗", "failed", "失败"]);
    // No "Got it": the row goes when the conversation runs again.
    expect([...needRow(root, "failed", T.main).querySelectorAll("button")].map((button) => button.textContent)).toEqual(["修复结算页在窄屏下错位", "跳转"]);
    buttonIn(needRow(root, "failed", T.main), "跳转").click();
    await flush();
    expect(opened).toEqual([T.main]);
    // Its line in the list: ✗ named "失败", and the words where it says what it is doing.
    const row = line(root, T.main);
    expect(row.dataset.state).toBe("failed");
    const mark = row.querySelector<HTMLElement>(".mlp-glyph")!;
    expect([mark.textContent, mark.dataset.state, mark.getAttribute("aria-label")]).toEqual(["✗", "failed", "失败"]);
    expect(row.querySelector(".mlp-row-current")?.textContent).toBe("上一轮失败");
  });

  it("speaks English when the page does", async () => {
    const { root } = await setup({ locale: "en", snapshot: failedSnapshot });
    expect(needRow(root, "failed", T.main).querySelector(".mlp-why")?.textContent).toBe("Last turn failed");
    expect(line(root, T.main).querySelector(".mlp-glyph")?.getAttribute("aria-label")).toBe("Failed");
    expect(line(root, T.main).querySelector(".mlp-row-current")?.textContent).toBe("Last turn failed");
  });

  it("draws the ✗ in the danger colour, and its words in a colour that reads on a row under the cursor", () => {
    const css = readFileSync(path.resolve("src/page/style.css"), "utf8");
    expect(css).toMatch(/\n\.mlp-glyph\[data-state="failed"\] \{\s*color: var\(--sb-danger\);/u);
    expect(css).toMatch(/\n\.mlp-why\[data-need="failed"\] \{\s*color: var\(--sb-fg\);/u);
  });
});

// ---------------------------------------------------------------------------------------------

describe("Needs you", () => {
  const alert = (key: string, threadId: string, at: number, unseen = true): RefView => ({ ...ref42, key, number: Number(key.split("#")[1]), origin: { threadId, turn: 1 }, activity: { at, reason: "review", unseen } });

  it("lists waiting conversations, then unseen news by conversation, then open spin-offs, the newest first", () => {
    const state = sampleState();
    const info: Record<string, ThreadInfo> = { [T.child]: { status: "waiting" }, [T.main]: { status: "running" }, [T.old]: { status: "waiting" } };
    state.prompts[T.old] = { text: "再看一遍", at: NOW - 5 * 60_000 };
    const alerts = [alert("a/b#1", T.main, NOW - 60_000), alert("a/b#2", T.main, NOW - 1000), alert("a/b#3", T.child, NOW - 500, false)];
    const needs = needsOf({ state, info }, alerts);
    expect(needs.map((need) => [need.kind, need.threadId])).toEqual([
      ["waiting", T.old],
      ["waiting", T.child],
      ["news", T.main],
      ["spinoff", T.main],
    ]);
    expect(needs[2]!.refs.map((ref) => ref.number)).toEqual([2, 1]);
    expect(needs[2]!.at).toBe(NOW - 1000);
    expect(needs[3]!.spinoffs.map((spinoff) => spinoff.id)).toEqual(["s2"]);
    // Nothing needs the user: nothing to list.
    const calm = sampleState();
    calm.conversations[T.main]!.spinoffs = [];
    expect(needsOf({ state: calm, info: { [T.main]: { status: "idle" } } }, [alert("a/b#1", T.main, NOW, false)])).toEqual([]);
  });

  it("is on top of the conversations, one row each with why and since when, and only when something needs the user", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const { root } = await setup();
    const section = root.querySelector<HTMLElement>(".mlp-conversations > .mlp-needs")!;
    expect(section).toBe(root.querySelector(".mlp-conversations")!.firstElementChild);
    expect(section.querySelector("h2")?.textContent).toBe("需要你 3");
    expect(needRows(root).map((row) => [row.dataset.need, row.querySelector(".mlp-need-title")?.textContent, row.querySelector(".mlp-why")?.textContent])).toEqual([
      ["waiting", "修复手机端菜单图标和标题重叠", "等你回答"],
      ["news", "修复结算页在窄屏下错位", "#42 有新评论"],
      ["spinoff", "修复结算页在窄屏下错位", "引申问题：商品页的视频点开没反应"],
    ]);
    expect(needRow(root, "news", T.main).querySelector(".mlp-glyph")?.getAttribute("aria-label")).toBe("新动态");
    expect(needRow(root, "news", T.main).querySelector(".mlp-row-time")?.textContent).toBe("25m");
    expect(needRow(root, "news", T.main).querySelector(".mlp-row-time")?.getAttribute("title")).toBe("25 分钟前");
    // The rows of "Needs you" are not the list's: the list keeps its own lines.
    expect(root.querySelectorAll(`.mlp-node[data-thread-id="${T.main}"]`)).toHaveLength(1);

    document.body.replaceChildren();
    const calm = sampleSnapshot();
    calm.alerts = [];
    calm.info![T.child] = { status: "idle" };
    calm.state!.conversations[T.main]!.spinoffs = [];
    const quiet = await setup({ snapshot: () => calm });
    expect(quiet.root.querySelector(".mlp-needs")).toBeNull();
  });

  it("marks news seen with Got it, as everywhere else, and the focus goes on to the next row", async () => {
    let alerts = [ref42];
    const { root, calls } = await setup({
      respond: (method, params) => {
        if (method === "snapshot") return { ...sampleSnapshot(), version: `v${alerts.length}`, alerts };
        if (method === "refs.seen") {
          alerts = alerts.filter((ref) => ref.key !== (params as { key: string }).key);
          return { ok: true };
        }
        return undefined;
      },
    });
    const seen = buttonIn(needRow(root, "news", T.main), "知道了");
    seen.focus();
    seen.click();
    await flush();
    expect(calls("refs.seen")).toEqual([{ key: ref42.key }]);
    expect(needRow(root, "news", T.main)).toBeNull();
    expect(needRows(root).map((row) => row.dataset.need)).toEqual(["waiting", "spinoff"]);
    expect(document.activeElement).toBe(needRow(root, "spinoff", T.main).querySelector(".mlp-need-title"));
  });

  it("opens the conversation with Go; on news that marks it seen, as Go on the PR tab does", async () => {
    const { root, calls } = await setup();
    const opened = listenForOpen();
    buttonIn(needRow(root, "waiting", T.child), "跳转").click();
    await flush();
    expect(opened).toEqual([T.child]);
    expect(calls("refs.seen")).toEqual([]);
    buttonIn(needRow(root, "news", T.main), "跳转").click();
    await flush();
    expect(opened).toEqual([T.child, T.main]);
    expect(calls("refs.seen")).toEqual([{ key: ref42.key }]);
  });

  it("shows a row's conversation in the list, opened, from its title", async () => {
    const { root } = await setup();
    needRow(root, "waiting", T.child).querySelector<HTMLButtonElement>(".mlp-need-title")!.click();
    await flush();
    // The child sits under its parent, unfolded for it.
    expect(root.querySelector(`.mlp-node[data-thread-id="${T.child}"] > .mlp-detail`)).not.toBeNull();
    expect(document.activeElement).toBe(line(root, T.child).querySelector(".mlp-row-toggle"));
    expect(cursorKey(root)).toBe(`row:${T.child}`);
  });

  it("shows eight rows, and the rest on asking", async () => {
    const snapshot = sampleSnapshot();
    for (let i = 0; i < 10; i += 1) {
      const threadId = `5555555${i}-eeee-4eee-8eee-55555555555${i}`;
      snapshot.info![threadId] = { status: "waiting", title: `等回答的对话 ${i}` };
    }
    const { root } = await setup({ snapshot: () => snapshot });
    expect(needRows(root)).toHaveLength(8);
    expect(root.querySelector(".mlp-needs h2")?.textContent).toBe("需要你 13");
    buttonIn(root.querySelector(".mlp-needs")!, "显示全部（13）").click();
    await flush();
    expect(needRows(root)).toHaveLength(13);
  });

  it("speaks English when the page does", async () => {
    const { root } = await setup({ locale: "en" });
    expect(root.querySelector(".mlp-needs h2")?.textContent).toBe("Needs you 3");
    expect(needRows(root).map((row) => row.querySelector(".mlp-why")?.textContent)).toEqual(["Waiting for your answer", "#42 New comment", "Spin-off: 商品页的视频点开没反应"]);
    expect(buttonIn(needRow(root, "news", T.main), "Got it")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------------------------

describe("the keys", () => {
  it("j and k, or the arrows, move the cursor over the rows; the focus follows it, so its row is heard, and it scrolls into view", async () => {
    const scrolled = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrolled;
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const { root } = await setup();
      expect(cursorKey(root)).toBeUndefined();
      expect((await press("j")).defaultPrevented).toBe(true);
      expect(cursorKey(root)).toBe(`need:waiting:${T.child}`);
      expect(document.activeElement).toBe(needRow(root, "waiting", T.child).querySelector(".mlp-need-title"));
      expect(scrolled).toHaveBeenLastCalledWith({ block: "nearest" });
      await press("j");
      await press("ArrowDown");
      expect(cursorKey(root)).toBe(`need:spinoff:${T.main}`);
      await press("j");
      expect(cursorKey(root)).toBe(`row:${T.main}`);
      const toggle = line(root, T.main).querySelector<HTMLElement>(".mlp-row-toggle")!;
      expect(document.activeElement).toBe(toggle);
      // What screen readers hear after the title: the state, what it does now, the progress, the age.
      const described = root.querySelector(`#${CSS.escape(toggle.getAttribute("aria-describedby")!)}`)!;
      expect(described.textContent).toBe("运行中，维护者审查，已达成 2 个里程碑，共 4 个，10 分钟前");
      await press("k");
      await press("ArrowUp");
      expect(cursorKey(root)).toBe(`need:news:${T.main}`);
      // One cursor at a time.
      expect(root.querySelectorAll("[data-cursor]")).toHaveLength(1);
      // At the last row it stays.
      for (let i = 0; i < 10; i += 1) await press("j");
      expect(cursorKey(root)).toBe(`row:${T.main}`);
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it("Enter expands the row under the cursor and Esc collapses it; o opens its conversation", async () => {
    const { root } = await setup();
    const opened = listenForOpen();
    for (let i = 0; i < 4; i += 1) await press("j");
    expect(cursorKey(root)).toBe(`row:${T.main}`);
    await press("Enter");
    expect(root.querySelector(`.mlp-node[data-thread-id="${T.main}"] > .mlp-detail`)).not.toBeNull();
    expect(document.activeElement).toBe(line(root, T.main).querySelector(".mlp-row-toggle"));
    await press("o");
    expect(opened).toEqual([T.main]);
    await press("Escape");
    expect(root.querySelector(`.mlp-node[data-thread-id="${T.main}"] > .mlp-detail`)).toBeNull();
    expect(document.activeElement).toBe(line(root, T.main).querySelector(".mlp-row-toggle"));
    // From nothing focused, Enter acts on the cursor's row too.
    (document.activeElement as HTMLElement).blur();
    await press("Enter");
    expect(root.querySelector(`.mlp-node[data-thread-id="${T.main}"] > .mlp-detail`)).not.toBeNull();
    expect(cursorKey(root)).toBe(`row:${T.main}`);
  });

  it("Enter on a row of Needs you shows its conversation in the list; o on news marks it seen and opens it", async () => {
    const { root, calls } = await setup();
    const opened = listenForOpen();
    await press("j");
    await press("j");
    expect(cursorKey(root)).toBe(`need:news:${T.main}`);
    await press("o");
    expect(opened).toEqual([T.main]);
    expect(calls("refs.seen")).toEqual([{ key: ref42.key }]);
    await press("k");
    await press("Enter");
    expect(root.querySelector(`.mlp-node[data-thread-id="${T.child}"] > .mlp-detail`)).not.toBeNull();
  });

  it("the header is the search alone: the page's name is a heading for assistive technology only, in both languages", async () => {
    const { root } = await setup();
    const header = root.querySelector<HTMLElement>(".mlp-header")!;
    const heading = root.querySelector<HTMLElement>("h1")!;
    expect(heading.textContent).toBe("第二大脑");
    expect(heading.className).toBe("mlp-sr-only");
    // Nothing else in the header shows a name: the host already shows it on the page's tab.
    expect([...header.children].map((child) => child.className)).toEqual(["mlp-sr-only", "mlp-find"]);
    expect(header.textContent).toBe("第二大脑/");
    document.body.replaceChildren();
    const en = await setup({ locale: "en" });
    expect(en.root.querySelector("h1")?.textContent).toBe("Second Brain");
    expect(en.root.querySelector("h1")?.className).toBe("mlp-sr-only");
  });

  it("/ takes the focus to the search on any tab; Esc there clears it, then leaves it for the cursor's row", async () => {
    const { root } = await setup();
    const find = root.querySelector<HTMLInputElement>(".mlp-find-input")!;
    expect(find.getAttribute("aria-keyshortcuts")).toBe("/");
    expect(root.querySelector(".mlp-find-prompt")?.textContent).toBe("/");
    await press("j");
    expect((await press("/")).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(find);
    find.value = "42";
    await press("Escape");
    expect(find.value).toBe("");
    expect(document.activeElement).toBe(find);
    await press("Escape");
    expect(document.activeElement).toBe(needRow(root, "waiting", T.child).querySelector(".mlp-need-title"));
    root.querySelector<HTMLButtonElement>('.mlp-tab[data-tab="settings"]')!.click();
    await flush();
    await press("/");
    expect(document.activeElement).toBe(find);
  });

  it("Esc in a field of a row's details clears it first, then leaves it for the row", async () => {
    const { root } = await setup();
    line(root, T.main).click();
    await flush();
    const adder = root.querySelector<HTMLInputElement>('.mlp-detail input[placeholder="添加里程碑…"]')!;
    adder.focus();
    adder.value = "发布";
    adder.dispatchEvent(new Event("input", { bubbles: true }));
    await press("Escape");
    expect(adder.value).toBe("");
    expect(document.activeElement).toBe(adder);
    await press("Escape");
    expect(document.activeElement).toBe(line(root, T.main).querySelector(".mlp-row-toggle"));
    expect(cursorKey(root)).toBe(`row:${T.main}`);
  });

  it("do nothing while a field has the focus, with Ctrl, Alt or Cmd held, or on another tab", async () => {
    const { root } = await setup();
    const find = root.querySelector<HTMLInputElement>(".mlp-find-input")!;
    find.focus();
    for (const key of ["j", "k", "o", "/", "Enter"]) expect((await press(key)).defaultPrevented, key).toBe(key === "Enter");
    expect(cursorKey(root)).toBeUndefined();
    find.blur();
    expect((await press("j", { ctrlKey: true })).defaultPrevented).toBe(false);
    expect((await press("j", { metaKey: true })).defaultPrevented).toBe(false);
    expect((await press("/", { altKey: true })).defaultPrevented).toBe(false);
    expect(cursorKey(root)).toBeUndefined();
    // An editor of a row's details is a field too.
    line(root, T.main).click();
    await flush();
    buttonIn(root.querySelector(".mlp-detail")!, "修改标题").click();
    await flush();
    const editor = root.querySelector<HTMLInputElement>(".mlp-detail-title .mlp-editor")!;
    expect(document.activeElement).toBe(editor);
    expect((await press("j")).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(editor);
    await press("Escape");
    root.querySelector<HTMLButtonElement>('.mlp-tab[data-tab="favorites"]')!.click();
    await flush();
    expect((await press("j")).defaultPrevented).toBe(false);
  });

  it("follow the focus: the cursor goes to the row whose line or details have it; the rows name their keys, and no legend explains them on screen", async () => {
    const { root } = await setup();
    line(root, T.main).click();
    await flush();
    buttonIn(root.querySelector(".mlp-detail")!, "修改标签").focus();
    expect(cursorKey(root)).toBe(`row:${T.main}`);
    // The UI shows data and controls, not how they work: the keys are in the README and in each row's aria-keyshortcuts.
    expect(root.querySelector(".mlp-keys, kbd")).toBeNull();
    expect(line(root, T.main).querySelector(".mlp-row-toggle")?.getAttribute("aria-keyshortcuts")).toBe("j k ArrowDown ArrowUp Enter o Escape /");
    expect(root.querySelector(".mlp-need-title")?.getAttribute("aria-keyshortcuts")).toBe("j k ArrowDown ArrowUp Enter o Escape /");
  });
});

// ---------------------------------------------------------------------------------------------

describe("tags", () => {
  it("show the two the view says are worth showing, as #tag text; the editor edits them all", async () => {
    const { root, calls } = await setup({
      respond: (method, params) => (method === "conversation" && (params as { threadId: string }).threadId === T.main ? { ...sampleView(T.main), shownTags: ["shop-web", "bugfix", "结算页"] } : undefined),
    });
    // The line itself shows none: they wait in the details.
    expect(line(root, T.main).querySelector(".mlp-tag")).toBeNull();
    line(root, T.main).click();
    await flush();
    const detail = () => root.querySelector<HTMLElement>(`.mlp-node[data-thread-id="${T.main}"] > .mlp-detail`)!;
    await vi.waitFor(() => expect([...detail().querySelectorAll(".mlp-tag")].map((tag) => tag.textContent)).toEqual(["#shop-web", "#bugfix"]));
    buttonIn(detail(), "修改标签").click();
    await flush();
    expect(detail().querySelector<HTMLInputElement>(".mlp-detail-tags .mlp-editor")!.value).toBe("shop-web, 结算页, bugfix, PR #42");
    // A search result shows them too, once the view is known.
    const find = root.querySelector<HTMLInputElement>(".mlp-find-input")!;
    find.value = "1081";
    find.dispatchEvent(new Event("input", { bubbles: true }));
    find.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    expect([...root.querySelectorAll(".mlp-hit")[0]!.querySelectorAll(".mlp-tag")].map((tag) => tag.textContent)).toEqual(["#shop-web", "#bugfix"]);
    expect(calls("search")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------

describe("no emoji", () => {
  const EMOJI = /\p{Extended_Pictographic}/u;
  /** Every text of a string table, its functions called with a few arguments. */
  function texts(table: unknown, seen = new Set<unknown>()): string[] {
    if (typeof table === "string") return [table];
    if (typeof table === "function")
      return [[], [1], [3, 5], [NOW - 60_000, NOW], ["A", "B"], [["a", "b"]]].flatMap((args) => {
        try {
          const out: unknown = (table as (...items: unknown[]) => unknown)(...args);
          return typeof out === "string" ? [out] : [];
        } catch {
          return [];
        }
      });
    if (table && typeof table === "object" && !seen.has(table)) {
      seen.add(table);
      return Object.values(table).flatMap((value) => texts(value, seen));
    }
    return [];
  }

  it("in the page's words, in both languages: the news marker is said in words", () => {
    for (const locale of ["zh-CN", "en"] as const) {
      const all = texts(pageStrings(locale));
      expect(all.length).toBeGreaterThan(100);
      expect(all.filter((text) => EMOJI.test(text)), locale).toEqual([]);
    }
    expect(pageStrings("zh-CN").newsMarker).toBe("新动态");
    expect(pageStrings("en").newsMarker).toBe("News");
  });

  it("nor anywhere the page draws, on any tab", async () => {
    const { root } = await setup();
    const drawn: string[] = [];
    line(root, T.main).click();
    await flush();
    drawn.push(root.textContent ?? "");
    for (const tab of ["favorites", "refs", "settings"]) {
      root.querySelector<HTMLButtonElement>(`.mlp-tab[data-tab="${tab}"]`)!.click();
      await flush();
      drawn.push(root.textContent ?? "");
    }
    expect(drawn.join("\n")).not.toMatch(EMOJI);
    // And no icon images either: glyphs and words.
    expect(root.querySelector("svg")).toBeNull();
  });
});
