// @vitest-environment jsdom
/**
 * The PR tab, sorted into kinds (docs/superpowers/specs/2026-11-30-terminal-style-design.md, "The
 * overview page"): mono toggles with counts for news, open, merged, closed, unconfirmed (only while
 * some have no state) and all, opening on news when there is any; in "All" a heading per state;
 * orders by last mention (default), last activity, number and repository, the active one turning
 * its direction; the group and the order kept on this device; a search looks in every group; each
 * item with its number, title, kind, state, "Go", repository, the conversation it came from and its
 * labelled fields; one short sentence with the rest behind "说明 ▸"; 500 items drawn a page at a
 * time. Also on the overview: a cut title or "doing now" gets its tooltip only while cut, and an
 * expanded row's PRs and issues light up with their news.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RefView } from "../src/core/refs.js";
import type { PageApi } from "../src/host/types.js";
import { mount as mountPage } from "../src/page/index.js";
import { NOW, ref42, refWidgets, sampleSnapshot, sampleView, T } from "./fixtures/v2.js";

const KEY = "codexhost-second-brain:refs-view";

/** A made-up PR or issue; `repo` is the name under acme/. */
function ref(number: number, state: RefView["state"], extra: Partial<RefView> = {}): RefView {
  const { repo = "widgets", ...rest } = extra;
  return {
    key: `acme/${repo}#${number}`,
    repo: `acme/${repo}`,
    number,
    kind: number % 2 ? "issue" : "pr",
    url: `https://github.com/acme/${repo}/pull/${number}`,
    title: `Change ${number}`,
    ...(state ? { state } : {}),
    origin: { threadId: T.main, turn: 2, title: "修复结算页在窄屏下错位", prompt: `为 ${number} 问的话` },
    windows: 1,
    lastMentionAt: NOW - number * 60_000,
    ...rest,
  };
}

const disposers: Array<() => void> = [];
beforeEach(() => localStorage.clear());
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.replaceChildren();
  vi.useRealTimers();
});

async function flush(): Promise<void> {
  for (let round = 0; round < 4; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

async function page(refs: RefView[], options: { conversation?: (threadId: string) => unknown; refsStatus?: unknown } = {}) {
  const invoke = vi.fn(async (method: string, params?: unknown) => {
    if (method === "snapshot") return sampleSnapshot();
    if (method === "conversation") return options.conversation?.((params as { threadId: string }).threadId) ?? sampleView((params as { threadId: string }).threadId);
    if (method === "refs.list") return { status: options.refsStatus ?? { conversations: { scanned: 2, listed: 2, done: true, unreadable: 0 }, refs: refs.length, github: { enabled: true, lastPollAt: Date.now() } }, refs };
    if (method === "integration.status") return [];
    return { ok: true };
  });
  const api: PageApi = {
    id: "second-brain",
    apiVersion: 1,
    hostTarget: "desktop",
    locale: "zh-CN",
    onLocaleChange: () => () => undefined,
    colorScheme: "light",
    onColorSchemeChange: () => () => undefined,
    signal: new AbortController().signal,
    storage: { get: async () => ({}), set: async (values) => values, onChange: () => () => undefined },
    backend: { invoke },
  };
  const root = document.createElement("div");
  document.body.append(root);
  const dispose = await mountPage(root, api);
  disposers.push(dispose);
  await flush();
  return { root, invoke, dispose };
}

const click = async (element: Element | null) => {
  if (!element) throw new Error("Nothing to click");
  (element as HTMLElement).click();
  await flush();
};
const groups = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>("[data-ref-group]")].map((button) => [button.dataset.refGroup, button.querySelector(".mlp-seg-count")?.textContent, button.getAttribute("aria-pressed")]);
const numbers = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>(".mlp-ref .mlp-ref-num")].map((number) => number.textContent);

describe("the PR tab", () => {
  it("sorts its items into kinds, with counts, and opens on news when there is any, else on open", async () => {
    const items = [ref(1, "open", { activity: { at: NOW - 60_000, reason: "comment", unseen: true } }), ref(2, "open"), ref(3, "merged"), ref(4, "closed"), ref(5, undefined)];
    const { root } = await page(items);
    await click(root.querySelector('[data-tab="refs"]'));
    expect(groups(root)).toEqual([
      ["news", "1", "true"],
      ["open", "2", "false"],
      ["merged", "1", "false"],
      ["closed", "1", "false"],
      ["unknown", "1", "false"],
      ["all", "5", "false"],
    ]);
    expect([...root.querySelectorAll("[data-ref-group]")].map((button) => button.querySelector("span:not(.mlp-seg-count):not(.mlp-pix)")?.textContent)).toEqual(["新动态", "进行中", "已合并", "已关闭", "待确认", "全部"]);
    expect(numbers(root)).toEqual(["#1"]);
    await click(root.querySelector('[data-ref-group="closed"]'));
    expect(numbers(root)).toEqual(["#4"]);
    // In "All", a small heading per state.
    await click(root.querySelector('[data-ref-group="all"]'));
    expect([...root.querySelectorAll(".mlp-refs-heading")].map((heading) => [heading.getAttribute("data-ref-state"), heading.textContent])).toEqual([
      ["open", "进行中2"],
      ["merged", "已合并1"],
      ["closed", "已关闭1"],
      ["unknown", "待确认1"],
    ]);
    // The group chosen is kept on this device: without news, the next visit opens on it.
    expect(JSON.parse(localStorage.getItem(KEY)!).group).toBe("all");
    const kept = await page([ref(2, "open"), ref(3, "merged")]);
    await click(kept.root.querySelector('[data-tab="refs"]'));
    expect(kept.root.querySelector('[data-ref-group="all"]')!.getAttribute("aria-pressed")).toBe("true");
    kept.dispose();
    // A new device, without news and with every state known: no "News", no "Unconfirmed"; it opens on open.
    localStorage.clear();
    const quiet = await page([ref(2, "open"), ref(3, "merged")]);
    await click(quiet.root.querySelector('[data-tab="refs"]'));
    expect(groups(quiet.root).map(([group, , pressed]) => [group, pressed])).toEqual([
      ["open", "true"],
      ["merged", "false"],
      ["closed", "false"],
      ["all", "false"],
    ]);
  });

  it("orders by last mention, then as chosen: the active order again turns its direction, and the choice is kept on this device", async () => {
    const items = [ref(12, "open", { repo: "zeta" }), ref(3, "open", { repo: "alpha" }), ref(7, "open", { repo: "midway", activity: { at: NOW - 1000, reason: "review", unseen: false } })];
    const first = await page(items);
    await click(first.root.querySelector('[data-tab="refs"]'));
    const sorts = () => [...first.root.querySelectorAll<HTMLElement>("[data-ref-sort]")].map((button) => [button.dataset.refSort, button.getAttribute("aria-pressed"), button.querySelector(".mlp-sort-dir")?.textContent ?? ""]);
    expect(sorts()).toEqual([
      ["mentioned", "true", "↓"],
      ["activity", "false", ""],
      ["number", "false", ""],
      ["repo", "false", ""],
    ]);
    // The newest mention first (#3 was mentioned 3 minutes ago, #12 twelve).
    expect(numbers(first.root)).toEqual(["#3", "#7", "#12"]);
    await click(first.root.querySelector('[data-ref-sort="number"]'));
    expect(numbers(first.root)).toEqual(["#12", "#7", "#3"]);
    await click(first.root.querySelector('[data-ref-sort="number"]'));
    expect(numbers(first.root)).toEqual(["#3", "#7", "#12"]);
    expect(first.root.querySelector('[data-ref-sort="number"] .mlp-sort-dir')?.textContent).toBe("↑");
    expect(first.root.querySelector('[data-ref-sort="number"] .mlp-sr-only')?.textContent).toBe("，从小到大");
    await click(first.root.querySelector('[data-ref-sort="repo"]'));
    expect([...first.root.querySelectorAll(".mlp-ref-repo")].map((repo) => repo.textContent)).toEqual(["acme/alpha", "acme/midway", "acme/zeta"]);
    // Last activity: those with activity first, the others after them.
    await click(first.root.querySelector('[data-ref-sort="activity"]'));
    expect(numbers(first.root)[0]).toBe("#7");
    await click(first.root.querySelector('[data-ref-group="all"]'));
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ group: "all", sort: "activity", descending: true });
    // Another visit on this device: the same group and order.
    first.dispose();
    const second = await page(items);
    await click(second.root.querySelector('[data-tab="refs"]'));
    expect(second.root.querySelector('[data-ref-group="all"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(second.root.querySelector('[data-ref-sort="activity"]')!.getAttribute("aria-pressed")).toBe("true");
  });

  it("searches every group and says each hit's state", async () => {
    const { root } = await page([ref(1, "open", { title: "Fix the login form" }), ref(2, "merged", { title: "Login: new layout" }), ref(3, "closed", { title: "Payment" })]);
    await click(root.querySelector('[data-tab="refs"]'));
    expect(numbers(root)).toEqual(["#1"]);
    const search = root.querySelector<HTMLInputElement>(".mlp-refs-search")!;
    search.value = "login";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector(".mlp-refs-found")?.textContent).toBe("在所有分组里找到 2 个");
    expect([...root.querySelectorAll(".mlp-ref")].map((item) => [item.querySelector(".mlp-ref-num")?.textContent, item.querySelector(".mlp-ref-state")?.textContent])).toEqual([
      ["#1", "进行中"],
      ["#2", "已合并"],
    ]);
  });

  it("lays out each item: number, title, kind, state and Go; the repository and the conversation it came from; the fields it was asked with", async () => {
    const opened: string[] = [];
    const listener = (event: Event) => opened.push((event as CustomEvent<{ threadId: string }>).detail.threadId);
    window.addEventListener("codexhost-mainline:open-thread", listener);
    try {
      const { root, invoke } = await page([{ ...ref42, note: "合并前再看一眼截图" }]);
      await click(root.querySelector('[data-tab="refs"]'));
      const item = root.querySelector<HTMLElement>(".mlp-ref")!;
      const head = item.querySelector(".mlp-ref-head")!;
      expect([...head.children].map((child) => child.className)).toEqual(["mlp-glyph", "mlp-ref-link", "mlp-meta mlp-ref-kind", "mlp-badge mlp-ref-state", "mlp-spacer", "mlp-btn mlp-btn-sm mlp-primary mlp-go"]);
      expect(item.querySelector(".mlp-ref-link")!.textContent).toBe(`#42 ${ref42.title}`);
      expect(item.querySelector(".mlp-ref-meta .mlp-ref-repo")!.textContent).toBe("acme/widgets");
      expect(item.querySelector(".mlp-ref-from")!.textContent).toBe(`来源对话「${ref42.origin!.title}」第 3 轮`);
      expect([...item.querySelectorAll(".mlp-field-row")].map((row) => [row.querySelector(".mlp-field-label")?.textContent, row.querySelector(".mlp-field-text")?.textContent])).toEqual([
        ["当时的问题", ref42.origin!.prompt],
        ["说明", "合并前再看一眼截图"],
      ]);
      // The conversation's title is a way over to it, as Go is.
      await click(item.querySelector(".mlp-from-link"));
      expect(invoke).toHaveBeenCalledWith("refs.seen", { key: ref42.key });
    } finally {
      window.removeEventListener("codexhost-mainline:open-thread", listener);
    }
  });

  it("shows nothing but its items while all is well, and one line while something holds", async () => {
    const { root } = await page([ref42]);
    await click(root.querySelector('[data-tab="refs"]'));
    // No heading repeating the tab, no introduction, no "all is well" lines: the README says how it works.
    expect(root.querySelector(".mlp-refs-section h2, .mlp-refs-section .mlp-intro, .mlp-about")).toBeNull();
    expect(root.querySelector(".mlp-refs-status")).toBeNull();
    // gh not logged in: one line says so, while it holds.
    const broken = await page([ref42], {
      refsStatus: { conversations: { scanned: 2, listed: 2, done: true, unreadable: 1 }, refs: 1, github: { enabled: true, error: "gh is not logged in" } },
    });
    await click(broken.root.querySelector('[data-tab="refs"]'));
    const status = broken.root.querySelector<HTMLElement>(".mlp-refs-status")!;
    // The scan is done: the conversation it could not read is a standing fact, not said here.
    expect(status.textContent).toBe("GitHub 回复提醒暂不可用：gh is not logged in");
    expect(status.classList.contains("mlp-warn")).toBe(true);
    expect(status.getAttribute("role")).toBe("status");
    // While the scan runs, the line says how far it is and what it could not read so far.
    const scanning = await page([ref42], {
      refsStatus: { conversations: { scanned: 40, listed: 100, done: false, unreadable: 3 }, refs: 1, github: { enabled: true } },
    });
    await click(scanning.root.querySelector('[data-tab="refs"]'));
    expect(scanning.root.querySelector(".mlp-refs-status")!.textContent).toBe("正在扫描对话：已读 40 个（已列出 100 个），找到 1 个 PR/Issue；3 个对话 codexhost 读不出来，已跳过");
    // Done, nothing wrong but unreadable conversations: no line at all.
    const quiet = await page([ref42], {
      refsStatus: { conversations: { scanned: 100, listed: 100, done: true, unreadable: 3 }, refs: 1, github: { enabled: true } },
    });
    await click(quiet.root.querySelector('[data-tab="refs"]'));
    expect(quiet.root.querySelector(".mlp-refs-status")).toBeNull();
  });

  it("draws 500 items a page at a time, quickly", async () => {
    const many = Array.from({ length: 500 }, (_, index) => ref(index + 1, index % 3 ? "open" : "merged"));
    const { root } = await page(many);
    const started = performance.now();
    await click(root.querySelector('[data-tab="refs"]'));
    await click(root.querySelector('[data-ref-group="all"]'));
    expect(root.querySelectorAll(".mlp-ref")).toHaveLength(100);
    expect(root.querySelector(".mlp-refs .mlp-more")?.textContent).toBe("显示更多（还有 400 个）");
    await click(root.querySelector(".mlp-refs .mlp-more"));
    expect(root.querySelectorAll(".mlp-ref")).toHaveLength(200);
    // Sorting all 500 again is no wait either.
    await click(root.querySelector('[data-ref-sort="number"]'));
    expect(numbers(root)[0]).toBe("#500");
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe("cut text on the overview", () => {
  it("gives a title or what a row is doing a tooltip only while it is cut", async () => {
    const { root } = await page([ref42]);
    const row = root.querySelector<HTMLElement>(`.mlp-node[data-thread-id="${T.main}"] > .mlp-row`)!;
    const toggle = row.querySelector<HTMLElement>(".mlp-row-toggle")!;
    const doing = row.querySelector<HTMLElement>(".mlp-row-current")!;
    expect(toggle.hasAttribute("title")).toBe(false);
    expect(doing.hasAttribute("title")).toBe(false);
    let cut = false;
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => (cut ? 300 : 100));
    const client = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => 100);
    try {
      row.querySelector(".mlp-row-title")!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      expect(toggle.hasAttribute("title")).toBe(false);
      cut = true;
      row.querySelector(".mlp-row-title")!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      expect(toggle.title).toBe("修复结算页在窄屏下错位");
      doing.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      expect(doing.title).toBe(doing.textContent);
      // Wide enough again: gone.
      cut = false;
      doing.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      expect(doing.hasAttribute("title")).toBe(false);
    } finally {
      scroll.mockRestore();
      client.mockRestore();
    }
  });

  it("lights up an expanded row's PRs and issues with their news, and Got it marks it seen", async () => {
    const { root, invoke } = await page([ref42], { conversation: (threadId) => ({ ...sampleView(threadId), refs: threadId === T.main ? [ref42, refWidgets] : sampleView(threadId).refs }) });
    await click(root.querySelector(`.mlp-node[data-thread-id="${T.main}"] > .mlp-row`));
    const detail = root.querySelector<HTMLElement>(`.mlp-node[data-thread-id="${T.main}"] > .mlp-detail`)!;
    const heading = [...detail.querySelectorAll("h3")].find((item) => item.textContent?.startsWith("PR 与 Issue"))!;
    expect(heading.hasAttribute("data-news")).toBe(true);
    expect(heading.querySelector(".mlp-pix")).not.toBeNull();
    expect(heading.textContent).toBe("PR 与 Issue有新动态");
    const clue = detail.querySelector<HTMLElement>(".mlp-clue[data-unseen]")!;
    expect(clue.querySelector(".mlp-clue-news .mlp-news")?.textContent).toBe("有新评论");
    await click([...clue.querySelectorAll("button")].find((button) => button.textContent === "知道了")!);
    expect(invoke).toHaveBeenCalledWith("refs.seen", { key: ref42.key });
  });
});
