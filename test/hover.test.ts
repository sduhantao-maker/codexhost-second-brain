// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationView, MilestoneView } from "../src/core/conversation-view.js";
import type { RefView } from "../src/core/refs.js";
import type { ControllerHandle, LiveData, SurfaceAdapter } from "../src/ui/controller.js";
import { cardState } from "../src/ui/hover/card.js";
import { CARD_CSS } from "../src/ui/hover/styles.js";
import { HIDE_DELAY_MS, HOST_ATTRIBUTE, PREFETCH_DELAY_MS, PREVIEW_CSS, REBIND_MS, SHOW_DELAY_MS, startHover, SUPPRESS_ATTRIBUTE } from "../src/ui/hover/index.js";
import { cardSpot, hostContent, inSight, newsBadgeSpot, summarySpot, type Box } from "../src/ui/hover/layout.js";
import { NOW, T, ref42, sampleSnapshot, sampleView } from "./fixtures/v2.js";

// ---------------------------------------------------------------------------------------------
// A fake surface: a sidebar of rows like Desktop's (title on the left, pin and archive buttons on
// the right), an adapter that reads them, and a controller whose version the test sets.

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function box(element: Element, { left, top, width, height }: Rect) {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }),
  });
}

const SIDEBAR_WIDTH = 260;
const ROW_TOP = 100;
const ROW_HEIGHT = 32;
const PIN_LEFT = 200;
const IDS = [T.main, T.child, T.old, T.other];

function makeSidebar(ids: readonly string[]) {
  const sidebar = document.createElement("nav");
  sidebar.setAttribute("data-test-sidebar", "");
  box(sidebar, { left: 0, top: 0, width: SIDEBAR_WIDTH, height: 800 });
  const section = document.createElement("div");
  section.className = "section-header";
  section.textContent = "Threads";
  box(section, { left: 0, top: 60, width: SIDEBAR_WIDTH, height: 30 });
  sidebar.append(section);
  const rows: Record<string, HTMLElement> = {};
  ids.forEach((id, index) => {
    const top = ROW_TOP + index * ROW_HEIGHT;
    const row = document.createElement("div");
    row.setAttribute("data-thread", id);
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = `Row ${index}`;
    box(title, { left: 12, top: top + 7, width: 170, height: 18 });
    const pin = document.createElement("button");
    pin.className = "pin";
    pin.setAttribute("aria-label", "Pin");
    box(pin, { left: PIN_LEFT, top: top + 6, width: 20, height: 20 });
    const archive = document.createElement("button");
    archive.className = "archive";
    archive.setAttribute("aria-label", "Archive");
    box(archive, { left: PIN_LEFT + 26, top: top + 6, width: 20, height: 20 });
    row.append(title, pin, archive);
    box(row, { left: 0, top, width: SIDEBAR_WIDTH, height: ROW_HEIGHT });
    rows[id] = row;
    sidebar.append(row);
  });
  return { sidebar, rows, section };
}

const copy = <V>(value: V): V => JSON.parse(JSON.stringify(value)) as V;

/** Snapshot data as the controller hands it on, without GitHub news unless a test adds some. */
function sampleLive(): LiveData {
  const snapshot = sampleSnapshot();
  return { state: snapshot.state!, info: snapshot.info!, settings: snapshot.settings!, version: snapshot.version, alerts: [], parents: snapshot.parents! };
}

function setup() {
  const content = document.createElement("main");
  content.textContent = "conversation";
  const { sidebar, rows, section } = makeSidebar(IDS);
  document.body.append(sidebar, content);
  const views: Record<string, ConversationView> = { [T.main]: sampleView(T.main), [T.child]: sampleView(T.child), [T.old]: sampleView(T.old) };
  const failing = new Set<string>();
  const spawned: unknown[] = [];
  const uploads: Array<{ name: string; size: number; type?: string }> = [];
  const chunks: Array<{ id: string; offset: number; data: string }> = [];
  const mutated: unknown[] = [];
  const invoke = vi.fn(async (method: string, params?: unknown) => {
    if (method === "mutate") {
      mutated.push(params);
      return { ok: true };
    }
    if (method === "spawn") {
      spawned.push(params);
      return { childThreadId: "kid-1" };
    }
    if (method === "attach.begin") {
      uploads.push(params as (typeof uploads)[number]);
      return { id: `up-${uploads.length}`, chunkBytes: 512 * 1024 };
    }
    if (method === "attach.chunk") {
      chunks.push(params as (typeof chunks)[number]);
      return { received: 1, done: true };
    }
    if (method === "refs.seen" || method === "refs.seenForThread" || method === "summarize") return { ok: true };
    if (method !== "conversation") throw new Error(`unexpected method ${method}`);
    const { threadId } = params as { threadId: string };
    if (failing.has(threadId)) throw new Error("[INTERNAL] backend exploded\n    at somewhere (backend.mjs:1:1)");
    const view = views[threadId];
    if (!view) throw new Error(`[NO_THREAD] No such conversation: ${threadId}`);
    return copy(view);
  });
  const openThread = vi.fn();
  const listeners = new Set<(version: string, data: LiveData) => void>();
  const refresh = vi.fn(async () => undefined);
  const controller: ControllerHandle = {
    dispose: () => undefined,
    refresh,
    current: () => null,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const adapter: SurfaceAdapter = {
    surface: "desktop",
    doc: document,
    invoke,
    watchCurrentThread: () => () => undefined,
    openThread,
    anchor: () => null,
    mount: () => undefined,
    sidebar: () => document.querySelector("[data-test-sidebar]"),
    rowAt(target) {
      const row = target instanceof Element ? target.closest<HTMLElement>("[data-thread]") : null;
      const threadId = row?.getAttribute("data-thread");
      // A conversation on another computer: its row names its host, as codexhost Web's row key does.
      const hostId = row?.getAttribute("data-host");
      return row && threadId ? { element: row, threadId, ...(hostId ? { hostId } : {}) } : null;
    },
    rowsFor: (threadId) => (rows[threadId] ? [rows[threadId]!] : []),
    hostOf: (threadId) => rows[threadId]?.getAttribute("data-host") ?? undefined,
  };
  const stop = startHover(adapter, controller);
  const publish = (version: string, data?: Partial<LiveData>) => {
    for (const listener of [...listeners]) listener(version, { ...sampleLive(), ...data });
  };
  const calls = (threadId: string) => invoke.mock.calls.filter(([, params]) => (params as { threadId?: string }).threadId === threadId).length;
  const titleOf = (threadId: string) => rows[threadId]!.querySelector(".title")!;
  return { sidebar, rows, section, content, views, failing, invoke, openThread, listeners, stop, publish, calls, titleOf, spawned, uploads, chunks, refresh, mutated };
}

/** An event carrying files, as a paste or a drop from the system brings them. */
function withFiles(type: string, files: File[], key: "clipboardData" | "dataTransfer") {
  const event = new Event(type, { bubbles: true, composed: true, cancelable: true });
  Object.defineProperty(event, key, { value: { files, types: ["Files"], dropEffect: "none" } });
  return event;
}

// ---------------------------------------------------------------------------------------------
// The pointer, with the boundary events a browser sends when it moves from one element to another.

function pointer(target: Element, type: string, relatedTarget: Element | null, pointerType = "mouse") {
  const bubbles = type !== "pointerenter" && type !== "pointerleave";
  target.dispatchEvent(new PointerEvent(type, { bubbles, composed: true, cancelable: bubbles, relatedTarget, pointerType }));
}

/** Ancestors in the composed tree, the element first. */
function chain(element: Element | null): Element[] {
  const list: Element[] = [];
  for (let node: Node | null = element; node && node !== document; node = node instanceof ShadowRoot ? node.host : node.parentNode)
    if (node instanceof Element) list.push(node);
  return list;
}

function move(from: Element | null, to: Element | null, pointerType = "mouse") {
  const left = chain(from);
  const entered = chain(to);
  if (from) pointer(from, "pointerout", to, pointerType);
  for (const node of left) {
    if (entered.includes(node)) break;
    pointer(node, "pointerleave", to, pointerType);
  }
  if (to) pointer(to, "pointerover", from, pointerType);
  const entering: Element[] = [];
  for (const node of entered) {
    if (left.includes(node)) break;
    entering.push(node);
  }
  for (const node of entering.reverse()) pointer(node, "pointerenter", from, pointerType);
}

const host = () => document.querySelector<HTMLElement>(`[${HOST_ATTRIBUTE}]`);
const card = () => host()?.shadowRoot?.querySelector<HTMLElement>(".card") ?? null;
const cardShown = () => Boolean(card() && !card()!.hidden);
/** Opens a section of the card's disclosure row (milestones, children, PRs and issues). */
const disclose = (section: "milestones" | "children" | "refs") => card()!.querySelector<HTMLButtonElement>(`button[data-disclose="${section}"]`)!.click();
/** The glance's rows: label and text. */
const glance = (root: ParentNode | null) => [...(root?.querySelectorAll(".glance dd") ?? [])].map((dd) => [dd.getAttribute("data-role"), dd.previousElementSibling?.textContent ?? "", dd.textContent ?? ""]);
const text = (root: ParentNode | null | undefined, selector: string) => root?.querySelector(selector)?.textContent ?? "";
const texts = (root: ParentNode | null | undefined, selector: string) => [...(root?.querySelectorAll(selector) ?? [])].map((node) => node.textContent ?? "");
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let env: ReturnType<typeof setup>;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  document.body.replaceChildren();
  document.documentElement.lang = "zh-CN";
  env = setup();
});

afterEach(() => {
  env.stop();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "visibilityState");
});

// ---------------------------------------------------------------------------------------------

describe("sidebar hover card", () => {
  it("shows after the pointer rests on a row for 400 ms, beside the sidebar and level with the row", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS - 1);
    expect(cardShown()).toBe(false);
    await wait(1);
    expect(cardShown()).toBe(true);
    expect(card()!.getAttribute("data-thread")).toBe(T.main);
    expect(card()!.style.left).toBe(`${SIDEBAR_WIDTH + 8}px`);
    expect(card()!.style.top).toBe(`${ROW_TOP}px`);
    // Fetched once, while the pointer rested (not again when the card opened).
    expect(env.invoke).toHaveBeenCalledWith("conversation", { threadId: T.main });
    expect(env.calls(T.main)).toBe(1);
  });

  it("does nothing for rows the pointer only passes over", async () => {
    move(null, env.titleOf(T.main));
    await wait(PREFETCH_DELAY_MS / 2);
    move(env.titleOf(T.main), env.titleOf(T.child));
    await wait(PREFETCH_DELAY_MS / 2);
    move(env.titleOf(T.child), env.content);
    await wait(1000);
    expect(cardShown()).toBe(false);
    expect(env.invoke).not.toHaveBeenCalled();
  });

  it("shows a glance: title, one state, progress and age; now, next, last and asked; at most two shared tags; the rest one click away", async () => {
    env.views[T.main] = { ...env.views[T.main]!, shownTags: ["shop-web", "bugfix", "checkout"] };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const root = card()!;
    expect(text(root, ".title-text")).toBe("修复结算页在窄屏下错位");
    expect(root.querySelector(".meta .draft")).toBeNull();
    // One state, merged from the mainline's and the thread's: the thread runs, so "running", with the dot matrix.
    const state = root.querySelector(".meta .state")!;
    expect([state.getAttribute("data-state"), text(state, ".word")]).toEqual(["running", "运行中"]);
    expect(state.querySelectorAll(".dots i")).toHaveLength(9);
    expect(text(root, ".meta .progress")).toBe("2/4");
    expect(root.querySelector<HTMLElement>(".meta .progress")!.title).toBe("4 个里程碑已达成 2 个");
    expect(text(root, ".meta .when")).toBe("10 分钟前");
    expect(root.querySelector<HTMLElement>(".rail > b")!.style.width).toBe("50%");

    // The glance: the current milestone with the task in progress, the next one, the last one reached, the latest request.
    expect(glance(root)).toEqual([
      ["now", "现在", "维护者审查回复 review 意见"],
      ["next", "接着", "合并后验证"],
      ["last", "刚才", "提交 PR #423h"],
      ["asked", "请求", "维护者回复了 #42，帮我看看"],
    ]);
    expect(text(root, '[data-role="now"] .now-title')).toBe("维护者审查");
    expect(text(root, '[data-role="now"] .now-task')).toBe("回复 review 意见");
    // No parent, no link.
    expect(root.querySelector('[data-role="parent"], [data-role="related"]')).toBeNull();

    // Two tags at most, the shared ones the backend chose: never the full list.
    expect(texts(root, ".foot .tag")).toEqual(["#shop-web", "#bugfix"]);

    // The disclosure row: milestones with the progress, children and PRs with their counts; nothing open yet.
    expect([...root.querySelectorAll("button.disclose")].map((button) => [button.getAttribute("data-disclose"), text(button, ".label"), text(button, ".count"), button.getAttribute("aria-expanded")])).toEqual([
      ["milestones", "里程碑", "2/4", "false"],
      ["children", "子对话", "1", "false"],
      ["refs", "PR/Issue", "1", "false"],
    ]);
    expect(root.querySelector(".section")).toBeNull();

    // Milestones: ✓ reached (the time only on hover), ● current, ○ planned.
    disclose("milestones");
    expect(card()!.querySelector('button[data-disclose="milestones"]')!.getAttribute("aria-expanded")).toBe("true");
    const milestones = [...card()!.querySelectorAll(".ms")].map((item) => [item.getAttribute("data-state"), text(item, ".mark"), text(item, ".ms-title")]);
    expect(milestones).toEqual([
      ["done", "✓", "定位原因：窄屏断点漏了结算页"],
      ["done", "✓", "提交 PR #42"],
      ["current", "●", "维护者审查"],
      ["planned", "○", "合并后验证"],
    ]);
    expect(card()!.querySelector<HTMLElement>('.ms[data-state="done"]')!.title).toMatch(/^达成于 /u);
    expect(card()!.querySelector(".ms .when")).toBeNull();
    // Under the current milestone: the task in progress, and the one a child conversation carries.
    const tasks = [...card()!.querySelectorAll('.ms[data-state="current"] .task')].map((item) => [item.getAttribute("data-kind"), text(item, ".mark"), text(item, ".task-text")]);
    expect(tasks).toEqual([
      ["now", "▸", "回复 review 意见"],
      ["child", "↳", "修手机端菜单图标重叠"],
    ]);
    expect(text(card(), '.task[data-kind="now"] .now-label')).toBe("正在做");
    expect(text(card(), ".task-child")).toBe("子对话「修复手机端菜单图标和标题重叠」");
    // Reached milestones keep their tasks to themselves.
    expect(card()!.querySelectorAll('.ms[data-state="done"] .task')).toHaveLength(0);

    // Child conversations, in place of the milestones (one section at a time): title, state, the milestone each is at.
    disclose("children");
    expect(card()!.querySelector('[data-section="milestones"]')).toBeNull();
    expect(card()!.querySelector('[data-section="children"]')!.getAttribute("aria-label")).toBe("子对话（1）");
    const children = card()!.querySelectorAll('[data-section="children"] button.child');
    expect(children).toHaveLength(1);
    expect(children[0]!.getAttribute("data-thread")).toBe(T.child);
    expect(text(children[0], ".child-title")).toBe("修复手机端菜单图标和标题重叠");
    expect(text(children[0], ".child-meta")).toBe("定位样式来源 · 0/1");
    expect(children[0]!.querySelector(".g")!.getAttribute("data-status")).toBe("waiting");

    // PRs and issues: number, title, state; a plain link out (the news under it has a line of its own, see below).
    disclose("refs");
    const ref = card()!.querySelector<HTMLAnchorElement>('[data-section="refs"] .ref a.ref-link')!;
    expect(text(ref, ".ref-number")).toBe("PR #42");
    expect(text(ref, ".ref-title")).toBe("fix(checkout): 窄屏下结算按钮不再压住表单");
    expect(text(ref, ".ref-state")).toBe("进行中");
    expect(ref.getAttribute("href")).toBe("https://github.com/acme/widgets/pull/42");
    expect(ref.getAttribute("rel")).toBe("noopener noreferrer");
    // The open section closes again.
    disclose("refs");
    expect(card()!.querySelector(".section")).toBeNull();
  });

  it("merges the thread's run state and the mainline's status into the one that matters most", () => {
    const view = env.views[T.main]!;
    const as = (threadStatus: ConversationView["threadStatus"], status: ConversationView["status"], summarizing = false, draft = false) => cardState({ ...view, threadStatus, status, draft }, summarizing);
    // A failed last turn comes first, before everything else.
    expect(as("failed", "done", true)).toBe("failed");
    expect(as("failed", "active", false, true)).toBe("failed");
    expect(as("waiting", "done", true)).toBe("waiting");
    expect(as("running", "paused", true)).toBe("running");
    expect(as("idle", "done", true)).toBe("summarizing");
    expect(as("idle", "done")).toBe("done");
    expect(as("unknown", "paused")).toBe("paused");
    expect(as("idle", "active")).toBe("idle");
    // A draft has no mainline status of its own.
    expect(as("idle", "done", false, true)).toBe("idle");
  });

  it("says 凝练中 while the backend summarizes the conversation itself (after a reply, the backfill)", async () => {
    env.views[T.main] = { ...env.views[T.main]!, threadStatus: "idle" };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(card()!.querySelector(".meta .state")!.getAttribute("data-state")).toBe("idle");
    env.publish("summarizing-1", { summarizing: [T.main] });
    await wait(0);
    expect(card()!.querySelector(".meta .state")!.getAttribute("data-state")).toBe("summarizing");
    expect(text(card(), ".meta .state .word")).toBe("凝练中");
    // Asking again while it runs would do nothing: the button says so and waits.
    const button = card()!.querySelector<HTMLButtonElement>(".resummarize")!;
    expect([button.textContent, button.disabled]).toEqual(["凝练中…", true]);
    env.publish("summarized-2", { summarizing: [] });
    await wait(0);
    expect(card()!.querySelector(".meta .state")!.getAttribute("data-state")).toBe("idle");
  });

  it.each([
    ["zh-CN", "✗失败", "上一轮失败"],
    ["en", "✗Failed", "Last turn failed"],
  ] as const)("says a failed last turn first, glyph and word in the danger colour, also for a child (%s)", async (locale, state, child) => {
    document.documentElement.lang = locale;
    const view = env.views[T.main]!;
    env.views[T.main] = { ...view, threadStatus: "failed", children: view.children.map((item) => ({ ...item, threadStatus: "failed" })) };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const root = card()!;
    const node = root.querySelector<HTMLElement>(".meta .state")!;
    expect(node.getAttribute("data-state")).toBe("failed");
    expect(node.textContent).toBe(state);
    // Not the card that could not read its conversation: that one is "error".
    expect(root.querySelector(".note.error")).toBeNull();
    disclose("children");
    const glyph = root.querySelector<HTMLElement>('[data-section="children"] .g')!;
    expect([glyph.textContent, glyph.getAttribute("data-status"), glyph.title]).toEqual(["✗", "failed", child]);
    // The colours: the danger token, never by colour alone (the word and the glyph say it too).
    expect(CARD_CSS).toMatch(/\.card \.state\[data-state="failed"\][^{]*\{[^}]*var\(--sb-danger\)/u);
    // The ✗ beside the word too: the state's glyph takes the state's colour.
    expect(node.querySelector(".g")?.textContent).toBe("✗");
    expect(CARD_CSS).toMatch(/\n\.card \.state \.g \{\s*color: inherit;\s*\}/u);
    expect(CARD_CSS).toMatch(/\.card \.g\[data-status="failed"\][^{]*\{[^}]*var\(--sb-danger\)/u);
  });

  it.each([
    ["zh-CN", "状态待确认", "open", "进行中"],
    ["en", "Status unknown", "closed", "Closed"],
  ] as const)("shows a pending Issue state until its update arrives (%s)", async (locale, pending, state, label) => {
    document.documentElement.lang = locale;
    const view = env.views[T.old]!;
    const issue = { ...view.refs[0]! };
    view.refs = [issue];
    delete issue.state;
    move(null, env.titleOf(T.old));
    await wait(SHOW_DELAY_MS);
    disclose("refs");
    const selector = '[data-section="refs"] .ref-state';
    expect(text(card(), selector)).toBe(pending);

    issue.state = state;
    env.publish("updated-issue");
    await wait(0);
    expect(text(card(), selector)).toBe(label);
    expect(card()!.querySelector(selector)?.getAttribute("data-state")).toBe(state);
  });

  it("marks a draft and shows what started it and the latest request", async () => {
    env.views[T.old] = { ...env.views[T.old]!, shownTags: ["shop", "widgets"] };
    move(null, env.titleOf(T.old));
    await wait(SHOW_DELAY_MS);
    const root = card()!;
    expect(text(root, ".title-text")).toBe("登录页样式检查");
    // No model has summarized it yet; the meta line says so, and explains nothing (the README does).
    expect(text(root, ".meta .draft")).toBe("未凝练");
    expect(root.querySelector<HTMLElement>(".meta .draft")!.hasAttribute("title")).toBe(false);
    expect(text(root, ".resummarize")).toBe("↻ 凝练");
    expect(root.querySelector<HTMLElement>(".resummarize")!.title).toContain("立即凝练");
    // A draft is no mainline yet: its state is the thread's, with no progress.
    expect(text(root, ".meta .state .word")).toBe("空闲");
    expect(root.querySelector(".meta .progress, .rail")).toBeNull();
    expect(text(root, ".meta .when")).toBe("2 天前");
    expect(texts(root, ".foot .tag")).toEqual(["#shop", "#widgets"]);
    expect(glance(root)).toEqual([
      ["origin", "起因", "把登录页的样式再检查一遍，错位的列出来"],
      ["asked", "请求", "把登录页的样式再检查一遍"],
    ]);
    expect(root.querySelector('button[data-disclose="milestones"]')).toBeNull();
    disclose("refs");
    expect(texts(card(), '[data-section="refs"] .ref-number')).toEqual(["Issue #3"]);
    expect(text(card(), '[data-section="refs"] .ref-title')).toBe("登录页按钮错位");
  });

  it("shows where a child came from; clicking the parent opens it and hides the card", async () => {
    move(null, env.titleOf(T.child));
    await wait(SHOW_DELAY_MS);
    const parent = card()!.querySelector<HTMLButtonElement>('.glance button.rel[data-role="parent"]')!;
    expect(text(card(), 'dt[data-role="parent"]')).toBe("来自");
    expect(text(parent, ".rel-title")).toBe("修复结算页在窄屏下错位");
    move(env.titleOf(T.child), parent);
    parent.click();
    expect(env.openThread).toHaveBeenCalledWith(T.main);
    expect(cardShown()).toBe(false);
  });

  it("opens a child conversation from the children list or from the task it carries", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    move(env.titleOf(T.main), card());
    disclose("children");
    card()!.querySelector<HTMLButtonElement>('[data-section="children"] button.child')!.click();
    expect(env.openThread).toHaveBeenLastCalledWith(T.child);
    expect(cardShown()).toBe(false);

    move(card(), env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    disclose("milestones");
    card()!.querySelector<HTMLButtonElement>(".task-child")!.click();
    expect(env.openThread).toHaveBeenLastCalledWith(T.child);
    expect(env.openThread).toHaveBeenCalledTimes(2);
    expect(cardShown()).toBe(false);
  });

  it("switches at once to another row while the card is open", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    move(env.titleOf(T.main), env.titleOf(T.child));
    // No new 400 ms wait: the card follows the pointer straight away…
    expect(cardShown()).toBe(true);
    expect(card()!.getAttribute("data-thread")).toBe(T.child);
    expect(card()!.style.top).toBe(`${ROW_TOP + ROW_HEIGHT}px`);
    // …and fills in as soon as the backend answers.
    await wait(0);
    expect(text(card(), ".title-text")).toBe("修复手机端菜单图标和标题重叠");
    expect(text(card(), '[data-role="now"] .now-title')).toBe("定位样式来源");
  });

  it("opens one section at a time, remembers per conversation which while the card stays, and forgets once it goes", async () => {
    const open = () => card()!.querySelector(".section")?.getAttribute("data-section") ?? null;
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    disclose("children");
    expect(open()).toBe("children");
    disclose("milestones");
    expect(open()).toBe("milestones");
    expect(card()!.querySelectorAll(".section")).toHaveLength(1);
    // Over to another conversation: nothing open there yet; then one of its own.
    move(env.titleOf(T.main), env.titleOf(T.child));
    await wait(0);
    expect(open()).toBeNull();
    // It has no children: no such section to open.
    expect(card()!.querySelector('button[data-disclose="children"]')).toBeNull();
    disclose("milestones");
    // Back and forth: each keeps its own.
    move(env.titleOf(T.child), env.titleOf(T.main));
    await wait(0);
    expect(open()).toBe("milestones");
    disclose("refs");
    move(env.titleOf(T.main), env.titleOf(T.child));
    await wait(0);
    expect(open()).toBe("milestones");
    move(env.titleOf(T.child), env.titleOf(T.main));
    await wait(0);
    expect(open()).toBe("refs");
    // The card goes: next time it starts closed.
    move(env.titleOf(T.main), env.content);
    await wait(HIDE_DELAY_MS);
    expect(cardShown()).toBe(false);
    move(env.content, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(open()).toBeNull();
  });

  it("wraps the title and the glance rows to two lines; one still cut opens in full in place, and nothing that shows in full has a tooltip", async () => {
    // Laid out: the latest request and the title need more than their two lines, the rest fit.
    const cut = new Set(["asked", "title"]);
    const clientHeight = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.dataset.clamp || this.classList.contains("clip-text") ? 40 : 0;
    });
    const scrollHeight = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      const line = this.dataset.clamp ?? this.closest<HTMLElement>("[data-clip]")?.dataset.clip;
      return line && cut.has(line) && !this.classList.contains("open") ? 80 : 40;
    });
    try {
      move(null, env.titleOf(T.main));
      await wait(SHOW_DELAY_MS);
      const root = card()!;
      // No tooltip repeats a text the card shows: not on the title, not on a row of the glance.
      expect(root.querySelector(".title [title], .title[title], .glance [title]:not(.t)")).toBeNull();
      // What fits stays plain text.
      expect(root.querySelector('[data-role="next"] button.clip')).toBeNull();
      expect(root.querySelector('[data-role="next"] .clip-text')?.textContent).toBe("合并后验证");
      // What is still cut is the button that opens it in full in place, saying so.
      const ask = () => card()!.querySelector<HTMLButtonElement>('[data-role="asked"] button.clip')!;
      expect(ask().getAttribute("aria-expanded")).toBe("false");
      expect(ask().getAttribute("aria-label")).toBe("请求：维护者回复了 #42，帮我看看（显示全部）");
      expect(ask().querySelector(".clip-text")!.classList.contains("open")).toBe(false);
      ask().click();
      expect(ask().getAttribute("aria-expanded")).toBe("true");
      expect(ask().getAttribute("aria-label")).toBe("请求：维护者回复了 #42，帮我看看（收起）");
      expect(ask().querySelector(".clip-text")!.classList.contains("open")).toBe(true);
      // The focus stays on it across the redraw, so the keyboard can close it again.
      expect(card()!.getRootNode() instanceof ShadowRoot ? (card()!.getRootNode() as ShadowRoot).activeElement : document.activeElement).toBe(ask());
      ask().click();
      expect(ask().getAttribute("aria-expanded")).toBe("false");
      // The title too: two lines, then a button, never a tooltip over the card.
      const title = card()!.querySelector<HTMLButtonElement>(".title button.clip")!;
      expect(title.getAttribute("aria-label")).toBe("标题：修复结算页在窄屏下错位（显示全部）");
      title.click();
      expect(card()!.querySelector(".title button.clip")!.getAttribute("aria-expanded")).toBe("true");
      expect(card()!.querySelector(".title [title]")).toBeNull();
    } finally {
      clientHeight.mockRestore();
      scrollHeight.mockRestore();
    }
  });

  it("handles a spin-off here in one click, drops it in two, and says on the card when a change did not go through", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const spinoff = () => card()!.querySelector('.spinoff[data-spinoff="s2"]')!;
    expect(text(spinoff(), ".spinoff-label")).toBe("引申问题");
    expect(texts(spinoff(), "button")).toEqual(["开子对话", "本对话处理", "忽略"]);
    spinoff().querySelector<HTMLButtonElement>("button.keep")!.click();
    await wait(10);
    expect(env.mutated).toEqual([{ op: "spinoffKeep", threadId: T.main, spinoffId: "s2" }]);
    expect(env.refresh).toHaveBeenCalled();
    // Dropping it cannot be undone: the first click arms the button, and screen readers hear it.
    const dismiss = () => spinoff().querySelector<HTMLButtonElement>("button.dismiss")!;
    dismiss().click();
    expect(dismiss().textContent).toBe("再点一次确认");
    expect(dismiss().hasAttribute("data-confirm")).toBe(true);
    expect(host()!.shadowRoot!.querySelector(".root > [aria-live]")!.textContent).toBe("忽略：3 秒内再点一次确认");
    expect(env.mutated).toHaveLength(1);
    dismiss().click();
    await wait(10);
    expect(env.mutated[1]).toEqual({ op: "spinoffDismiss", threadId: T.main, spinoffId: "s2" });
    // A change that fails is said in the card's language, the raw cause in the tooltip.
    const answer = env.invoke.getMockImplementation()!;
    env.invoke.mockImplementation(async (method, params) => {
      if (method === "mutate") throw new Error("[UNKNOWN_ITEM] No spin-off s2");
      return answer(method, params);
    });
    spinoff().querySelector<HTMLButtonElement>("button.keep")!.click();
    await wait(10);
    const note = card()!.querySelector<HTMLElement>('.change-failed[role="alert"]')!;
    expect(note.textContent).toBe("这一项已经不存在了");
    expect(note.title).toBe("No spin-off s2");
    // A cause the backend does not name: what did not happen, in words.
    env.invoke.mockImplementation(async (method, params) => {
      if (method === "mutate") throw new Error("Extension backend could not complete the call");
      return answer(method, params);
    });
    spinoff().querySelector<HTMLButtonElement>("button.keep")!.click();
    await wait(10);
    const again = card()!.querySelector<HTMLElement>('.change-failed[role="alert"]')!;
    expect(again.textContent).toBe("没有改成：后台没有完成这次请求");
    expect(again.title).toBe("Extension backend could not complete the call");
  });

  it("shows the rows it will have while the view loads, then stays where it is as the data arrives and a section opens", async () => {
    let release: () => void = () => undefined;
    const answer = env.invoke.getMockImplementation()!;
    env.invoke.mockImplementation(async (method, params) => {
      if (method === "conversation" && (params as { threadId: string }).threadId === T.main) await new Promise<void>((resolve) => (release = resolve));
      return answer(method, params);
    });
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    // A skeleton of the usual rows: title and meta, the rail, four glance rows, the disclosure row, the footer.
    expect(card()!.getAttribute("aria-busy")).toBe("true");
    expect(card()!.querySelector(".head.skeleton .title .bone")).not.toBeNull();
    expect(card()!.querySelector(".head.skeleton .meta .bone")).not.toBeNull();
    expect(card()!.querySelectorAll(".glance.skeleton dd")).toHaveLength(4);
    expect(card()!.querySelector(".more-row.skeleton")).not.toBeNull();
    expect(card()!.querySelector(".foot.skeleton")).not.toBeNull();
    expect(text(card(), ".sr-only")).toBe("正在读取…");
    const top = card()!.style.top;
    expect(top).toBe(`${ROW_TOP}px`);
    // The view arrives and the card grows taller than the window: it stays put and scrolls inside.
    Object.defineProperty(card(), "offsetHeight", { configurable: true, get: () => 900 });
    release();
    await wait(0);
    expect(card()!.hasAttribute("aria-busy")).toBe(false);
    expect(text(card(), ".title-text")).toBe("修复结算页在窄屏下错位");
    expect(card()!.style.top).toBe(top);
    expect(card()!.style.maxHeight).toBe(`${window.innerHeight - 8 - ROW_TOP}px`);
    disclose("milestones");
    expect(card()!.style.top).toBe(top);
    // A new version of the same view: still in place.
    env.publish("v-again");
    await wait(0);
    expect(card()!.style.top).toBe(top);
  });

  it("hides 150 ms after the pointer leaves the row, and stays while the pointer is on the card", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    move(env.titleOf(T.main), env.content);
    await wait(HIDE_DELAY_MS - 1);
    expect(cardShown()).toBe(true);
    await wait(1);
    expect(cardShown()).toBe(false);

    move(env.content, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(cardShown()).toBe(true);
    // Over to the card, across the gap.
    move(env.titleOf(T.main), card());
    await wait(2000);
    expect(cardShown()).toBe(true);
    move(card(), env.content);
    await wait(HIDE_DELAY_MS);
    expect(cardShown()).toBe(false);
  });

  it("moves beside a preview the host shows for the row, and stays while the pointer crosses it", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(card()!.style.left).toBe(`${SIDEBAR_WIDTH + 8}px`);
    // codexhost Web shows its own preview of the row at the sidebar's edge, a moment later.
    const preview = document.createElement("div");
    preview.style.position = "fixed";
    box(preview, { left: SIDEBAR_WIDTH - 4, top: ROW_TOP, width: 244, height: 196 });
    document.body.append(preview);
    await wait(0);
    expect(card()!.style.left).toBe(`${SIDEBAR_WIDTH - 4 + 244 + 8}px`);
    // On the way from the row to the card the pointer crosses the preview.
    move(env.titleOf(T.main), preview);
    await wait(HIDE_DELAY_MS * 2);
    expect(cardShown()).toBe(true);
    move(preview, card());
    await wait(HIDE_DELAY_MS * 2);
    expect(cardShown()).toBe(true);
    // The preview goes away while the pointer is on the card, and the card rebuilds: it does not jump.
    preview.remove();
    await wait(0);
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    expect(card()!.style.left).toBe(`${SIDEBAR_WIDTH - 4 + 244 + 8}px`);
    card()!.querySelector<HTMLButtonElement>(".compose-buttons .btn:not(.spawn)")!.click();
    move(card(), env.content);
    await wait(HIDE_DELAY_MS);
    expect(cardShown()).toBe(false);
    // Placing the card never changes the host element’s display.
    expect(preview.style.getPropertyValue("display")).toBe("");
    // Another row with no preview beside it: back to the sidebar's edge.
    move(null, env.titleOf(T.child));
    await wait(SHOW_DELAY_MS);
    expect(card()!.style.left).toBe(`${SIDEBAR_WIDTH + 8}px`);
  });

  it("goes under Codex Desktop's popover preview, and stays put once the pointer is on the card", async () => {
    // Desktop opens its preview as a top-layer popover 0.24 s after the pointer arrives; it may live anywhere in the DOM.
    const preview = document.createElement("div");
    preview.setAttribute("popover", "auto");
    box(preview, { left: SIDEBAR_WIDTH - 18, top: ROW_TOP, width: 320, height: 57 });
    env.sidebar.append(preview);
    let open = false;
    const query = document.querySelectorAll.bind(document);
    // jsdom has no Popover API; stand in for :popover-open.
    const spy = vi
      .spyOn(document, "querySelectorAll")
      .mockImplementation(((selector: string) => (selector === ":popover-open" ? (open ? [preview] : []) : query(selector))) as typeof document.querySelectorAll);
    try {
      move(null, env.titleOf(T.main));
      await wait(240);
      open = true;
      preview.dispatchEvent(new Event("toggle"));
      await wait(SHOW_DELAY_MS - 240);
      expect(cardShown()).toBe(true);
      expect([card()!.style.left, card()!.style.top]).toEqual([`${SIDEBAR_WIDTH - 18}px`, `${ROW_TOP + 57 + 8}px`]);
      // Crossing the preview keeps the card; once on the card, the preview closing does not move it.
      move(env.titleOf(T.main), preview);
      await wait(HIDE_DELAY_MS * 2);
      move(preview, card());
      open = false;
      preview.dispatchEvent(new Event("toggle"));
      await wait(HIDE_DELAY_MS * 2);
      expect(cardShown()).toBe(true);
      expect(card()!.style.top).toBe(`${ROW_TOP + 57 + 8}px`);
    } finally {
      spy.mockRestore();
    }
  });

  it("goes under the preview of Codex Desktop 26.1120, drawn by a fixed child of an empty popover", async () => {
    // Since 26.1120 the preview is an empty `popover="hint"` element; a fixed-position child placed
    // beside the row with CSS anchor positioning is what shows (and what covered the card).
    const preview = document.createElement("div");
    preview.setAttribute("popover", "hint");
    preview.setAttribute("role", "dialog");
    box(preview, { left: 0, top: 0, width: 0, height: 0 });
    const drawn = document.createElement("div");
    drawn.setAttribute("data-placement", "inline-end-start");
    drawn.style.position = "fixed";
    box(drawn, { left: SIDEBAR_WIDTH - 2, top: ROW_TOP, width: 320, height: 59 });
    preview.append(drawn);
    env.sidebar.append(preview);
    let open = false;
    const query = document.querySelectorAll.bind(document);
    // jsdom has no Popover API; stand in for :popover-open.
    const spy = vi
      .spyOn(document, "querySelectorAll")
      .mockImplementation(((selector: string) => (selector === ":popover-open" ? (open ? [preview] : []) : query(selector))) as typeof document.querySelectorAll);
    try {
      move(null, env.titleOf(T.main));
      await wait(SHOW_DELAY_MS);
      expect(cardShown()).toBe(true);
      // The card shows first; the preview opens after it, and the card makes room under it.
      open = true;
      preview.dispatchEvent(new Event("toggle"));
      await wait(0);
      expect([card()!.style.left, card()!.style.top]).toEqual([`${SIDEBAR_WIDTH - 2}px`, `${ROW_TOP + 59 + 8}px`]);
      expect(card()!.getAttribute("data-beside")).toBe("popover");
      // Crossing the drawn preview on the way to the card keeps the card.
      move(env.titleOf(T.main), drawn);
      await wait(HIDE_DELAY_MS * 2);
      expect(cardShown()).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("opens a child conversation for a new problem after a confirming click, and stays while the user types", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    const field = () => card()!.querySelector<HTMLInputElement>("input.compose-input")!;
    expect(host()!.shadowRoot!.activeElement).toBe(field());
    field().value = "Web 端视频点不开";
    field().dispatchEvent(new Event("input"));
    // The pointer wanders off, over another row too: the card stays with its conversation while the user types.
    move(env.titleOf(T.main), env.titleOf(T.child));
    move(env.titleOf(T.child), env.content);
    await wait(HIDE_DELAY_MS * 3);
    expect(cardShown()).toBe(true);
    expect(card()!.getAttribute("data-thread")).toBe(T.main);
    // A new version arriving while typing does not take the field away.
    env.publish("v-next");
    await wait(10);
    expect(field().value).toBe("Web 端视频点不开");
    expect(host()!.shadowRoot!.activeElement).toBe(field());
    // Enter arms the button; the second click opens the child.
    field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const button = () => card()!.querySelector<HTMLButtonElement>('[data-spawn="new"]')!;
    expect(button().textContent).toBe("再点一次确认");
    expect(env.spawned).toEqual([]);
    button().click();
    await wait(10);
    expect(env.spawned).toEqual([{ threadId: T.main, text: "Web 端视频点不开" }]);
    expect(env.refresh).toHaveBeenCalled();
    expect(text(card(), ".compose-result")).toContain("已开子对话「Web 端视频点不开」");
    card()!.querySelector<HTMLButtonElement>(".compose-result .btn")!.click();
    expect(env.openThread).toHaveBeenCalledWith("kid-1");
  });

  it("sends photos, videos and files along: picked, pasted or dropped, and keeps the card meanwhile", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    const field = () => card()!.querySelector<HTMLInputElement>("input.compose-input")!;
    field().value = "录屏里视频点不开";
    field().dispatchEvent(new Event("input"));
    // 📎 opens the picker; the window loses the focus to it and the pointer wanders: the card stays.
    const picker = host()!.shadowRoot!.querySelector<HTMLInputElement>("input.picker")!;
    const opened = vi.fn();
    picker.addEventListener("click", opened);
    const attach = card()!.querySelector<HTMLButtonElement>("button.attach")!;
    // Its name says what it adds; how else files get in (paste, drop) is the README's to say.
    expect(attach.getAttribute("aria-label")).toBe("添加照片、文件或视频");
    expect(attach.hasAttribute("title")).toBe(false);
    attach.focus();
    attach.click();
    expect(opened).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("blur"));
    move(env.titleOf(T.main), env.content);
    await wait(HIDE_DELAY_MS * 3);
    expect(cardShown()).toBe(true);
    const video = new File([new Uint8Array(1500)], "录屏.mov", { type: "video/quicktime" });
    const notes = new File(["hello"], "notes.txt", { type: "text/plain" });
    Object.defineProperty(picker, "files", { configurable: true, value: [video, notes] });
    picker.dispatchEvent(new Event("change"));
    window.dispatchEvent(new Event("focus"));
    await wait(2000);
    expect(texts(card(), ".attachment-name")).toEqual(["录屏.mov", "notes.txt"]);
    expect(texts(card(), ".attachment-size")).toEqual(["1 KB", "5 B"]);
    // What each file is, in words (no emoji).
    expect(texts(card(), ".attachment-icon")).toEqual(["视频", "文件"]);
    // With files attached, the card no longer goes when the window or the pointer leaves.
    window.dispatchEvent(new Event("blur"));
    move(env.content, env.titleOf(T.child));
    await wait(SHOW_DELAY_MS + HIDE_DELAY_MS);
    expect(card()!.getAttribute("data-thread")).toBe(T.main);
    // A screenshot pasted into the field gets a name of its own.
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const paste = withFiles("paste", [new File([png], "image.png", { type: "image/png" })], "clipboardData");
    field().dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    // Files dragged over the card can be dropped anywhere on it.
    const over = withFiles("dragover", [], "dataTransfer");
    card()!.querySelector(".head")!.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    expect(card()!.getAttribute("data-dragging")).toBe("松开即可添加附件");
    card()!.querySelector(".head")!.dispatchEvent(withFiles("drop", [new File(["a,b"], "data.csv", { type: "text/csv" })], "dataTransfer"));
    expect(card()!.hasAttribute("data-dragging")).toBe(false);
    expect(texts(card(), ".attachment-name")).toEqual(["录屏.mov", "notes.txt", "pasted-1.png", "data.csv"]);
    // Too large or too many: left out, with a word why.
    const huge = new File(["x"], "huge.mov", { type: "video/mp4" });
    Object.defineProperty(huge, "size", { value: 501 * 1024 * 1024 });
    Object.defineProperty(picker, "files", { configurable: true, value: [huge] });
    picker.dispatchEvent(new Event("change"));
    expect(text(card(), ".compose-notice")).toBe("「huge.mov」超过 500 MB，没有加上");
    const row = [...card()!.querySelectorAll(".attachment")].find((item) => item.textContent?.includes("notes.txt"))!;
    row.querySelector<HTMLButtonElement>(".attachment-remove")!.click();
    expect(texts(card(), ".attachment-name")).toEqual(["录屏.mov", "pasted-1.png", "data.csv"]);
    expect(card()!.querySelector(".compose-notice")).toBeNull();
    // The second click sends the files, then opens the child with them.
    field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    card()!.querySelector<HTMLButtonElement>('[data-spawn="new"]')!.click();
    await wait(10);
    expect(env.uploads).toEqual([
      { name: "录屏.mov", size: 1500, type: "video/quicktime" },
      { name: "pasted-1.png", size: 8, type: "image/png" },
      { name: "data.csv", size: 3, type: "text/csv" },
    ]);
    expect(env.chunks.find(({ id }) => id === "up-2")).toEqual({ id: "up-2", offset: 0, data: Buffer.from(png).toString("base64") });
    expect(env.spawned).toEqual([{ threadId: T.main, text: "录屏里视频点不开", attachments: ["up-1", "up-2", "up-3"] }]);
    expect(text(card(), ".compose-result")).toContain("已开子对话「录屏里视频点不开」");
    expect(card()!.querySelector(".attachment")).toBeNull();
    // Nothing is attached any more: the card goes with the pointer again.
    move(env.titleOf(T.child), env.content);
    await wait(HIDE_DELAY_MS * 2);
    expect(cardShown()).toBe(false);
  });

  it("sends the files again when the child did not open, since the backend keeps none of a failed try", async () => {
    const answer = env.invoke.getMockImplementation()!;
    let refuse = true;
    env.invoke.mockImplementation(async (method, params) => {
      if (method !== "spawn" || !refuse) return answer(method, params);
      refuse = false;
      throw new Error("[INTERNAL] /v1/delegate/start answered HTTP 500");
    });
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    const field = () => card()!.querySelector<HTMLInputElement>("input.compose-input")!;
    field().value = "表格读不出来";
    field().dispatchEvent(new Event("input"));
    card()!.dispatchEvent(withFiles("drop", [new File(["a,b"], "data.csv", { type: "text/csv" })], "dataTransfer"));
    const open = async () => {
      field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      card()!.querySelector<HTMLButtonElement>('[data-spawn="new"]')!.click();
      await wait(10);
    };
    await open();
    // Said in the card's language; the raw cause in the tooltip.
    expect(text(card(), ".compose-result")).toBe("没有开成：后台没有完成这次请求");
    expect(card()!.querySelector<HTMLElement>(".compose-result")!.title).toBe("/v1/delegate/start answered HTTP 500");
    expect(card()!.querySelector(".compose-result")!.getAttribute("role")).toBe("alert");
    expect(texts(card(), ".attachment-name")).toEqual(["data.csv"]);
    await open();
    expect(env.uploads.map(({ name }) => name)).toEqual(["data.csv", "data.csv"]);
    expect(env.spawned).toEqual([{ threadId: T.main, text: "表格读不出来", attachments: ["up-2"] }]);
    expect(text(card(), ".compose-result")).toContain("已开子对话「表格读不出来」");
  });

  it("says calmly that a child is still opening when codexhost has not answered, and keeps what was typed and attached until it shows up", async () => {
    const answer = env.invoke.getMockImplementation()!;
    env.invoke.mockImplementation(async (method, params) => {
      if (method === "spawn") throw new Error("[PENDING] No answer from codexhost yet; the child may still open under this conversation");
      return answer(method, params);
    });
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    const field = () => card()!.querySelector<HTMLInputElement>("input.compose-input")!;
    field().value = "表格  读不出来";
    field().dispatchEvent(new Event("input"));
    card()!.dispatchEvent(withFiles("drop", [new File(["a,b"], "data.csv", { type: "text/csv" })], "dataTransfer"));
    field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    card()!.querySelector<HTMLButtonElement>('[data-spawn="new"]')!.click();
    await wait(10);
    const notice = card()!.querySelector(".compose-result")!;
    expect(notice.textContent).toBe("正在打开子对话：codexhost 还没答复，先不要再点");
    expect(notice.textContent).not.toContain("没有开成");
    expect(notice.getAttribute("role")).toBeNull();
    expect(host()!.shadowRoot!.querySelector(".root > [aria-live]")?.textContent).toBe(notice.textContent);
    expect(field().value).toBe("表格  读不出来");
    expect(texts(card(), ".attachment-name")).toEqual(["data.csv"]);
    // The child opens in the background: the next version links it, and the card says so and lets go of the text and files.
    const view = env.views[T.main]!;
    env.views[T.main] = { ...view, spinoffs: [...view.spinoffs, { id: "s9", text: "表格 读不出来", at: NOW, state: "spawned", childThreadId: "kid-9" }] };
    field().blur();
    env.publish("v-linked");
    await wait(10);
    expect(text(card(), ".compose-result")).toContain("已开子对话「表格  读不出来」");
    expect(card()!.querySelector("input.compose-input")).toBeNull();
    expect(texts(card(), ".attachment-name")).toEqual([]);
    card()!.querySelector<HTMLButtonElement>(".compose-result .btn")!.click();
    expect(env.openThread).toHaveBeenCalledWith("kid-9");
  });

  it("says that a button waits for its second click from a status line that rebuilding the card leaves in place", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const live = host()!.shadowRoot!.querySelector(".root > [aria-live]")!;
    expect(live.getAttribute("role")).toBe("status");
    expect(card()!.querySelector("[aria-live]")).toBeNull();
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    const field = () => card()!.querySelector<HTMLInputElement>("input.compose-input")!;
    field().value = "视频点不开";
    field().dispatchEvent(new Event("input"));
    field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(live.textContent).toBe("开子对话：3 秒内再点一次确认");
    // A new version rebuilds the card; the line stays the same node, and is not said again.
    field().blur();
    env.views[T.main] = { ...env.views[T.main]!, title: "修复结算页：已合并" };
    env.publish("v-again");
    await wait(10);
    expect(host()!.shadowRoot!.querySelector(".root > [aria-live]")).toBe(live);
    expect(live.textContent).toBe("开子对话：3 秒内再点一次确认");
    // The button calms down, and so does the line.
    await wait(4000);
    expect(live.textContent).toBe("");
  });

  it("drops the files and stops sending them when the card closes", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    const field = () => card()!.querySelector<HTMLInputElement>("input.compose-input")!;
    field().value = "看看这个录屏";
    field().dispatchEvent(new Event("input"));
    card()!.dispatchEvent(withFiles("drop", [new File([new Uint8Array(3 * 512 * 1024)], "big.mov", { type: "video/mp4" })], "dataTransfer"));
    let release: () => void = () => undefined;
    env.invoke.mockImplementationOnce(async () => ({ id: "up-x", chunkBytes: 512 * 1024 }));
    env.invoke.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({ received: 1, done: false }))));
    field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    card()!.querySelector<HTMLButtonElement>('[data-spawn="new"]')!.click();
    await wait(10);
    // Three pieces go at once; the first is held back, the other two arrived.
    expect(text(card(), '[data-spawn="new"]')).toBe("正在上传附件 66%");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(cardShown()).toBe(false);
    release();
    await wait(10);
    expect(env.spawned).toEqual([]);
  });

  it("opens a child for a spin-off already noted, and the armed button calms down after a while", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const spinoff = () => card()!.querySelector<HTMLButtonElement>('[data-spawn="s2"]')!;
    expect(text(card(), '.spinoff[data-spinoff="s2"] .spinoff-text')).toBe("商品页的视频点开没反应");
    spinoff().click();
    expect(spinoff().textContent).toBe("再点一次确认");
    await wait(3100);
    expect(spinoff().textContent).toBe("开子对话");
    spinoff().click();
    spinoff().click();
    await wait(10);
    expect(env.spawned).toEqual([{ threadId: T.main, spinoffId: "s2" }]);
  });

  it("asks the model to summarize the conversation again, and says so until the new summary arrives", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const button = () => card()!.querySelector<HTMLButtonElement>(".resummarize")!;
    expect(button().textContent).toBe("↻ 凝练");
    expect(button().title).toBe("重新凝练");
    button().click();
    await wait(10);
    expect(env.invoke).toHaveBeenCalledWith("summarize", { threadId: T.main });
    expect(button().textContent).toBe("凝练中…");
    expect(button().disabled).toBe(true);
    // The new summary comes with the next version; when and by which model moved into the button's tooltip.
    env.views[T.main] = { ...env.views[T.main]!, summary: { at: Date.now() + 1000, model: "claude-haiku" } };
    env.publish("v-summary");
    await wait(10);
    expect(button().textContent).toBe("↻ 凝练");
    expect(button().title).toBe("重新凝练\n模型凝练 · 刚刚 · claude-haiku");
    expect(card()!.querySelector(".meta .summarized")).toBeNull();
  });

  it("says in its state line that a conversation at rest is being summarized", async () => {
    move(null, env.titleOf(T.old));
    await wait(SHOW_DELAY_MS);
    expect(card()!.querySelector(".meta .state")!.getAttribute("data-state")).toBe("idle");
    card()!.querySelector<HTMLButtonElement>(".resummarize")!.click();
    await wait(10);
    const state = card()!.querySelector(".meta .state")!;
    expect([state.getAttribute("data-state"), text(state, ".word")]).toEqual(["summarizing", "凝练中"]);
    expect(state.querySelectorAll(".dots i")).toHaveLength(9);
  });

  it("says why a summary was refused when no model is set for the conversation's agent", async () => {
    const answer = env.invoke.getMockImplementation()!;
    env.invoke.mockImplementation(async (method: string, params?: unknown) => {
      if (method === "summarize") throw new Error('[NO_SUMMARIZER] This conversation runs on the agent "pi", not Claude Code or Codex');
      return answer(method, params);
    });
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const button = () => card()!.querySelector<HTMLButtonElement>(".resummarize")!;
    button().click();
    await wait(10);
    expect(button().textContent).toBe("↻ 凝练");
    expect(button().disabled).toBe(false);
    const note = card()!.querySelector('.summary-refused[role="alert"]');
    expect(note?.textContent).toContain("这个 Agent 的对话按设置不发给模型");
    expect(note?.textContent).toContain("「设置」");
    expect(note?.textContent).toContain("总览页「设置」");
    // Another cause the backend names is said in the card's language too.
    env.invoke.mockImplementation(async (method: string, params?: unknown) => {
      if (method === "summarize") throw new Error("[STATE_FULL] The mainline state is full; delete mainlines you no longer need in the overview");
      return answer(method, params);
    });
    button().click();
    await wait(10);
    expect(card()!.querySelector('.summary-refused[role="alert"]')?.textContent).toBe("主线数据已满，请在总览页删除不用的主线");
    expect(card()!.querySelector<HTMLElement>('.summary-refused[role="alert"]')!.title).toBe("The mainline state is full; delete mainlines you no longer need in the overview");
    // A failure without a known code only puts the button back, as before.
    env.invoke.mockImplementation(async (method: string, params?: unknown) => {
      if (method === "summarize") throw new Error("[INTERNAL] backend exploded");
      return answer(method, params);
    });
    button().click();
    await wait(10);
    expect(card()!.querySelector(".summary-refused")).toBeNull();
    expect(button().textContent).toBe("↻ 凝练");
    // Closing the card forgets the note.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(cardShown()).toBe(false);
  });

  it("opens the rest of a long list of PRs and child conversations on request", async () => {
    const base = env.views[T.main]!;
    const ref = base.refs[0]!;
    const { activity: _news, ...quiet } = ref;
    const refs = [1044, 1046, 1051, 1081, 1090].map((number) => ({ ...quiet, key: `acme/widgets#${number}`, number }));
    const child = base.children[0]!;
    const children = Array.from({ length: 8 }, (_, i) => ({ ...child, threadId: `kid-${i}`, title: `子对话 ${i + 1}` }));
    env.views[T.main] = { ...base, refs, children };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const section = (role: string) => card()!.querySelector(`[data-section="${role}"]`)!;
    disclose("refs");
    expect(section("refs").querySelectorAll(".ref")).toHaveLength(3);
    const moreRefs = section("refs").querySelector<HTMLButtonElement>("button.more")!;
    expect(moreRefs.textContent).toBe("还有 2 个");
    moreRefs.click();
    expect(section("refs").querySelectorAll(".ref")).toHaveLength(5);
    expect(section("refs").querySelector("button.more")).toBeNull();
    disclose("children");
    expect(section("children").querySelectorAll(".child")).toHaveLength(6);
    section("children").querySelector<HTMLButtonElement>("button.more")!.click();
    expect(section("children").querySelectorAll(".child")).toHaveLength(8);
  });

  it("shows unseen GitHub news in a band under the glance, and lets the user mark it seen", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    const band = card()!.querySelector<HTMLElement>('[data-section="news"]')!;
    expect(band.previousElementSibling?.classList.contains("glance")).toBe(true);
    expect(band.getAttribute("aria-label")).toBe("PR 与 Issue 新动态");
    const row = band.querySelector(".news-row")!;
    expect([text(row, ".news-ref"), text(row, ".news-what"), text(row, ".news-age")]).toEqual(["#42", "有新评论", "25m"]);
    expect(row.querySelector(".pix")).not.toBeNull();
    row.querySelector<HTMLButtonElement>("button.seen")!.click();
    await wait(10);
    expect(env.invoke).toHaveBeenCalledWith("refs.seen", { key: "acme/widgets#42" });
    expect(env.refresh).toHaveBeenCalled();
  });

  it("shows the two newest pieces of news and the rest behind +N", async () => {
    const base = env.views[T.main]!;
    const ref = base.refs[0]!;
    const news = [42, 43, 44, 45].map((number, index) => ({ ...ref, key: `acme/widgets#${number}`, number, activity: { at: NOW - (index + 1) * 60_000, reason: "comment", unseen: true } }));
    env.views[T.main] = { ...base, refs: news };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(texts(card(), ".news-row .news-ref")).toEqual(["#42", "#43"]);
    const more = card()!.querySelector<HTMLButtonElement>(".news-more")!;
    expect(more.textContent).toBe("+2");
    expect(more.getAttribute("aria-label")).toBe("还有 2 条新动态");
    more.click();
    expect(texts(card(), ".news-row .news-ref")).toEqual(["#42", "#43", "#44", "#45"]);
    expect(card()!.querySelector(".news-more")).toBeNull();
  });

  it("puts a square on the row of a conversation with unseen GitHub news, until it is seen", async () => {
    const marker = () => host()?.shadowRoot?.querySelector<HTMLElement>(`.news-marker[data-thread="${T.main}"]`) ?? null;
    // The row's own icon, indented, with an empty strip before it (rows inside a project).
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    box(icon, { left: 40, top: ROW_TOP + 8, width: 16, height: 16 });
    env.rows[T.main]!.prepend(icon);
    env.publish("v-news", { alerts: [ref42] });
    await wait(0);
    expect(marker()?.hidden).toBe(false);
    // A 6 px square, no glyph: its tooltip says what it is in words.
    expect(marker()!.textContent).toBe("");
    expect(marker()!.title).toBe("PR 与 Issue 新动态");
    // Centered in the strip left of the icon, level with the row: clear of the icon, the title and the buttons.
    expect([marker()!.style.left, marker()!.style.top]).toEqual([`${(0 + 40 - 4) / 2}px`, `${ROW_TOP + ROW_HEIGHT / 2}px`]);
    // With no room before the icon, it goes on the icon's corner.
    box(icon, { left: 4, top: ROW_TOP + 8, width: 16, height: 16 });
    env.publish("v-news-2", { alerts: [ref42] });
    await wait(0);
    expect([marker()!.style.left, marker()!.style.top]).toEqual([`${4 + 16 - 3}px`, `${ROW_TOP + 8 + 2}px`]);
    // The hovered row shows its card (news first) instead of the bell.
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(marker()!.hidden).toBe(true);
    move(env.titleOf(T.main), env.content);
    await wait(HIDE_DELAY_MS);
    expect(marker()!.hidden).toBe(false);
    env.publish("v-seen", { alerts: [] });
    await wait(0);
    expect(marker()).toBeNull();
  });

  it("leaves the square until the user acts on it: a click on the row while the square shows, not on another row or the row's own buttons", async () => {
    const marker = () => host()?.shadowRoot?.querySelector<HTMLElement>(`.news-marker[data-thread="${T.main}"]`) ?? null;
    const seen = () => env.invoke.mock.calls.filter(([method]) => method === "refs.seenForThread").map(([, params]) => params);
    const click = (element: Element) => {
      pointer(element, "pointerdown", null);
      (element as HTMLElement).click();
    };
    env.publish("v-news", { alerts: [ref42] });
    await wait(0);
    expect(marker()?.hidden).toBe(false);
    // Opening another conversation from its row.
    move(null, env.titleOf(T.child));
    click(env.titleOf(T.child));
    await wait(10);
    // The row's own pin button: it does not open the conversation.
    const pin = env.rows[T.main]!.querySelector(".pin")!;
    move(env.titleOf(T.child), pin);
    expect(marker()!.hidden).toBe(true);
    click(pin);
    await wait(10);
    expect(seen()).toEqual([]);
    expect(marker()!.hidden).toBe(true);
    // The row itself: its bell was in sight as the pointer came onto the row (it hides while the row is hovered).
    move(pin, env.titleOf(T.main));
    click(env.titleOf(T.main));
    await wait(10);
    expect(seen()).toEqual([{ threadId: T.main }]);
    expect(env.refresh).toHaveBeenCalled();
  });

  it("counts a click on the row while its card shows the news, though no square was in sight", async () => {
    const seen = () => env.invoke.mock.calls.filter(([method]) => method === "refs.seenForThread").map(([, params]) => params);
    // No news in the snapshot yet, so no bell: the card has it from the conversation's view.
    move(null, env.titleOf(T.old));
    await wait(SHOW_DELAY_MS);
    expect(card()!.querySelector('[data-section="news"]')).toBeNull();
    pointer(env.titleOf(T.old), "pointerdown", null);
    (env.titleOf(T.old) as HTMLElement).click();
    await wait(10);
    expect(seen()).toEqual([]);
    move(env.titleOf(T.old), env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(card()!.querySelector('[data-section="news"]')).not.toBeNull();
    // A press hides the card at once; what it showed then counts for the click.
    pointer(env.titleOf(T.main), "pointerdown", null);
    expect(cardShown()).toBe(false);
    (env.titleOf(T.main) as HTMLElement).click();
    await wait(10);
    expect(seen()).toEqual([{ threadId: T.main }]);
  });

  it("counts Enter on a row whose square is in sight once, with the click it may bring", async () => {
    const seen = () => env.invoke.mock.calls.filter(([method]) => method === "refs.seenForThread").map(([, params]) => params);
    const row = env.rows[T.main]!;
    env.rows[T.child]!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await wait(10);
    expect(seen()).toEqual([]);
    env.publish("v-news", { alerts: [ref42] });
    await wait(0);
    row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    row.click();
    await wait(10);
    expect(seen()).toEqual([{ threadId: T.main }]);
  });

  it("hides when the pointer moves onto sidebar space that is no conversation", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    move(env.titleOf(T.main), env.section);
    await wait(HIDE_DELAY_MS);
    expect(cardShown()).toBe(false);
  });

  it("hides on Escape, on a click in the sidebar and when the page goes to the background", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(cardShown()).toBe(false);
    // Still on the same row: the card stays away until the pointer moves to another one.
    move(env.titleOf(T.main), env.rows[T.main]!.querySelector(".pin"));
    await wait(1000);
    expect(cardShown()).toBe(false);

    move(env.rows[T.main]!.querySelector(".pin"), env.titleOf(T.child));
    await wait(SHOW_DELAY_MS);
    expect(card()!.getAttribute("data-thread")).toBe(T.child);
    pointer(env.titleOf(T.child), "pointerdown", null);
    expect(cardShown()).toBe(false);

    move(env.titleOf(T.child), env.titleOf(T.old));
    await wait(SHOW_DELAY_MS);
    expect(cardShown()).toBe(true);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(cardShown()).toBe(false);
  });

  it("ignores touch, which has no hover", async () => {
    move(null, env.titleOf(T.main), "touch");
    await wait(1000);
    expect(cardShown()).toBe(false);
    expect(env.invoke).not.toHaveBeenCalled();
  });

  it("shows one short line when the backend fails, without throwing", async () => {
    env.failing.add(T.main);
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    // The state says the card could not read it (not "failed", which is a failed last turn); one
    // line says why in the card's language, the raw cause in its tooltip.
    expect(text(card(), '.meta .state[data-state="error"]')).toBe("✕读取失败");
    expect(card()!.querySelector('.meta .state[data-state="failed"]')).toBeNull();
    expect(texts(card(), ".note.error")).toEqual(["后台没有完成这次请求"]);
    expect(card()!.querySelector<HTMLElement>(".note.error")!.title).toBe("backend exploded");
    // A conversation the backend does not know.
    move(env.titleOf(T.main), env.titleOf(T.other));
    await wait(0);
    expect(texts(card(), ".note.error")).toEqual(["找不到这个对话"]);
    // Tried again on the next visit.
    env.failing.delete(T.main);
    move(env.titleOf(T.other), env.titleOf(T.main));
    await wait(0);
    expect(text(card(), ".title-text")).toBe("修复结算页在窄屏下错位");
  });

  it("caches each conversation until the snapshot version changes, then fetches the open card again", async () => {
    env.publish("v1");
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    move(env.titleOf(T.main), env.titleOf(T.child));
    await wait(0);
    move(env.titleOf(T.child), env.titleOf(T.main));
    await wait(0);
    expect(env.calls(T.main)).toBe(1);
    expect(env.calls(T.child)).toBe(1);

    // The same version again changes nothing.
    env.publish("v1");
    await wait(0);
    expect(env.calls(T.main)).toBe(1);

    env.views[T.main] = { ...env.views[T.main]!, title: "修复结算页：已合并，待验证" };
    env.publish("v2");
    await wait(0);
    expect(env.calls(T.main)).toBe(2);
    expect(text(card(), ".title-text")).toBe("修复结算页：已合并，待验证");

    // The child's view is from v1: visiting it fetches it again.
    move(env.titleOf(T.main), env.titleOf(T.child));
    await wait(0);
    expect(env.calls(T.child)).toBe(2);
  });

  it("keeps the card's nodes when a new version brings the same view, so clicks are not lost", async () => {
    env.publish("v1");
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    disclose("children");
    const child = card()!.querySelector('[data-section="children"] button.child');
    env.publish("v2");
    await wait(0);
    expect(env.calls(T.main)).toBe(2);
    expect(card()!.querySelector('[data-section="children"] button.child')).toBe(child);
  });

  it("folds the oldest reached milestones past eight, and done tasks, and unfolds them on request", async () => {
    const view = env.views[T.main]!;
    const reached: MilestoneView[] = Array.from({ length: 12 }, (_, index) => ({
      id: `d${index}`,
      title: `阶段 ${index + 1}`,
      state: "done",
      doneAt: NOW - (20 - index) * 3_600_000,
      tasks: [],
    }));
    const current = view.milestones.find((milestone) => milestone.state === "current")!;
    current.tasks = [
      ...Array.from({ length: 5 }, (_, index) => ({ id: `x${index}`, text: `做完的事 ${index + 1}`, done: true, at: NOW - 600_000 })),
      ...current.tasks,
    ];
    env.views[T.main] = { ...view, milestones: [...reached, current], progress: { done: 12, total: 13 } };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    disclose("milestones");
    // Thirteen milestones: the five oldest reached fold away, eight stay in sight.
    expect(text(card(), 'button.more[data-expand="milestones"]')).toBe("还有 5 个更早的里程碑");
    expect(texts(card(), ".ms-title")).toEqual(["阶段 6", "阶段 7", "阶段 8", "阶段 9", "阶段 10", "阶段 11", "阶段 12", "维护者审查"]);
    expect(text(card(), 'button.more[data-expand="tasks"]')).toBe("还有 2 项已完成");
    expect(texts(card(), '.task[data-kind="done"] .task-text')).toEqual(["做完的事 3", "做完的事 4", "做完的事 5"]);

    card()!.querySelector<HTMLButtonElement>('button.more[data-expand="milestones"]')!.click();
    expect(card()!.querySelectorAll(".ms")).toHaveLength(13);
    card()!.querySelector<HTMLButtonElement>('button.more[data-expand="tasks"]')!.click();
    expect(card()!.querySelectorAll('.task[data-kind="done"]')).toHaveLength(5);
    expect(cardShown()).toBe(true);
  });

  it("does not fold eight milestones or fewer", async () => {
    const view = env.views[T.main]!;
    const reached: MilestoneView[] = Array.from({ length: 6 }, (_, index) => ({ id: `d${index}`, title: `阶段 ${index + 1}`, state: "done", doneAt: NOW - (10 - index) * 3_600_000, tasks: [] }));
    const current = view.milestones.find((milestone) => milestone.state === "current")!;
    env.views[T.main] = { ...view, milestones: [...reached, current, view.milestones[3]!], progress: { done: 6, total: 8 } };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    disclose("milestones");
    expect(card()!.querySelector('button.more[data-expand="milestones"]')).toBeNull();
    expect(card()!.querySelectorAll(".ms")).toHaveLength(8);
  });

  it("keeps the card by its row when the host redraws the row while the pointer rests", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS / 2);
    const redrawn = env.rows[T.main]!.cloneNode(true) as HTMLElement;
    env.rows[T.main]!.replaceWith(redrawn);
    await wait(SHOW_DELAY_MS / 2);
    expect(cardShown()).toBe(true);
    expect(card()!.style.left).toBe(`${SIDEBAR_WIDTH + 8}px`);
    expect(card()!.style.top).toBe(`${ROW_TOP}px`);
  });

  it("follows a sidebar the host draws anew", async () => {
    const fresh = makeSidebar(IDS);
    env.sidebar.replaceWith(fresh.sidebar);
    move(null, fresh.rows[T.main]!.querySelector(".title"));
    await wait(SHOW_DELAY_MS);
    expect(cardShown()).toBe(false);
    await wait(REBIND_MS);
    move(env.content, fresh.rows[T.main]!.querySelector(".title"));
    await wait(SHOW_DELAY_MS);
    expect(cardShown()).toBe(true);
    expect(card()!.getAttribute("data-thread")).toBe(T.main);
  });

  it("speaks English on an English page", async () => {
    document.documentElement.lang = "en";
    move(null, env.titleOf(T.old));
    await wait(SHOW_DELAY_MS);
    expect(text(card(), ".meta .draft")).toBe("Not summarized");
    expect(text(card(), 'dt[data-role="origin"]')).toBe("Origin");
    move(env.titleOf(T.old), env.titleOf(T.main));
    await wait(0);
    expect(text(card(), ".meta .state .word")).toBe("Running");
    expect(glance(card()).map(([, label]) => label)).toEqual(["Now", "Next", "Last", "Asked"]);
    expect(texts(card(), "button.disclose .label")).toEqual(["Milestones", "Children", "PR/Issue"]);
    expect(texts(card(), ".foot button")).toEqual(["+ Child", "↻ Summarize"]);
    disclose("milestones");
    expect(text(card(), '.task[data-kind="now"] .now-label')).toBe("Doing");
    disclose("children");
    expect(card()!.querySelector('[data-section="children"]')!.getAttribute("aria-label")).toBe("Child conversations (1)");
  });

  it("leaves nothing behind when stopped", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    env.stop();
    expect(host()).toBeNull();
    expect(env.listeners.size).toBe(0);
    move(env.titleOf(T.main), env.titleOf(T.child));
    await wait(SHOW_DELAY_MS);
    expect(host()).toBeNull();
    expect(env.calls(T.child)).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// The host's own preview of a row: hidden while the card shows instead, and only then.

/** A host element whose box the browser would report: none while it or an ancestor is not displayed. */
function drawn(element: HTMLElement, rect: Rect) {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => {
      for (let node: Element | null = element; node; node = node.parentElement)
        if (getComputedStyle(node).display === "none") return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) };
      const { left, top, width, height } = rect;
      return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) };
    },
  });
}

/** codexhost Web's preview: a fixed child of body, its class names hashes, marked by an inline custom property. */
function webPreview(): HTMLElement {
  const preview = document.createElement("div");
  preview.className = "_card_1a2b3 _copyable_4c5d6";
  preview.setAttribute("role", "button");
  preview.setAttribute("tabindex", "0");
  preview.setAttribute("aria-label", "复制会话名称");
  preview.setAttribute("style", `position: fixed; left: ${SIDEBAR_WIDTH - 4}px; top: ${ROW_TOP}px; --dsh-hover-preview-fade: 100ms;`);
  const content = document.createElement("div");
  content.className = "_hoverContent_7e8f9";
  content.textContent = "Row 0";
  preview.append(content);
  drawn(preview, { left: SIDEBAR_WIDTH - 4, top: ROW_TOP, width: 244, height: 196 });
  return preview;
}

/** Whether the extension's rule for the host's previews (PREVIEW_CSS) applies to an element now. */
const hiddenByRule = (element: Element) => element.matches(PREVIEW_CSS.slice(0, PREVIEW_CSS.indexOf("{")));

/**
 * Codex Desktop 26.1120's preview: an empty popover whose id ends in -hover-card, drawn by a fixed
 * child. (jsdom has no Popover API, and its own style sheet hides every popover; the drawn child's
 * box follows the extension's rule instead, as Chromium draws it.)
 */
function desktopPreview(): { popover: HTMLElement; part: HTMLElement } {
  const popover = document.createElement("div");
  popover.id = "r5-hover-card";
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-label", "聊天预览");
  popover.setAttribute("popover", "hint");
  popover.className = "anchorHost-x1";
  box(popover, { left: 0, top: 0, width: 0, height: 0 });
  const part = document.createElement("div");
  part.setAttribute("data-placement", "inline-end-start");
  part.setAttribute("data-anchor-positioning", "native");
  part.style.position = "fixed";
  Object.defineProperty(part, "getBoundingClientRect", {
    configurable: true,
    value: () => {
      const [left, top, width, height] = hiddenByRule(popover) ? [0, 0, 0, 0] : [SIDEBAR_WIDTH - 2, ROW_TOP, 320, 59];
      return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) };
    },
  });
  popover.append(part);
  return { popover, part };
}

const suppressed = () => document.documentElement.hasAttribute(SUPPRESS_ATTRIBUTE);
const shownByHost = (element: Element) => getComputedStyle(element).display !== "none";

describe("the host's own preview of the row", () => {
  it("on codexhost Web: does not show from the moment the pointer rests on a conversation row until the card goes, then shows as before", async () => {
    const preview = webPreview();
    document.body.append(preview);
    expect(shownByHost(preview)).toBe(true);
    expect(hiddenByRule(preview)).toBe(false);
    move(null, env.titleOf(T.main));
    // The card is about to show for this row: the preview does not show first.
    expect(suppressed()).toBe(true);
    expect(shownByHost(preview)).toBe(false);
    await wait(SHOW_DELAY_MS);
    expect(cardShown()).toBe(true);
    expect(shownByHost(preview)).toBe(false);
    // Nothing to make room for: the card sits at the sidebar's edge.
    expect(card()!.style.left).toBe(`${SIDEBAR_WIDTH + 8}px`);
    expect(card()!.hasAttribute("data-beside")).toBe(false);
    move(env.titleOf(T.main), card());
    await wait(HIDE_DELAY_MS * 2);
    expect(shownByHost(preview)).toBe(false);
    move(card(), env.content);
    await wait(HIDE_DELAY_MS);
    expect(cardShown()).toBe(false);
    expect(suppressed()).toBe(false);
    expect(shownByHost(preview)).toBe(true);
    // Its own inline style is as the host left it.
    expect(preview.getAttribute("style")).toBe(`position: fixed; left: ${SIDEBAR_WIDTH - 4}px; top: ${ROW_TOP}px; --dsh-hover-preview-fade: 100ms;`);
  });

  it("on Codex Desktop 26.1120: the popover drawn by a fixed child does not show while the card shows, and shows again after", async () => {
    const { popover, part } = desktopPreview();
    env.sidebar.append(popover);
    let open = false;
    const query = document.querySelectorAll.bind(document);
    // jsdom has no Popover API; stand in for :popover-open.
    const spy = vi
      .spyOn(document, "querySelectorAll")
      .mockImplementation(((selector: string) => (selector === ":popover-open" ? (open ? [popover] : []) : query(selector))) as typeof document.querySelectorAll);
    try {
      move(null, env.titleOf(T.main));
      // Desktop opens its preview 0.24 s after the pointer arrives.
      await wait(240);
      open = true;
      popover.dispatchEvent(new Event("toggle"));
      expect(hiddenByRule(popover)).toBe(true);
      await wait(SHOW_DELAY_MS - 240);
      expect(cardShown()).toBe(true);
      expect(hiddenByRule(popover)).toBe(true);
      expect(part.style.getPropertyValue("display")).toBe("");
      expect([card()!.style.left, card()!.style.top]).toEqual([`${SIDEBAR_WIDTH + 8}px`, `${ROW_TOP}px`]);
      expect(card()!.hasAttribute("data-beside")).toBe(false);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(cardShown()).toBe(false);
      expect(hiddenByRule(popover)).toBe(false);
      expect(part.getBoundingClientRect().width).toBe(320);
    } finally {
      spy.mockRestore();
    }
  });

  it("stays as it is where the card does not show: off the conversation rows, on touch, and on a row the pointer only passes over", async () => {
    const preview = webPreview();
    document.body.append(preview);
    // Sidebar space that is no conversation.
    move(null, env.section);
    await wait(SHOW_DELAY_MS * 2);
    expect(suppressed()).toBe(false);
    expect(shownByHost(preview)).toBe(true);
    // Touch has no hover, and no card.
    move(env.section, env.titleOf(T.main), "touch");
    await wait(SHOW_DELAY_MS * 2);
    expect(cardShown()).toBe(false);
    expect(suppressed()).toBe(false);
    move(env.titleOf(T.main), env.content, "touch");
    // Passing over a row: hidden only while the card is about to show for it, shown again once the pointer has gone.
    move(env.content, env.titleOf(T.child));
    await wait(SHOW_DELAY_MS / 2);
    move(env.titleOf(T.child), env.content);
    expect(suppressed()).toBe(false);
    expect(shownByHost(preview)).toBe(true);
    await wait(SHOW_DELAY_MS * 2);
    expect(cardShown()).toBe(false);
    expect(shownByHost(preview)).toBe(true);
  });

  it("shows for another row the pointer is on while the card stays with its own conversation (the user typing in it)", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    const field = card()!.querySelector<HTMLInputElement>("input.compose-input")!;
    field.value = "视频点不开";
    field.dispatchEvent(new Event("input"));
    move(env.titleOf(T.main), env.titleOf(T.child));
    expect(card()!.getAttribute("data-thread")).toBe(T.main);
    expect(suppressed()).toBe(false);
    // Drafts and workspace headings also keep their own preview while the card is pinned.
    move(env.titleOf(T.child), env.section);
    await wait(HIDE_DELAY_MS * 2);
    expect(cardShown()).toBe(true);
    expect(suppressed()).toBe(false);
    move(env.section, env.content);
    expect(suppressed()).toBe(false);
    move(env.content, card());
    expect(suppressed()).toBe(true);
    move(card(), env.titleOf(T.main));
    expect(suppressed()).toBe(true);
  });

  it("keeps a fixed host menu beside the row interactive while the card is open", async () => {
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.setAttribute("style", "position: fixed; display: flex");
    drawn(menu, { left: SIDEBAR_WIDTH - 4, top: ROW_TOP, width: 244, height: 196 });
    document.body.append(menu);
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(cardShown()).toBe(true);
    expect(shownByHost(menu)).toBe(true);
    expect(card()!.style.left).toBe(`${SIDEBAR_WIDTH - 4 + 244 + 8}px`);
    env.stop();
    expect(suppressed()).toBe(false);
    expect(menu.style.getPropertyValue("display")).toBe("flex");
    expect(document.querySelector("[data-codexhost-mainline-styles]")).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------
// A conversation on another computer (codexhost Web's remote hosts).

describe("a conversation on another computer", () => {
  const HOST = "remote-peer:0d1e2f3a-aaaa-4bbb-8ccc-000000000001";

  beforeEach(() => {
    env.rows[T.main]!.setAttribute("data-host", HOST);
    env.views[T.main] = { ...env.views[T.main]!, host: { id: HOST, name: "测试主机", state: "connected" } };
  });

  it("names its host in every call, says which computer it is on, and opens a child there without files", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(env.invoke).toHaveBeenCalledWith("conversation", { threadId: T.main, hostId: HOST });
    expect(text(card(), ".head .host")).toBe("测试主机 · 已连接");
    expect(card()!.querySelector(".head .host")!.getAttribute("data-state")).toBe("connected");
    card()!.querySelector<HTMLButtonElement>(".resummarize")!.click();
    await wait(10);
    expect(env.invoke).toHaveBeenCalledWith("summarize", { threadId: T.main, hostId: HOST });
    // No files: none is offered, and dropping some says why.
    card()!.querySelector<HTMLButtonElement>(".compose-open")!.click();
    expect(card()!.querySelector("button.attach")).toBeNull();
    const why = "这个对话在另一台电脑上，子对话不能附带本机的文件";
    expect(text(card(), ".compose-notice")).toBe(why);
    card()!.dispatchEvent(withFiles("drop", [new File(["a,b"], "data.csv", { type: "text/csv" })], "dataTransfer"));
    expect(card()!.querySelector(".attachment")).toBeNull();
    expect(text(card(), ".compose-notice")).toBe(why);
    const field = card()!.querySelector<HTMLInputElement>("input.compose-input")!;
    field.value = "脚本在新机器上跑不起来";
    field.dispatchEvent(new Event("input"));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    card()!.querySelector<HTMLButtonElement>('[data-spawn="new"]')!.click();
    await wait(10);
    expect(env.uploads).toEqual([]);
    expect(env.spawned).toEqual([{ threadId: T.main, text: "脚本在新机器上跑不起来", hostId: HOST }]);
    // The child opened on the same computer: opening it names that host.
    card()!.querySelector<HTMLButtonElement>(".compose-result .btn")!.click();
    expect(env.openThread).toHaveBeenCalledWith("kid-1", HOST);
  });

  it("names its host when a spin-off is handled here", async () => {
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    card()!.querySelector<HTMLButtonElement>('.spinoff[data-spinoff="s2"] button.keep')!.click();
    await wait(10);
    expect(env.mutated).toEqual([{ op: "spinoffKeep", threadId: T.main, spinoffId: "s2", hostId: HOST }]);
  });

  it("opens its child conversations by their host", async () => {
    const view = env.views[T.main]!;
    env.views[T.main] = { ...view, children: view.children.map((child) => ({ ...child, hostId: HOST })) };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    move(env.titleOf(T.main), card());
    disclose("children");
    card()!.querySelector<HTMLButtonElement>('[data-section="children"] button.child')!.click();
    expect(env.openThread).toHaveBeenLastCalledWith(T.child, HOST);
  });

  it("says when its computer is not connected, and names none for a local conversation", async () => {
    env.views[T.main] = { ...env.views[T.main]!, host: { id: HOST, state: "offline" } };
    move(null, env.titleOf(T.main));
    await wait(SHOW_DELAY_MS);
    expect(text(card(), ".head .host")).toBe("另一台电脑 · 离线");
    move(env.titleOf(T.main), env.titleOf(T.child));
    await wait(10);
    expect(env.invoke).toHaveBeenCalledWith("conversation", { threadId: T.child });
    expect(card()!.querySelector(".head .host")).toBeNull();
    // A local conversation offers a child as usual.
    expect(card()!.querySelector(".foot .compose-open")).not.toBeNull();
  });
});

describe("the hovered row", () => {
  it("gets nothing drawn on it: the card's meta line says how far it got", async () => {
    move(null, env.titleOf(T.main));
    await wait(PREFETCH_DELAY_MS);
    // Fetched while the pointer rests, but nothing of the extension's sits on the row, over its title or its buttons.
    expect(host()?.shadowRoot?.querySelector(".badge") ?? null).toBeNull();
    expect(env.rows[T.main]!.children).toHaveLength(3);
    await wait(SHOW_DELAY_MS);
    expect(text(card(), ".meta .progress")).toBe("2/4");
    // The overlay holds the card, the news squares, the summary with its list, the file picker and the status line: nothing else.
    expect([...host()!.shadowRoot!.querySelector(".root")!.children].map((child) => child.className)).toEqual(["card", "summary", "news-list", "picker", "sr-only"]);
    move(env.titleOf(T.main), env.titleOf(T.child));
    await wait(0);
    expect(text(card(), ".meta .progress")).toBe("0/1");
    move(env.titleOf(T.child), env.titleOf(T.old));
    await wait(0);
    // No milestones, no progress.
    expect(card()!.querySelector(".meta .progress")).toBeNull();
  });
});

describe("news whose conversation has no row in sight", () => {
  const NOT_LISTED = "55555555-eeee-4eee-8eee-555555555555";
  const ref7: RefView = { ...ref42, key: "acme/widgets#7", number: 7, title: "登录按钮错位", origin: { threadId: T.old, title: "登录页样式检查", turn: 2 } };
  const ref9: RefView = { ...ref42, key: "acme/widgets#9", number: 9, title: "菜单在窄屏下重叠", origin: { threadId: NOT_LISTED, title: "菜单重叠", turn: 1 }, activity: { at: NOW - 3 * 60_000, reason: "merged", unseen: true } };
  const summary = () => host()?.shadowRoot?.querySelector<HTMLButtonElement>(".summary") ?? null;
  const shownSummary = () => (summary() && !summary()!.hidden ? summary() : null);
  const list = () => host()?.shadowRoot?.querySelector<HTMLElement>(".news-list") ?? null;
  const marker = (threadId: string) => host()?.shadowRoot?.querySelector<HTMLElement>(`.news-marker[data-thread="${threadId}"]:not([hidden])`) ?? null;
  const boxOfSummary = () => {
    const left = parseFloat(summary()!.style.left);
    const top = parseFloat(summary()!.style.top);
    return { left, top, right: left + 44, bottom: top + 20 };
  };

  it("counts it in one ■ N button at the top of the sidebar: a row folded away, of no size, scrolled away, or none", async () => {
    // Every conversation with news has a row in sight: squares on the rows, no summary.
    env.publish("v1", { alerts: [ref42, ref7] });
    await wait(0);
    expect(marker(T.main)).not.toBeNull();
    expect(marker(T.old)).not.toBeNull();
    expect(shownSummary()).toBeNull();
    // Its row in a collapsed group (display: none), and one not listed at all.
    const group = document.createElement("div");
    group.style.display = "none";
    env.sidebar.append(group);
    group.append(env.rows[T.old]!);
    env.publish("v2", { alerts: [ref42, ref7, ref9] });
    await wait(0);
    expect(shownSummary()?.tagName).toBe("BUTTON");
    expect(summary()!.getAttribute("type")).toBe("button");
    expect(summary()!.getAttribute("aria-label")).toBe("2 条 PR 与 Issue 新动态");
    // An accent square and the count: the square is drawn, the count is text.
    expect(summary()!.querySelector(".pix")).not.toBeNull();
    expect(summary()!.textContent).toBe("2");
    expect(marker(T.old)).toBeNull();
    // A row in sight keeps its own square and is not counted.
    expect(marker(T.main)).not.toBeNull();
    // At the top of the sidebar, clear of its first section's title and its rows.
    const spot = boxOfSummary();
    expect(spot.top).toBeLessThan(60);
    expect(spot.left).toBeGreaterThanOrEqual(0);
    expect(spot.right).toBeLessThanOrEqual(SIDEBAR_WIDTH);
    // The group unfolds, but the row has no size yet; then it is scrolled away below the sidebar.
    env.sidebar.append(env.rows[T.old]!);
    box(env.rows[T.old]!, { left: 0, top: 0, width: 0, height: 0 });
    await wait(REBIND_MS);
    expect(summary()!.getAttribute("data-count")).toBe("2");
    box(env.rows[T.old]!, { left: 0, top: 900, width: SIDEBAR_WIDTH, height: ROW_HEIGHT });
    await wait(REBIND_MS);
    expect(summary()!.getAttribute("data-count")).toBe("2");
    // In sight again: its square is back on its row, and the summary counts one.
    box(env.rows[T.old]!, { left: 0, top: ROW_TOP + 2 * ROW_HEIGHT, width: SIDEBAR_WIDTH, height: ROW_HEIGHT });
    await wait(REBIND_MS);
    expect(marker(T.old)).not.toBeNull();
    expect(summary()!.getAttribute("aria-label")).toBe("1 条 PR 与 Issue 新动态");
    // Seen: gone.
    env.publish("v3", { alerts: [ref42] });
    await wait(0);
    expect(shownSummary()).toBeNull();
    document.documentElement.lang = "en";
    env.publish("v4", { alerts: [ref9] });
    await wait(0);
    expect(summary()!.getAttribute("aria-label")).toBe("1 new on your PRs and issues");
  });

  it("goes where it covers none of the host's text or buttons", async () => {
    // The host's own header at the top of the sidebar: its name on the left, two buttons on the right.
    const header = document.createElement("div");
    box(header, { left: 0, top: 0, width: SIDEBAR_WIDTH, height: 40 });
    const name = document.createElement("span");
    name.textContent = "Threads";
    box(name, { left: 12, top: 10, width: 50, height: 20 });
    const buttons = [200, 228].map((left) => {
      const button = document.createElement("button");
      button.setAttribute("aria-label", "New");
      box(button, { left, top: 8, width: 24, height: 24 });
      return button;
    });
    header.append(name, ...buttons);
    env.sidebar.prepend(header);
    env.publish("v1", { alerts: [ref9] });
    await wait(0);
    const spot = boxOfSummary();
    const clear = (other: { left: number; top: number; width: number; height: number }) =>
      spot.right <= other.left || spot.left >= other.left + other.width || spot.bottom <= other.top || spot.top >= other.top + other.height;
    expect(clear({ left: 12, top: 10, width: 50, height: 20 })).toBe(true);
    expect(clear({ left: 200, top: 8, width: 24, height: 24 })).toBe(true);
    expect(clear({ left: 228, top: 8, width: 24, height: 24 })).toBe(true);
    // In the header's free middle, level with its name and buttons, as far right as it goes.
    expect(spot).toEqual({ left: 153, top: 10, right: 197, bottom: 30 });
    // Nothing of the host was touched.
    expect(header.children).toHaveLength(3);
  });

  it("lists that news: what happened, where it came from; open the conversation (seen first) or Got it", async () => {
    env.publish("v1", { alerts: [ref42, ref9] });
    await wait(0);
    expect(summary()!.getAttribute("aria-expanded")).toBe("false");
    summary()!.click();
    expect(list()!.hidden).toBe(false);
    expect(summary()!.getAttribute("aria-expanded")).toBe("true");
    expect(list()!.getAttribute("role")).toBe("dialog");
    expect(list()!.getAttribute("aria-label")).toBe("PR 与 Issue 新动态");
    const items = list()!.querySelectorAll(".news-item");
    expect(items).toHaveLength(1);
    expect(text(items[0], ".ref-number")).toBe("acme/widgets#9");
    expect(text(items[0], ".ref-title")).toBe("菜单在窄屏下重叠");
    expect(texts(items[0], ".news-item-meta")).toEqual(["已合并 · 3 分钟前", "来自对话「菜单重叠」第 1 轮"]);
    expect(texts(items[0], "button")).toEqual(["打开对话", "知道了"]);
    // The focus goes into the list; Escape closes it and brings the focus back.
    expect(host()!.shadowRoot!.activeElement?.textContent).toBe("打开对话");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(list()!.hidden).toBe(true);
    expect(host()!.shadowRoot!.activeElement).toBe(summary());
    // A press elsewhere closes it too.
    summary()!.click();
    pointer(env.content, "pointerdown", null);
    expect(list()!.hidden).toBe(true);
    // Got it: that news is seen.
    summary()!.click();
    [...list()!.querySelectorAll("button")].find((button) => button.textContent === "知道了")!.click();
    await wait(10);
    expect(env.invoke).toHaveBeenCalledWith("refs.seen", { key: "acme/widgets#9" });
    expect(env.refresh).toHaveBeenCalled();
    // Open the conversation: its news is marked seen first (opening may load another page), then it opens.
    const order: string[] = [];
    env.invoke.mockImplementationOnce(async (method, params) => {
      order.push(`${method} ${(params as { key: string }).key}`);
      return { ok: true };
    });
    env.openThread.mockImplementationOnce((threadId: string) => void order.push(`open ${threadId}`));
    [...list()!.querySelectorAll("button")].find((button) => button.textContent === "打开对话")!.click();
    expect(list()!.hidden).toBe(true);
    await wait(10);
    expect(order).toEqual(["refs.seen acme/widgets#9", `open ${NOT_LISTED}`]);
    // Once seen, the summary goes.
    env.publish("v2", { alerts: [ref42] });
    await wait(0);
    expect(shownSummary()).toBeNull();
  });
});

describe("hover layout", () => {
  const rect = (left: number, top: number, width: number, height: number): Box => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  const size = { width: 320, height: 200 };

  it("puts the card right of the sidebar, level with the row, and moves it up near the bottom", () => {
    const sidebar = rect(0, 0, 260, 800);
    expect(cardSpot(rect(0, 100, 260, 32), sidebar, size, { width: 1200, height: 800 })).toEqual({ left: 268, top: 100 });
    expect(cardSpot(rect(0, 700, 260, 32), sidebar, size, { width: 1200, height: 800 })).toEqual({ left: 268, top: 592 });
    // A sidebar on the right gets the card on its left; a window too narrow for either keeps it inside.
    expect(cardSpot(rect(900, 100, 300, 32), rect(900, 0, 300, 800), size, { width: 1200, height: 800 })).toEqual({ left: 572, top: 100 });
    expect(cardSpot(rect(0, 100, 260, 32), sidebar, size, { width: 500, height: 800 })).toEqual({ left: 172, top: 100 });
  });

  it("stacks the card under a short host preview, over it near the bottom, and beside a tall one", () => {
    const sidebar = rect(0, 0, 260, 800);
    const viewport = { width: 1200, height: 800 };
    // Codex Desktop: a 57px preview starting a little inside the sidebar's edge.
    expect(cardSpot(rect(0, 100, 260, 32), sidebar, size, viewport, rect(242, 100, 320, 57))).toEqual({ left: 242, top: 165 });
    expect(cardSpot(rect(0, 700, 260, 32), sidebar, size, viewport, rect(242, 700, 320, 57))).toEqual({ left: 242, top: 492 });
    // codexhost Web: a 196px preview; the card goes to its right.
    expect(cardSpot(rect(0, 100, 260, 32), sidebar, size, viewport, rect(256, 100, 244, 196))).toEqual({ left: 508, top: 100 });
  });

  it("puts the news square left of the row's icon, clear of the title and the row's own buttons", () => {
    const sidebar = document.createElement("nav");
    box(sidebar, { left: 0, top: 0, width: 260, height: 800 });
    const row = document.createElement("div");
    box(row, { left: 0, top: 100, width: 260, height: 32 });
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    box(icon, { left: 36, top: 108, width: 16, height: 16 });
    const title = document.createElement("span");
    title.textContent = "A long conversation title";
    box(title, { left: 58, top: 107, width: 140, height: 18 });
    const pin = document.createElement("button");
    box(pin, { left: 206, top: 106, width: 20, height: 20 });
    row.append(icon, title, pin);
    sidebar.append(row);
    document.body.append(sidebar);
    const spot = newsBadgeSpot(row, sidebar)!;
    // A 6 px square around this point.
    const square = { left: spot.x - 3, right: spot.x + 3, top: spot.y - 3, bottom: spot.y + 3 };
    expect(square.right).toBeLessThanOrEqual(36);
    for (const other of [title, pin]) {
      const rect = other.getBoundingClientRect();
      expect(square.right <= rect.left || square.left >= rect.right || square.bottom <= rect.top || square.top >= rect.bottom).toBe(true);
    }
  });

  it("puts no square on a row folded into a group of no height, or in one not shown", () => {
    const sidebar = document.createElement("nav");
    box(sidebar, { left: 0, top: 0, width: 260, height: 800 });
    const group = document.createElement("div");
    const row = document.createElement("div");
    box(row, { left: 0, top: 100, width: 260, height: 32 });
    group.append(row);
    sidebar.append(group);
    document.body.append(sidebar);
    expect(newsBadgeSpot(row, sidebar)).not.toBeNull();
    // Folded: the group clips its rows to no height.
    group.style.overflow = "hidden";
    box(group, { left: 0, top: 100, width: 260, height: 0 });
    expect(inSight(row, sidebar)).toBeNull();
    expect(newsBadgeSpot(row, sidebar)).toBeNull();
    // Hidden: display none somewhere above it.
    group.style.overflow = "";
    group.style.display = "none";
    expect(newsBadgeSpot(row, sidebar)).toBeNull();
  });

  it("puts the summary on the first free line at the top of the sidebar, as far right as it goes", () => {
    const sidebar = rect(0, 50, 260, 750);
    const viewport = { width: 1200, height: 800 };
    const summary = { width: 44, height: 20 };
    const none = { hard: [], buttons: [], rows: [], scrolling: [] };
    expect(summarySpot(sidebar, summary, viewport, none)).toEqual({ left: 210, top: 56, over: false });
    // A title and two buttons on the first line: between them, level with them.
    const hard = [rect(12, 60, 50, 20), rect(200, 58, 24, 24), rect(228, 58, 24, 24)];
    expect(summarySpot(sidebar, summary, viewport, { ...none, hard })).toEqual({ left: 153, top: 60, over: false });
    // The first lines full of text: the first line below them, 3 pixels clear.
    const full = [rect(6, 50, 250, 40)];
    expect(summarySpot(sidebar, summary, viewport, { ...none, hard: full })).toEqual({ left: 210, top: 94, over: false });
  });

  it("keeps the summary off rows, buttons as wide as a row and lists that scroll, unless there is no other room", () => {
    const viewport = { width: 1200, height: 800 };
    const summary = { width: 44, height: 20 };
    // Codex Desktop: the sidebar is the list that scrolls, its rows from its top; above it the
    // window's title bar, empty but for the window's own buttons on its left.
    const sidebar = rect(0, 96, 260, 700);
    const rows = Array.from({ length: 10 }, (_, i) => rect(6, 96 + i * 32, 248, 30));
    const newChat = rect(6, 52, 248, 36);
    const content = { hard: [], buttons: [newChat], rows, scrolling: [rect(0, 96, 260, 700)] };
    // Above the list and its "New chat" bar, level with the window's buttons and clear of them.
    const top = summarySpot(sidebar, summary, viewport, content, [rect(0, 0, 84, 44)]);
    expect(top).toEqual({ left: 210, top: 12, over: false });
    // No room above: over the list (it moves along when the list scrolls), never on the window's buttons.
    const tight = summarySpot(rect(0, 30, 260, 700), summary, viewport, { ...content, buttons: [], rows: [], scrolling: [rect(0, 30, 260, 700)] }, [rect(0, 0, 84, 44)]);
    expect(tight).toEqual({ left: 210, top: 36, over: true });
    // Rows everywhere and nowhere else to go: on the empty end of a row.
    const crowded = summarySpot(rect(0, 8, 260, 700), summary, viewport, { hard: Array.from({ length: 10 }, (_, i) => rect(40, 8 + i * 32, 120, 30)), buttons: [], rows: Array.from({ length: 10 }, (_, i) => rect(6, 8 + i * 32, 248, 30)), scrolling: [] });
    expect(crowded).toEqual({ left: 210, top: 13, over: false });
    // A narrow sidebar on Desktop: never over the window's close, minimize and zoom buttons.
    const narrow = summarySpot(rect(0, 0, 120, 700), summary, viewport, { hard: [], buttons: [], rows: [], scrolling: [] }, [rect(0, 0, 84, 44)]);
    expect(narrow.top).toBeGreaterThanOrEqual(44 + 3);
  });

  it("tells the host's text, icons, small controls and fields from wide rows and buttons, and leaves out what is not on screen", () => {
    env.stop();
    document.body.replaceChildren();
    const root = document.createElement("div");
    box(root, { left: 0, top: 0, width: 260, height: 800 });
    const title = document.createElement("div");
    title.textContent = "Threads";
    box(title, { left: 0, top: 10, width: 260, height: 20 });
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    box(icon, { left: 8, top: 40, width: 16, height: 16 });
    const small = document.createElement("button");
    box(small, { left: 230, top: 40, width: 20, height: 20 });
    const wide = document.createElement("button");
    box(wide, { left: 6, top: 70, width: 248, height: 30 });
    const field = document.createElement("input");
    box(field, { left: 6, top: 104, width: 248, height: 28 });
    const row = document.createElement("div");
    row.setAttribute("role", "treeitem");
    box(row, { left: 6, top: 140, width: 248, height: 30 });
    const hidden = document.createElement("div");
    hidden.style.display = "none";
    const inside = document.createElement("button");
    box(inside, { left: 6, top: 10, width: 20, height: 20 });
    hidden.append(inside);
    // A list scrolled so that its first row is above its top edge: that row is not on screen.
    const list = document.createElement("div");
    list.style.overflow = "auto";
    box(list, { left: 0, top: 180, width: 260, height: 100 });
    const away = document.createElement("button");
    box(away, { left: 6, top: 150, width: 20, height: 20 });
    list.append(away);
    const ours = document.createElement("div");
    ours.setAttribute("data-ours", "");
    box(ours, { left: 0, top: 0, width: 260, height: 800 });
    root.append(title, icon, small, wide, field, row, hidden, list, ours);
    document.body.append(root);
    const area = rect(0, 0, 260, 300);
    const content = hostContent(document, area, (element) => element.hasAttribute("data-ours"));
    expect(content.hard).toEqual([rect(0, 10, 260, 20), rect(8, 40, 16, 16), rect(230, 40, 20, 20), rect(6, 104, 248, 28)]);
    expect(content.buttons).toEqual([rect(6, 70, 248, 30)]);
    expect(content.rows).toEqual([rect(6, 140, 248, 30)]);
    // The conversation rows the surface knows count as rows, whatever they are made of.
    const plain = document.createElement("div");
    box(plain, { left: 6, top: 220, width: 248, height: 30 });
    list.append(plain);
    expect(hostContent(document, area, () => false, (element) => element === plain).rows).toContainEqual(rect(6, 220, 248, 30));
  });
});
