/**
 * The page each README image is taken from. Only the host around the extension is mocked here (a
 * plain codexhost-like window: a sidebar of conversations, a conversation, a selection toolbar);
 * everything the extension draws is its real code, fed from the demo data through demoBackend():
 * the overview page (`mount`), and on the "web" surface the sidebar hover card (`startHover`) and
 * the ★ Save button (`startFavorites`), driven by the real controller and web adapter.
 *
 * The "summary" scene is not for the README: it shows "■ N" (news whose conversation has no row in
 * sight) at the top of a mock codexhost Web sidebar and of a mock Codex Desktop sidebar, through the
 * real Web and Desktop adapters, so that one can check by eye that it covers none of the host's text
 * or buttons. The "row" scene hovers a row of those mocks, card open, to check that nothing of the
 * extension sits on the row itself. The "card" scene shows the hover card in one of its states
 * (CardScene), each made from the demo data by `cardInvoke`; both are checks, not README images.
 *
 * Every scene can take a highlight colour (`accent`) and the glass on or off (`glass`), handed to
 * the extension the way codexhost does: in the settings of the snapshot, and in the page's storage.
 * `backdrop` puts a made-up wallpaper behind a translucent host, as codexhost shows a picture set by
 * the user ("wallpaper"), or a dark busy one for the worst case behind the glass ("busy"). The
 * "sheet" scene lays images already drawn side by side with their captions.
 *
 * scripts/screenshots/run.mjs bundles this file, opens it in headless Chrome with a scene in
 * `window.__SCENE__`, and calls `__finish()` once the scene is ready to learn what to capture.
 */
import type { ConversationView } from "../../src/core/conversation-view.js";
import { webSessionId } from "../../src/core/hosts.js";
import type { Accent, Locale } from "../../src/core/model.js";
import type { SnapshotResultV2 } from "../../src/core/rpc.js";
import { createDesktopAdapter } from "../../src/desktop/adapter.js";
import type { DesktopApi, DesktopSidebarRow, PageApi, StorageApi, WebApi } from "../../src/host/types.js";
import { mount } from "../../src/page/index.js";
import { startController } from "../../src/ui/controller.js";
import { startFavorites } from "../../src/ui/favorites/index.js";
import { startHover } from "../../src/ui/hover/index.js";
import { createWebAdapter } from "../../src/web/adapter.js";
import { demoBackend } from "./backend.js";
import { demo, IDS, type Demo } from "./demo.js";

/**
 * The states of the hover card the "card" scene shows. "lit": unseen news, PRs and issues opened;
 * "long": long text in every row of the glance; "long-open": the same with the request opened in
 * full; "tags": two long tags in the footer; "narrow": a window so narrow the card shrinks.
 */
export type CardScene =
  | "typical"
  | "news"
  | "lit"
  | "spinoff"
  | "milestones"
  | "milestones30"
  | "children"
  | "refs"
  | "draft"
  | "remote"
  | "summarizing"
  | "failed"
  | "error"
  | "compose"
  | "long"
  | "long-open"
  | "tags"
  | "narrow";

export interface Scene {
  scene: "hover" | "save" | "overview" | "summary" | "card" | "row" | "capsule" | "sheet";
  /** The card scene's state. */
  card?: CardScene;
  locale: Locale;
  scheme: "light" | "dark";
  /** The overview's tab. */
  tab?: "conversations" | "favorites" | "refs";
  /**
   * A check of the overview page rather than a README image (written to dist/screenshots): "Needs
   * you" with the cursor on its first row, a row opened, the list by project, no conversations, a
   * search with no result, Favorites, PRs and issues with news, the top of Settings, and the agent
   * integration with a change shown.
   */
  check?: PageCheck;
  /** The image's width in CSS pixels, when it is not the README's. */
  width?: number;
  /** The summary and row scenes: whose sidebar is mocked; and whether the summary's list is open. */
  surface?: "web" | "desktop";
  list?: boolean;
  /** The time the demo data is relative to. */
  now: number;
  /** The extension's icon, as a data URL, for the overview page's tab. */
  icon?: string;
  /** The highlight colour chosen in the settings; the default when missing. */
  accent?: Accent;
  /** The glass turned off in the settings. */
  glass?: boolean;
  /** A made-up wallpaper behind a translucent host. */
  backdrop?: "wallpaper" | "busy";
  /** Capture only the hover card, with a little room around it (for sheets). */
  crop?: "card";
  /** The "sheet" scene: a title, and images already drawn (data URLs) in rows, with their captions. */
  sheet?: { title: string; columns: number; images: Array<{ src: string; caption: string }>; plain?: boolean };
}

export type PageCheck =
  | "needs"
  | "expanded"
  | "project"
  | "empty"
  | "noresult"
  | "favorites"
  | "prs"
  | "settings"
  | "agents"
  | "prs-top"
  | "prs-open"
  | "prs-merged"
  | "prs-closed"
  | "prs-unknown"
  | "prs-all"
  | "prs-number-down"
  | "prs-number-up"
  | "prs-search"
  | "prs-long"
  | "prs-long-open"
  | "prs-gh";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

declare global {
  interface Window {
    __SCENE__: Scene;
    __state?: "ready" | "failed";
    __error?: string;
    /** Where the pointer rests, for the runner to move the mouse there. */
    __target?: () => { x: number; y: number };
    /** Lays the scene out for the capture and says what to capture. */
    __finish?: () => Promise<Rect>;
  }
}

const SVG = "http://www.w3.org/2000/svg";
const scene = window.__SCENE__;
const data: Demo = demo(scene.locale, scene.now);
/** A made-up remote host, for the card of a conversation on another computer. */
const REMOTE_HOST = "remote-peer:demo-build-01";
/** The look the scene asks for, as the user would set it. */
const look = { ...(scene.accent ? { accent: scene.accent } : {}), ...(scene.glass === false ? { glass: false } : {}) };
const invoke = withLook(cardInvoke(demoBackend(data), scene.card));

/** The demo backend with the scene's look in the settings each snapshot carries. */
function withLook(base: (method: string, params?: unknown) => Promise<unknown>): (method: string, params?: unknown) => Promise<unknown> {
  return async (method, params) => {
    const answer = await base(method, params);
    if (method !== "snapshot") return answer;
    const snapshot = answer as SnapshotResultV2;
    return snapshot.settings ? { ...snapshot, settings: { ...snapshot.settings, ...look } } : snapshot;
  };
}

/**
 * The demo backend as the card scene needs it: the login conversation (the row the pointer rests
 * on) changed to show the state asked for. Its views come from the real `conversationView`, shown
 * tags (`shownTags`) included.
 */
function cardInvoke(base: (method: string, params?: unknown) => Promise<unknown>, card: CardScene | undefined): (method: string, params?: unknown) => Promise<unknown> {
  const zh = scene.locale === "zh-CN";
  // The states that show the login conversation's unseen PR news; the others have seen it.
  const news = card === "news" || card === "spinoff" || card === "lit";
  return async (method, params) => {
    const threadId = (params as { threadId?: unknown } | undefined)?.threadId;
    if (method === "conversation" && threadId === IDS.login && card === "error") throw new Error("Extension backend could not complete the call");
    const answer = await base(method, params);
    // The capsule over the conversation, which is off by default.
    if (method === "snapshot" && scene.scene === "capsule") {
      const snapshot = answer as SnapshotResultV2;
      return snapshot.settings ? { ...snapshot, settings: { ...snapshot.settings, showCapsule: true } } : snapshot;
    }
    if (method === "snapshot" && card && !news) {
      // The login conversation's PR news seen already: the card shows none, other rows keep theirs.
      const snapshot = answer as SnapshotResultV2;
      if (snapshot.alerts) return { ...snapshot, alerts: snapshot.alerts.filter((ref) => ref.origin?.threadId !== IDS.login) };
      return snapshot;
    }
    if (method !== "conversation") return answer;
    let view = { ...(answer as ConversationView) };
    if (threadId !== IDS.login || !card) return view;
    if (!news) view.refs = view.refs.map(({ activity, ...ref }) => (activity ? { ...ref, activity: { ...activity, unseen: false } } : ref));
    if (card !== "spinoff") view.spinoffs = view.spinoffs.filter((spinoff) => spinoff.state !== "open");
    if (card === "remote") view = { ...view, host: { id: REMOTE_HOST, name: zh ? "构建机" : "Build box", state: "connected" } };
    // At rest, so that the state line shows the summary under way (a running thread would outrank it).
    if (card === "summarizing") view = { ...view, threadStatus: "idle" };
    // codexhost says the last turn failed.
    if (card === "failed") view = { ...view, threadStatus: "failed" };
    if (card === "tags" || card === "narrow") view = { ...view, shownTags: zh ? ["checkout-redesign-2027", "accessibility-audit"] : ["checkout-redesign-2027", "accessibility-audit"] };
    if (card === "long" || card === "long-open") view = longView(view, zh);
    if (card === "milestones30") {
      const current = view.milestones.find((milestone) => milestone.state === "current")!;
      const reached = Array.from({ length: 25 }, (_, index) => ({
        id: `r${index + 1}`,
        title: zh ? `第 ${index + 1} 轮回归检查` : `Regression pass ${index + 1}`,
        state: "done" as const,
        doneAt: data.now - (26 - index) * 3_600_000,
        tasks: [],
      }));
      const planned = [zh ? "灰度发布" : "Staged rollout", zh ? "全量上线" : "Full release", zh ? "观察一周错误率" : "Watch errors for a week", zh ? "写复盘" : "Write the retrospective"].map((title, index) => ({
        id: `p${index + 1}`,
        title,
        state: "planned" as const,
        tasks: [],
      }));
      view = { ...view, milestones: [...reached, current, ...planned], current, progress: { done: 25, total: 30 } };
    }
    return view;
  };
}

/** The login conversation with long text in every row of the glance, a long title, and a parent and a link with long titles. */
function longView(view: ConversationView, zh: boolean): ConversationView {
  const long = (text: string) => text;
  const milestones = view.milestones.map((milestone) =>
    milestone.state === "current"
      ? { ...milestone, title: long(zh ? "处理评审意见：按钮间距、窄屏截图、表单在 375px 和 414px 两种宽度下的换行" : "Address the review: button spacing, narrow screenshots, and how the form wraps at 375 and 414 px") }
      : milestone.state === "planned"
        ? { ...milestone, title: zh ? "合并后在线上验证手机、平板和桌面三种宽度，并请设计同事确认按钮间距" : "After the merge, check phones, tablets and desktops in production and have design confirm the spacing" }
        : milestone,
  );
  const lastIndex = milestones.reduce((best, item, index) => (item.state === "done" && (item.doneAt ?? 0) >= (milestones[best]?.doneAt ?? 0) ? index : best), 0);
  milestones[lastIndex] = { ...milestones[lastIndex]!, title: zh ? "提交 PR #42：表单改用 CSS Grid，补上窄屏截图测试和 iPad 横屏的检查" : "Open PR #42: the form on CSS Grid, narrow-screen snapshot tests and an iPad landscape check" };
  const current = milestones.find((milestone) => milestone.state === "current");
  return {
    ...view,
    title: zh ? "解决登录页在窄屏下错位，同时检查注册页、找回密码页和结算页的表单是否也有同样的问题" : "Fix the login page layout on narrow screens, and check whether the sign-up, password reset and checkout forms have the same problem",
    milestones,
    ...(current ? { current } : {}),
    now: { text: zh ? "回复评审：按钮间距改成 12px，并更新 375px 和 414px 两张截图" : "Reply to the review: buttons 12 px apart, and new screenshots at 375 and 414 px", at: view.now?.at ?? data.now },
    lastPrompt: {
      text: zh
        ? "评审说按钮间距再大一点，改完把截图也更新一下；另外看看注册页是不是也有同样的问题，有的话先记成引申问题，别在这里改"
        : "The reviewer wants more space between the buttons; update the screenshots too, and see whether the sign-up page has the same problem; if so, note it as a spin-off, do not fix it here",
      at: view.lastPrompt?.at ?? data.now,
    },
    parent: { threadId: IDS.docs, title: zh ? "整理登录、注册和结算三个页面在手机上的布局问题，并按优先级排好修复顺序" : "Collect the phone layout problems of the login, sign-up and checkout pages, and order the fixes by priority", threadStatus: "idle", draft: false },
  };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: Array<Node | string | null>): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  for (const child of children) if (child !== null) node.append(child);
  return node;
}

/** The host's own small buttons on a conversation row (pin, archive), shown while the row is hovered. */
function rowTools(): HTMLElement {
  const zh = scene.locale === "zh-CN";
  return el("span", { class: "row-tools" }, tool("pin", zh ? "置顶" : "Pin"), tool("archive", zh ? "归档" : "Archive"));
}

/** A small line icon of the mock host: a speech bubble, a folder, a plus, an arrow, codexhost Web's "add to chat", and a few sidebar tools. */
function glyph(name: "chat" | "folder" | "plus" | "send" | "addToChat" | "search" | "sidebar" | "filter" | "chevronDown" | "chevronRight" | "pin" | "archive", className: string): SVGSVGElement {
  const paths = {
    chat: ["M3 3.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7.5L4.5 14v-2.5H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z"],
    folder: ["M2 4.5a1 1 0 0 1 1-1h3.2l1.4 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"],
    plus: ["M8 3.5v9", "M3.5 8h9"],
    send: ["M8 13V3.5", "M4 7.5 8 3.5l4 4"],
    addToChat: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z", "M12 7v6", "M9 10h6"],
    search: ["M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z", "M10.3 10.3 14 14"],
    sidebar: ["M2.5 3.5h11v9h-11z", "M6 3.5v9"],
    filter: ["M2.5 4h11", "M4.5 8h7", "M6.5 12h3"],
    chevronDown: ["M4.5 6.5 8 10l3.5-3.5"],
    chevronRight: ["M6.5 4.5 10 8l-3.5 3.5"],
    pin: ["M6 2.5h4l-.5 4 2 2v1h-7v-1l2-2z", "M8 9.5V14"],
    archive: ["M2.5 3.5h11v3h-11z", "M3.5 6.5V12a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V6.5", "M6.5 9h3"],
  }[name];
  const big = name === "addToChat";
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", big ? "0 0 24 24" : "0 0 16 16");
  svg.setAttribute("class", className);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", big ? "2" : "1.4");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  for (const d of paths) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** The arrow of the mouse pointer, which headless Chrome does not draw itself. */
function pointer(x: number, y: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 20 24");
  svg.setAttribute("class", "pointer");
  svg.style.left = `${x}px`;
  svg.style.top = `${y}px`;
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", "M1.5 1.5v17.2l4.3-4.1 2.9 6.6 3-1.3-2.9-6.5h6z");
  path.setAttribute("fill", "#111");
  path.setAttribute("stroke", "#fff");
  path.setAttribute("stroke-width", "1.5");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

const storage: StorageApi = { get: async () => ({ ...look }), set: async (values) => values, onChange: () => () => undefined };

/** The host's sidebar: workspaces with their conversations, the open one selected. */
function sidebar(selected: string): HTMLElement {
  const groups = data.sidebar.map((group) =>
    el(
      "div",
      { class: "ws" },
      el("div", { class: "ws-head" }, glyph("folder", "ws-icon"), el("span", {}, group.workspace)),
      ...group.rows.map((row) =>
        el(
          "div",
          {
            class: "row",
            role: "treeitem",
            "data-row-key": `session:${row.threadId}`,
            ...(row.threadId === selected ? { "aria-current": "page", "aria-selected": "true" } : {}),
          },
          glyph("chat", "row-icon"),
          el("span", { class: "row-title" }, row.title),
          rowTools(),
        ),
      ),
    ),
  );
  return el(
    "aside",
    { class: "sidebar", "data-cx-region": "sidebar" },
    el("div", { class: "new-chat" }, glyph("plus", "new-icon"), el("span", {}, data.host.newChat)),
    el("div", { class: "side-list" }, ...groups),
  );
}

/**
 * The host's conversation: a header, the user's message, the agent's reply and the composer. Behind
 * the hover card the messages are only sketched (no `messages`), so no sentence is cut off by the card.
 */
function conversation(title: string, messages?: { user: string; reply: readonly string[] }): HTMLElement {
  const sketch = !messages;
  const bars = (widths: readonly number[]) => widths.map((width) => el("div", { class: "bar", style: `width: ${width}%` }));
  return el(
    "main",
    { class: "main", "data-cx-region": "conversation" },
    el("header", { class: "topbar", "data-cx-region": "topbar" }, el("span", { class: "topbar-title" }, title)),
    el(
      "div",
      { class: sketch ? "thread sketch" : "thread" },
      messages
        ? el("div", { class: "msg user", "data-chat-flow-kind": "user" }, el("div", { class: "bubble" }, messages.user))
        : el("div", { class: "msg user" }, el("div", { class: "bubble" }, ...bars([100]))),
      messages
        ? el("div", { class: "msg agent", "data-chat-flow-kind": "assistant" }, ...messages.reply.map((text) => el("p", {}, text)))
        : el("div", { class: "msg agent" }, el("div", { class: "para" }, ...bars([96, 88, 64])), el("div", { class: "para" }, ...bars([92, 40]))),
    ),
    el("div", { class: "composer" }, el("span", { class: "composer-hint" }, data.host.composer), el("span", { class: "send" }, glyph("send", "send-icon"))),
  );
}

function webApi(): WebApi {
  return {
    id: "second-brain",
    apiVersion: 1,
    signal: new AbortController().signal,
    dom: { mount: () => undefined },
    track: () => undefined,
    assets: { url: (path) => path },
    storage,
    backend: { invoke },
  };
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(test: () => boolean, what: string, ms = 5000): Promise<void> {
  const started = performance.now();
  while (!test()) {
    if (performance.now() - started > ms) throw new Error(`Timed out waiting for ${what}`);
    await sleep(25);
  }
}

function rectOf(element: Element): Rect {
  const box = element.getBoundingClientRect();
  return { x: Math.round(box.left), y: Math.round(box.top), width: Math.round(box.width), height: Math.round(box.height) };
}

function canvas(): HTMLElement {
  const root = el("div", { class: "canvas", "data-scheme": scene.scheme, "data-scene": scene.scene, ...(scene.backdrop ? { "data-backdrop": scene.backdrop } : {}) });
  if (scene.width) root.style.width = `${scene.width}px`;
  document.body.append(root);
  return root;
}

// ---------------------------------------------------------------------------------------------
// The sidebar hover card

async function hoverScene(): Promise<void> {
  const root = canvas();
  const frame = el("div", { class: "window" }, sidebar(data.open.threadId), conversation(data.open.title));
  // Over a wallpaper the window is narrower: the card reaches past it, over the bare picture.
  if (scene.backdrop) frame.style.width = "560px";
  root.append(frame);
  const adapter = createWebAdapter(webApi(), document);
  const controller = startController(adapter);
  startHover(adapter, controller);
  await controller.refresh();
  const row = document.querySelector<HTMLElement>(`[data-row-key="session:${IDS.login}"]`)!;
  // The square of the conversation whose PR was merged, beside its row.
  await until(() => Boolean(hoverRoot()?.querySelector(".news-marker:not([hidden])")), "the news square");
  // Where the mouse goes: on the row's title.
  window.__target = () => {
    const box = row.getBoundingClientRect();
    return { x: Math.round(box.left + 80), y: Math.round(box.top + box.height / 2) };
  };
  window.__finish = async () => {
    await until(() => Boolean(shownCard()?.querySelector(".head .title")), "the hover card");
    await fitAndPoint(root, frame, row, true);
    return rectOf(root);
  };
}

const shownCard = () => hoverRoot()?.querySelector<HTMLElement>(".card:not([hidden])") ?? null;

/**
 * Lets the window reach below the card, as a real window would (`exact`: and end there, as the README
 * image does), and draws the mouse pointer (which headless Chrome does not) resting after the row's title.
 */
async function fitAndPoint(root: HTMLElement, frame: HTMLElement, row: HTMLElement, exact = false): Promise<void> {
  await nextFrame();
  const card = shownCard();
  if (card) {
    const bottom = card.getBoundingClientRect().bottom;
    const top = frame.getBoundingClientRect().top;
    const height = Math.ceil(bottom - top + 18);
    frame.style.height = `${exact ? height : Math.max(height, Math.ceil(frame.getBoundingClientRect().height))}px`;
  }
  await nextFrame();
  const words = document.createRange();
  words.selectNodeContents(row.querySelector(".row-title")!);
  const end = words.getBoundingClientRect().right;
  const box = row.getBoundingClientRect();
  const tools = row.querySelector(".row-tools")?.getBoundingClientRect();
  const tip = Math.min(end + 10, (tools && tools.width > 0 ? tools.left : box.right) - 17);
  root.append(pointer(Math.round(tip) - 2, Math.round(box.top + box.height / 2)));
  await nextFrame();
}

// ---------------------------------------------------------------------------------------------
// The hover card in each of its states (checks)

/** The button of the shown card that `selector` names. */
function cardButton(selector: string): HTMLElement {
  const button = shownCard()?.querySelector<HTMLElement>(selector);
  if (!button) throw new Error(`No ${selector} on the card`);
  return button;
}

async function cardScene(): Promise<void> {
  const state = scene.card ?? "typical";
  const root = canvas();
  const target = state === "draft" ? IDS.perf : IDS.login;
  const side = sidebar(data.open.threadId);
  // So narrow a window that the sidebar takes it all, and the card shrinks over it.
  const narrow = state === "narrow";
  if (narrow) side.style.width = "100%";
  const frame = el("div", { class: "window" }, side, narrow ? null : conversation(data.open.title));
  root.append(frame);
  // A conversation on another computer: codexhost Web keys its row by its host too.
  if (state === "remote") side.querySelector(`[data-row-key="session:${IDS.login}"]`)!.setAttribute("data-row-key", `session:${webSessionId(IDS.login, REMOTE_HOST)}`);
  const adapter = createWebAdapter(webApi(), document);
  const controller = startController(adapter);
  startHover(adapter, controller);
  await controller.refresh();
  const row = [...side.querySelectorAll<HTMLElement>(".row")].find((item) => item.getAttribute("data-row-key")?.includes(target) || (state === "remote" && item.getAttribute("data-row-key")?.startsWith("session:web-remote:")))!;
  window.__target = () => {
    const box = row.getBoundingClientRect();
    return { x: Math.round(box.left + 80), y: Math.round(box.top + box.height / 2) };
  };
  window.__finish = async () => {
    await until(() => Boolean(shownCard()?.querySelector(state === "error" ? ".note.error" : ".head .title")), "the hover card");
    if (state === "milestones" || state === "milestones30") cardButton('[data-disclose="milestones"]').click();
    if (state === "children") cardButton('[data-disclose="children"]').click();
    if (state === "refs" || state === "lit") cardButton('[data-disclose="refs"]').click();
    if (state === "long-open") {
      await sleep(60);
      cardButton('[data-role="asked"] button.clip').click();
      // As after a click with the mouse: nothing drawn as focused.
      await sleep(20);
      (hoverRoot()?.activeElement as HTMLElement | null)?.blur();
    }
    if (state === "summarizing") cardButton(".resummarize").click();
    if (state === "compose" || state === "remote") {
      cardButton(".compose-open").click();
      const field = cardButton("input.compose-input") as HTMLInputElement;
      field.value = scene.locale === "zh-CN" ? "注册页的验证码图片加载不出来" : "The sign-up captcha image does not load";
      field.dispatchEvent(new Event("input"));
      if (state === "compose") {
        const transfer = new DataTransfer();
        transfer.items.add(new File([new Uint8Array(2_400_000)], scene.locale === "zh-CN" ? "验证码录屏.mov" : "captcha-recording.mov", { type: "video/quicktime" }));
        shownCard()!.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
      }
      field.blur();
    }
    await sleep(120);
    await fitAndPoint(root, frame, row);
    if (scene.crop === "card") {
      // The card alone, to its border: what is around it in the made-up window only distracts in a sheet.
      const box = rectOf(shownCard()!);
      return { x: box.x - 1, y: box.y - 1, width: box.width + 2, height: box.height + 2 };
    }
    return rectOf(root);
  };
}

// ---------------------------------------------------------------------------------------------
// The capsule over the open conversation, its popover open (a check)

async function capsuleScene(): Promise<void> {
  const root = canvas();
  const frame = el("div", { class: "window" }, sidebar(data.open.threadId), conversation(data.open.title));
  root.append(frame);
  const adapter = createWebAdapter(webApi(), document);
  const controller = startController(adapter);
  await controller.refresh();
  const capsule = () => document.querySelector("[data-codexhost-mainline]")?.shadowRoot ?? null;
  await until(() => Boolean(capsule()?.querySelector(".root:not([hidden]) .capsule")), "the capsule");
  window.__finish = async () => {
    const pill = capsule()!.querySelector<HTMLElement>(".capsule")!;
    pill.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, button: 0 }));
    pill.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, composed: true, button: 0 }));
    await until(() => Boolean(capsule()?.querySelector(".root[data-open] .card .head")), "the capsule's card");
    await sleep(120);
    const bottom = capsule()!.querySelector(".card")!.getBoundingClientRect().bottom;
    const top = frame.getBoundingClientRect().top;
    frame.style.height = `${Math.ceil(Math.max(bottom - top + 18, frame.getBoundingClientRect().height))}px`;
    await nextFrame();
    return rectOf(root);
  };
}

// ---------------------------------------------------------------------------------------------
// A hovered row of the mock Web and Desktop sidebars, its card open: nothing of ours on the row

async function rowScene(): Promise<void> {
  const root = canvas();
  const desktop = scene.surface === "desktop";
  const selected = data.open.threadId;
  const mock = desktop ? desktopSidebar(selected) : { element: webSidebar(selected), rows: [] };
  const frame = el("div", { class: `window summary-window${desktop ? " desktop" : ""}` }, mock.element, conversation(data.open.title));
  root.append(frame);
  const adapter = desktop ? createDesktopAdapter(desktopApi(mock.rows), document) : createWebAdapter(webApi(), document);
  const controller = startController(adapter);
  startHover(adapter, controller);
  await controller.refresh();
  // The row hovered: another conversation than the one whose PR news puts a square on its row.
  const hovered = IDS.coupon;
  const row = [...mock.element.querySelectorAll<HTMLElement>(".row")].find((item) => item.textContent?.includes(data.info[hovered]!.title!))!;
  await until(() => Boolean(hoverRoot()?.querySelector(".news-marker:not([hidden])")), "the news square on another row");
  window.__target = () => {
    const box = row.getBoundingClientRect();
    return { x: Math.round(box.left + 90), y: Math.round(box.top + box.height / 2) };
  };
  window.__finish = async () => {
    await until(() => Boolean(shownCard()?.querySelector(".head .title")), "the hover card");
    await sleep(120);
    await fitAndPoint(root, frame, row);
    return rectOf(root);
  };
}

const hoverRoot = () => document.querySelector("[data-codexhost-mainline-hover]")?.shadowRoot ?? null;

// ---------------------------------------------------------------------------------------------
// Saving a passage of a reply

async function saveScene(): Promise<void> {
  const root = canvas();
  const view = conversation(data.save.title, data.save);
  // codexhost Web's own bar over selected text in a reply: "添加到对话 | 添加批注" ("Add to chat | Add comment").
  const toolbar = el(
    "div",
    { class: "selection-toolbar" },
    el("button", { type: "button" }, glyph("addToChat", "toolbar-icon"), el("span", {}, data.host.addToChat)),
    el("button", { type: "button" }, el("span", {}, data.host.annotate)),
  );
  toolbar.hidden = true;
  document.body.append(toolbar);
  const frame = el("div", { class: "window" }, sidebar(data.save.threadId), view);
  root.append(frame);
  const adapter = createWebAdapter(webApi(), document);
  const controller = startController(adapter);
  startFavorites(adapter, controller);
  await controller.refresh();
  await until(() => controller.current() === data.save.threadId, "the open conversation");

  // The passage, as the user would select it in the reply.
  const paragraph = [...view.querySelectorAll<HTMLElement>(".msg.agent p")].find((p) => p.textContent === data.save.passage)!;
  const text = paragraph.firstChild as Text;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, text.data.length);
  // Where codexhost Web puts its bar: 8 px above the selection's last line, ending where that line ends.
  const rects = [...range.getClientRects()].filter((rect) => rect.width > 0 || rect.height > 0);
  const last = rects[rects.length - 1]!;
  toolbar.hidden = false;
  const bar = toolbar.getBoundingClientRect();
  toolbar.style.left = `${Math.round(Math.max(8, last.right - bar.width))}px`;
  toolbar.style.top = `${Math.round(last.top - 8 - bar.height)}px`;
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  window.__finish = async () => {
    const button = () => document.querySelector("[data-codexhost-mainline-favorites]")?.shadowRoot?.querySelector<HTMLElement>(".fav:not([hidden])");
    await until(() => Boolean(button()), "the ★ Save button");
    // Placed again once the host's toolbar is there (120 and 360 ms after showing).
    await sleep(500);
    return rectOf(root);
  };
}

// ---------------------------------------------------------------------------------------------
// The overview page

/**
 * Ends the window at `bottom` (a viewport y), fading out what goes on below, so a long page makes
 * an image of a sensible height.
 */
function cut(frame: HTMLElement, bottom: number): void {
  const top = frame.getBoundingClientRect().top;
  frame.style.height = `${Math.ceil(bottom - top)}px`;
  frame.classList.add("cut");
}

/** The demo backend as a page check needs it: no conversations at all, an integration to install, gh not logged in. */
function checkInvoke(check: PageCheck): typeof invoke {
  return async (method, params) => {
    if (check === "prs-gh" && method === "refs.list") {
      const list = (await invoke(method, params)) as { status: { github: Record<string, unknown> } };
      return { ...list, status: { ...list.status, github: { enabled: true, error: "You are not logged into any GitHub hosts. Run gh auth login to authenticate." } } };
    }
    if (check === "empty" && method === "snapshot") {
      const snapshot = (await invoke(method, params)) as { state?: { conversations: unknown; prompts: unknown } };
      if (!snapshot.state) return snapshot;
      return { ...snapshot, state: { ...snapshot.state, conversations: {}, prompts: {} }, info: {}, alerts: [], parents: {}, workspaces: {} };
    }
    if (check === "agents" && method === "integration.status")
      return [
        { agent: "claude", file: "~/.claude/settings.json", state: "installed" },
        { agent: "codex", file: "~/.codex/AGENTS.md", state: "missing" },
      ];
    if (check === "agents" && method === "integration.preview")
      return {
        agent: "codex",
        file: "~/.codex/AGENTS.md",
        action: "add",
        snippet: "<!-- second-brain:begin -->\n## Second Brain (codexhost)\n\nAt the first message of a conversation, run `mainline show` and follow it.\n<!-- second-brain:end -->",
      };
    return invoke(method, params);
  };
}

/** Selects a control of the page and lets it draw again. */
async function press(selector: string): Promise<void> {
  const control = document.querySelector<HTMLElement>(selector);
  if (!control) throw new Error(`No ${selector}`);
  control.click();
  await sleep(40);
}

/** Lays a page check out: what it is about on screen, the rest of a long page cut off below it. */
async function pageCheck(check: PageCheck, frame: HTMLElement, root: HTMLElement): Promise<void> {
  const tabOf: Partial<Record<PageCheck, string>> = { favorites: "favorites", prs: "refs", settings: "settings", agents: "settings" };
  const tab = check.startsWith("prs-") ? "refs" : tabOf[check];
  await until(() => Boolean(document.querySelector(tab ? `[data-tab="${tab}"]` : ".mlp-conversations")), "the page");
  if (tab) {
    document.querySelector<HTMLElement>(`[data-tab="${tab}"]`)!.click();
    const item = { favorites: ".mlp-favorite", refs: ".mlp-ref", settings: ".mlp-integration" }[tab]!;
    await until(() => document.querySelectorAll(item).length > 0, `the ${tab} tab`);
  } else if (check !== "empty") await until(() => Boolean(document.querySelector(".mlp-node")), "the conversation list");
  // The PR tab: a group, an order, a search, a long item, the longer introduction.
  const group = /^prs-(open|merged|closed|unknown|all)$/u.exec(check)?.[1];
  if (group) await press(`[data-ref-group="${group}"]`);
  if (check === "prs-number-down" || check === "prs-number-up") {
    await press('[data-ref-group="all"]');
    await press('[data-ref-sort="number"]');
    if (check === "prs-number-up") await press('[data-ref-sort="number"]');
  }
  if (check === "prs-search") {
    const search = document.querySelector<HTMLInputElement>(".mlp-refs-search")!;
    search.value = scene.locale === "zh-CN" ? "优惠" : "coupon";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(40);
  }
  if (check === "prs-long" || check === "prs-long-open") {
    await press('[data-ref-group="open"]');
    if (check === "prs-long-open") await press(`.mlp-ref[data-ref="${data.longRef}"] .mlp-clip`);
  }

  if (check === "needs") {
    // "j" puts the cursor on the first row of "Needs you", as from the keyboard.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true, cancelable: true }));
  } else if (check === "expanded") {
    document.querySelector<HTMLElement>(`.mlp-node[data-thread-id="${IDS.login}"] > .mlp-row`)!.click();
    await until(() => Boolean(document.querySelector(`.mlp-node[data-thread-id="${IDS.login}"] > .mlp-detail .mlp-clue`)), "the opened conversation");
  } else if (check === "project") {
    document.querySelector<HTMLElement>('[data-grouping="project"]')!.click();
  } else if (check === "noresult") {
    const find = document.querySelector<HTMLInputElement>(".mlp-find-input")!;
    find.value = scene.locale === "zh-CN" ? "上周的发布清单" : "last week's release list";
    find.dispatchEvent(new Event("input", { bubbles: true }));
    find.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await until(() => Boolean(document.querySelector(".mlp-find-results:not([hidden]) .mlp-muted")), "the answer to the search");
  } else if (check === "agents") {
    const install = [...document.querySelectorAll<HTMLButtonElement>(".mlp-integration button")].find((button) => button.dataset.key === "integration:codex:install")!;
    install.click();
    await until(() => Boolean(document.querySelector(".mlp-preview .mlp-pre")), "the change to install");
  }
  // Only the "Needs you" check shows a focus (its cursor); otherwise nothing is drawn as focused.
  if (check !== "needs") (document.activeElement as HTMLElement | null)?.blur();
  window.__finish = async () => {
    await sleep(300);
    const end: Partial<Record<PageCheck, string>> = { expanded: `.mlp-node[data-thread-id="${IDS.login}"] > .mlp-detail`, settings: ".mlp-settings", agents: ".mlp-preview" };
    const selector = end[check];
    let bottom = selector ? document.querySelector(selector)?.getBoundingClientRect().bottom : undefined;
    // The top of the PR tab: its toolbar and the first items.
    if (check === "prs-top") bottom = [...document.querySelectorAll(".mlp-ref")][1]?.getBoundingClientRect().bottom;
    if (check === "prs-long" || check === "prs-long-open") bottom = document.querySelector(`.mlp-ref[data-ref="${data.longRef}"]`)?.getBoundingClientRect().bottom;
    if (bottom !== undefined) cut(frame, bottom + 40);
    await nextFrame();
    return rectOf(root);
  };
}

async function overviewScene(): Promise<void> {
  const root = canvas();
  const page = el("div", { class: "page-root" });
  // The host shows the page under a tab of its own.
  const tabs = el("div", { class: "host-tabs" }, el("div", { class: "host-tab" }, scene.icon ? el("img", { class: "host-tab-icon", src: scene.icon, alt: "" }) : null, el("span", {}, data.host.page)));
  const frame = el("div", { class: "window page-window" }, tabs, page);
  root.append(frame);
  const api: PageApi = {
    id: "second-brain",
    apiVersion: 1,
    hostTarget: "web",
    locale: scene.locale,
    onLocaleChange: () => () => undefined,
    colorScheme: scene.scheme,
    onColorSchemeChange: () => () => undefined,
    signal: new AbortController().signal,
    storage,
    backend: { invoke: scene.check ? checkInvoke(scene.check) : invoke },
  };
  await mount(page, api);
  if (scene.check) return pageCheck(scene.check, frame, root);
  const tab = scene.tab ?? "conversations";
  if (tab === "conversations") {
    // The last conversation in the list, opened: the groups by time above it stay in sight.
    const line = () => document.querySelector<HTMLElement>(`.mlp-node[data-thread-id="${IDS.docs}"] > .mlp-row`);
    await until(() => Boolean(line()), "the conversation list");
    line()!.click();
    await until(() => Boolean(document.querySelector(`.mlp-node[data-thread-id="${IDS.docs}"] > .mlp-detail`)), "the opened conversation");
  } else {
    await until(() => Boolean(document.querySelector(`[data-tab="${tab}"]`)), "the tabs");
    document.querySelector<HTMLElement>(`[data-tab="${tab}"]`)!.click();
    const item = tab === "favorites" ? ".mlp-favorite" : ".mlp-ref";
    await until(() => document.querySelectorAll(item).length > 0, `the ${tab} tab`);
  }
  // No control has the focus: nothing is drawn as focused.
  (document.activeElement as HTMLElement | null)?.blur();
  window.__finish = async () => {
    await sleep(300);
    // Down to what the image is about, the rest fading out.
    const bottomOf = (selector: string, index: number) => [...document.querySelectorAll(selector)][index]?.getBoundingClientRect().bottom;
    const end =
      tab === "conversations"
        ? bottomOf(`.mlp-node[data-thread-id="${IDS.docs}"] .mlp-ms[data-state="planned"]`, 0)
        : tab === "favorites"
          ? bottomOf(".mlp-favorite", 1)
          : bottomOf(".mlp-ref", 2);
    if (end !== undefined) cut(frame, end + (tab === "conversations" ? 30 : tab === "favorites" ? 64 : 54));
    await nextFrame();
    return rectOf(root);
  };
}

// ---------------------------------------------------------------------------------------------
// The summary of news whose conversation has no row in sight

/** A conversation row of the mock sidebars: an icon and the title, `attrs` saying whose it is. */
function mockRow(threadId: string, attrs: Record<string, string>, selected: boolean): HTMLElement {
  return el(
    "div",
    { class: "row", ...attrs, ...(selected ? { "aria-current": "page", "aria-selected": "true" } : {}) },
    glyph("chat", "row-icon"),
    el("span", { class: "row-title" }, data.info[threadId]?.title ?? threadId),
    rowTools(),
  );
}

/** A small icon button of the mock host. */
function tool(name: "search" | "sidebar" | "filter" | "plus" | "folder" | "pin" | "archive", label: string): HTMLElement {
  return el("button", { class: "tool", type: "button", "aria-label": label, title: label }, glyph(name, "tool-icon"));
}

/**
 * codexhost Web's sidebar, as far as the summary is concerned: its name and two small buttons on
 * top, "New chat", the Recent list (where the conversation with PR #42 is), and the workspaces,
 * collapsed (their conversations, the one with PR #45 among them, are not listed).
 */
function webSidebar(selected: string): HTMLElement {
  const h = data.host;
  const recent = [IDS.login, IDS.coupon, IDS.ipad].map((id) => mockRow(id, { role: "treeitem", "data-row-key": `recent:${id}` }, id === selected));
  const workspace = (name: string) =>
    el("div", { class: "ws-head folded", role: "treeitem", "aria-expanded": "false", "data-row-key": `workspace:${name}` }, glyph("chevronRight", "ws-chevron"), glyph("folder", "ws-icon"), el("span", {}, name));
  return el(
    "aside",
    { class: "sidebar mock-side", "data-cx-region": "sidebar" },
    el("div", { class: "side-head" }, el("span", { class: "brand" }, "codexhost"), el("span", { class: "tools" }, tool("search", h.search), tool("sidebar", h.hideSidebar))),
    el("div", { class: "new-chat" }, glyph("plus", "new-icon"), el("span", {}, h.newChat)),
    el("div", { class: "side-section" }, h.recent),
    ...recent,
    el("div", { class: "side-section" }, h.workspaces),
    workspace("shop-web"),
    workspace("docs-site"),
  );
}

/**
 * Codex Desktop's sidebar: the window's close, minimize and zoom buttons and a button to hide the
 * sidebar on top, "New chat" and "Search", then the list of conversations by project, which
 * scrolls. The project holding the conversation with PR #45 is collapsed: its row is there but
 * hidden (display: none), as Desktop leaves it.
 */
function desktopSidebar(selected: string): { element: HTMLElement; rows: Array<{ element: HTMLElement; threadId: string }> } {
  const h = data.host;
  const rows: Array<{ element: HTMLElement; threadId: string }> = [];
  const row = (id: string) => {
    const element = mockRow(id, { "data-app-action-sidebar-thread-row": "", ...(id === selected ? { "data-app-action-sidebar-thread-active": "true" } : {}) }, id === selected);
    rows.push({ element, threadId: id });
    return element;
  };
  const project = (name: string, ids: readonly string[], open: boolean) =>
    el(
      "div",
      { class: "d-project" },
      el("div", { class: "ws-head", role: "button", "aria-expanded": String(open) }, glyph(open ? "chevronDown" : "chevronRight", "ws-chevron"), glyph("folder", "ws-icon"), el("span", {}, name)),
      el("div", { class: "d-rows", ...(open ? {} : { style: "display: none" }) }, ...ids.map(row)),
    );
  const lights = el("span", { class: "lights", "aria-hidden": "true" }, ...["#ff5f57", "#febc2e", "#28c840"].map((color) => el("button", { class: "light", type: "button", tabindex: "-1", style: `background: ${color}` })));
  const element = el(
    "aside",
    { class: "sidebar mock-side desktop-side" },
    el("div", { class: "titlebar" }, lights, tool("sidebar", h.hideSidebar)),
    el("div", { class: "nav-item", role: "button" }, glyph("plus", "new-icon"), el("span", {}, h.newChat)),
    el("div", { class: "nav-item", role: "button" }, glyph("search", "new-icon"), el("span", {}, h.search)),
    el(
      "div",
      { class: "d-scroll", "data-app-action-sidebar-scroll": "" },
      el("div", { class: "side-section with-tools" }, el("span", {}, h.threads), el("span", { class: "tools" }, tool("filter", h.filter), tool("folder", h.newProject))),
      project("shop-web", [IDS.login, IDS.ipad, IDS.coupon, IDS.search, IDS.perf, IDS.lazyload, IDS.export], true),
      project("shop-api", [IDS.payment], false),
      project("docs-site", [IDS.docs, IDS.apiref], true),
    ),
  );
  return { element, rows };
}

function desktopApi(rows: ReadonlyArray<{ element: HTMLElement; threadId: string }>): DesktopApi {
  const reported: DesktopSidebarRow[] = rows.map(({ element, threadId }) => ({ element, hostId: "local", isLocal: true, threadId, draftId: null, isConnected: () => element.isConnected }));
  return {
    id: "second-brain",
    apiVersion: 1,
    signal: new AbortController().signal,
    sidebar: {
      observeRows: (callback) => {
        callback(reported);
        return () => undefined;
      },
    },
    threads: { watchTree: () => () => undefined },
    navigate: { openThread: async () => undefined },
    dom: { mount: (node, parent) => void parent.append(node), mark: () => undefined, unmark: () => undefined },
    storage,
    backend: { invoke },
    track: () => undefined,
  };
}

async function summaryScene(): Promise<void> {
  const root = canvas();
  const desktop = scene.surface === "desktop";
  const selected = data.open.threadId;
  const mock = desktop ? desktopSidebar(selected) : { element: webSidebar(selected), rows: [] };
  const frame = el("div", { class: `window summary-window${desktop ? " desktop" : ""}` }, mock.element, conversation(data.open.title));
  root.append(frame);
  const adapter = desktop ? createDesktopAdapter(desktopApi(mock.rows), document) : createWebAdapter(webApi(), document);
  const controller = startController(adapter);
  startHover(adapter, controller);
  await controller.refresh();
  const summary = () => hoverRoot()?.querySelector<HTMLButtonElement>(".summary:not([hidden])") ?? null;
  await until(() => Boolean(summary()) && Boolean(hoverRoot()?.querySelector(".news-marker:not([hidden])")), "the summary and the news square");
  window.__finish = async () => {
    if (scene.list) {
      summary()!.click();
      await until(() => Boolean(hoverRoot()?.querySelector(".news-list:not([hidden]) .news-item")), "the list of news");
      // As after a click: nothing drawn as focused.
      (hoverRoot()?.activeElement as HTMLElement | null)?.blur();
    }
    await nextFrame();
    return rectOf(root);
  };
}

/** Images already drawn, side by side with their captions. */
async function sheetScene(): Promise<void> {
  const sheet = scene.sheet!;
  // A plain sheet is a README image: no title, no frames, the page's soft backdrop.
  const root = el("div", { class: sheet.plain ? "sheet plain" : "sheet" }, ...(sheet.plain ? [] : [el("h1", {}, sheet.title)]));
  root.style.gridTemplateColumns = `repeat(${sheet.columns}, max-content)`;
  root.style.width = "max-content";
  for (const image of sheet.images) {
    const picture = el("img", { src: image.src, alt: "" });
    root.append(el("figure", {}, el("figcaption", {}, image.caption), picture));
  }
  if (!sheet.plain) root.firstElementChild!.setAttribute("style", `grid-column: 1 / span ${sheet.columns}`);
  document.body.append(root);
  await Promise.all([...root.querySelectorAll("img")].map((image) => image.decode().catch(() => undefined)));
  // At the images' own size: they are drawn at twice the CSS pixels.
  for (const image of root.querySelectorAll("img")) image.style.width = `${image.naturalWidth / 2}px`;
  window.__finish = async () => {
    await nextFrame();
    return rectOf(root);
  };
}

async function start(): Promise<void> {
  // Every scene opens in the same browser profile: what one kept on "this device" (the PR tab's group
  // and order) must not reach the next.
  try {
    localStorage.clear();
  } catch {
    // No storage for this page.
  }
  document.documentElement.lang = scene.locale;
  document.documentElement.dataset.scheme = scene.scheme;
  if (scene.scene === "sheet") await sheetScene();
  else if (scene.scene === "hover") await hoverScene();
  else if (scene.scene === "card") await cardScene();
  else if (scene.scene === "row") await rowScene();
  else if (scene.scene === "capsule") await capsuleScene();
  else if (scene.scene === "save") await saveScene();
  else if (scene.scene === "summary") await summaryScene();
  else await overviewScene();
  await document.fonts.ready;
  window.__state = "ready";
}

start().catch((error: unknown) => {
  window.__error = error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error);
  window.__state = "failed";
});
