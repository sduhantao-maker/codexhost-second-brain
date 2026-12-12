// @vitest-environment jsdom
/**
 * Rows of codexhost Web's sidebar that the Sidebar Thread Tree extension shows somewhere else than
 * Web does. To keep a context handoff's conversations together (and a group chat's members under
 * it), it hides Web's own row and shows a copy of it in its group; the copy keeps Web's row key
 * under `data-cxh-row-key`, so that Web's own code skips it (its src/web/mirror.ts). A conversation
 * Web lists nowhere gets a row it draws, keyed `handoff:<Thread id>`. Resting the pointer on any of
 * them shows that conversation's card, as on Web's own rows, and its news square goes on the row in
 * sight.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webSessionId } from "../src/core/hosts.js";
import type { RefView } from "../src/core/refs.js";
import type { WebApi } from "../src/host/types.js";
import type { ControllerHandle, LiveData } from "../src/ui/controller.js";
import { HOST_ATTRIBUTE, SHOW_DELAY_MS, startHover } from "../src/ui/hover/index.js";
import { createWebAdapter } from "../src/web/adapter.js";
import { NOW, ref42, sampleSnapshot, sampleView } from "./fixtures/v2.js";

/** "结算页重构": handed its context off, and still the latest active, so it is on top of Recent. */
const OLDER = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
/** "接续 · 结算页重构": continues OLDER. */
const NEWEST = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";
/** A conversation with no handoff, whose row is Web's own. */
const PLAIN = "cccccccc-3333-4333-8333-cccccccccccc";
const HOST = "remote-peer:0d1e2f3a-aaaa-4bbb-8ccc-000000000001";
/** The Sidebar Thread Tree extension's marks on Web's elements, which its stylesheet hides. */
const HIDDEN = "data-cx-ext-sidebar-thread-tree-hidden";
const ANCHOR = "data-cx-ext-sidebar-thread-tree-anchor";

function box(element: Element, left: number, top: number, width: number, height: number) {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }),
  });
}

/**
 * A branch of Web's list with a conversation row in it, as Web builds it: the branch, the wrapper
 * of Web's own preview, the row with its icon and title. `top` null: hidden, of no size.
 */
function branch(key: string, title: string, top: number | null, attribute = "data-row-key"): { branch: HTMLElement; row: HTMLElement; title: HTMLElement } {
  const outer = document.createElement("div");
  outer.setAttribute("data-thread-branch", "true");
  const preview = document.createElement("span");
  const row = document.createElement("div");
  row.setAttribute(attribute, key);
  row.setAttribute("role", "treeitem");
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const text = document.createElement("span");
  text.className = "title";
  text.textContent = title;
  row.append(icon, text);
  preview.append(row);
  outer.append(preview);
  if (top === null) for (const part of [outer, row, icon, text]) box(part, 0, 0, 0, 0);
  else {
    box(outer, 0, top, 260, 32);
    box(row, 0, top, 260, 32);
    box(icon, 36, top + 8, 16, 16);
    box(text, 58, top + 7, 150, 18);
  }
  return { branch: outer, row, title: text };
}

/** The Sidebar Thread Tree extension's copy of a row of Web's, shown in its group. */
const copy = (key: string, title: string, top: number) => branch(key, title, top, "data-cxh-row-key");

/** The extension's group in a branch of Web's: its own element, holding the copies in order. */
function group(host: HTMLElement, ...units: HTMLElement[]): HTMLElement {
  const mount = document.createElement("div");
  mount.setAttribute("data-cx-web-ext-mount", "sidebar-thread-tree");
  mount.className = "cxh-handoff";
  mount.setAttribute("role", "group");
  for (const unit of units) {
    const wrapper = document.createElement("div");
    wrapper.className = "cxh-handoff-unit";
    wrapper.append(unit);
    mount.append(wrapper);
  }
  host.append(mount);
  return mount;
}

function sidebar(...children: HTMLElement[]): HTMLElement {
  const region = document.createElement("aside");
  region.setAttribute("data-cx-region", "sidebar");
  box(region, 0, 0, 260, 800);
  const list = document.createElement("div");
  list.setAttribute("role", "group");
  list.append(...children);
  region.append(list);
  document.body.append(region);
  return region;
}

const news = (threadId: string, number: number): RefView => ({
  ...ref42,
  key: `acme/widgets#${number}`,
  number,
  origin: { threadId, title: "结算页重构", turn: 2 },
});

function start() {
  const invoke = vi.fn(async (method: string, params?: unknown) => {
    if (method === "conversation") return sampleView((params as { threadId: string }).threadId);
    return { ok: true };
  });
  const api: WebApi = {
    id: "second-brain",
    signal: new AbortController().signal,
    apiVersion: 1,
    dom: { mount: () => undefined },
    track: () => undefined,
    assets: { url: (file) => file },
    storage: { get: async () => ({}), set: async (values) => values, onChange: () => () => undefined },
    backend: { invoke },
  };
  const adapter = createWebAdapter(api, document);
  const listeners = new Set<(version: string, data: LiveData) => void>();
  const handle: ControllerHandle = {
    dispose: () => undefined,
    refresh: async () => undefined,
    current: () => null,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  stops.push(startHover(adapter, handle), () => adapter.dispose?.());
  const snapshot = sampleSnapshot();
  const publish = (version: string, alerts: RefView[] = []) => {
    for (const listener of [...listeners]) listener(version, { state: snapshot.state!, info: snapshot.info!, settings: snapshot.settings!, version, alerts, parents: {} });
  };
  publish("v1");
  /** The conversations whose card the backend was asked for, with the host named for each. */
  const asked = () =>
    invoke.mock.calls.filter(([method]) => method === "conversation").map(([, params]) => params as { threadId: string; hostId?: string });
  return { adapter, invoke, publish, asked };
}

const overlay = () => document.querySelector(`[${HOST_ATTRIBUTE}]`)?.shadowRoot ?? null;
const cardShown = () => {
  const card = overlay()?.querySelector<HTMLElement>(".card");
  return Boolean(card && !card.hidden);
};
const bell = (threadId: string) => overlay()?.querySelector<HTMLElement>(`.news-marker[data-thread="${threadId}"]:not([hidden])`) ?? null;
const summary = () => overlay()?.querySelector<HTMLButtonElement>(".summary:not([hidden])") ?? null;

/** Rests the pointer on `element` long enough for the card, then moves it out of the sidebar. */
async function rest(element: Element): Promise<boolean> {
  element.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, composed: true, pointerType: "mouse" }));
  await vi.advanceTimersByTimeAsync(SHOW_DELAY_MS + 50);
  const shown = cardShown();
  element.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, composed: true, pointerType: "mouse", relatedTarget: document.body }));
  await vi.advanceTimersByTimeAsync(500);
  return shown;
}

let stops: Array<() => void> = [];
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  document.body.replaceChildren();
  document.documentElement.lang = "zh-CN";
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  stops = [];
  vi.useRealTimers();
});

describe("rows the Sidebar Thread Tree extension shows in codexhost Web", () => {
  it("shows the card on both rows of a handoff, which are copies of Web's rows, as on a row of Web's own", async () => {
    // Recent as the extension leaves it when the older conversation is on top: that branch shows
    // the whole group instead of its own row (ANCHOR), and the newest one's own row is hidden.
    const older = branch(`recent:${OLDER}`, "结算页重构", null);
    older.branch.setAttribute(ANCHOR, "");
    const newestCopy = copy(`recent:${NEWEST}`, "接续 · 结算页重构", 100);
    const olderCopy = copy(`recent:${OLDER}`, "结算页重构", 164);
    group(older.branch, newestCopy.branch, olderCopy.branch);
    const plain = branch(`recent:${PLAIN}`, "整理部署脚本", 200);
    const newest = branch(`recent:${NEWEST}`, "接续 · 结算页重构", null);
    newest.branch.setAttribute(HIDDEN, "");
    sidebar(older.branch, plain.branch, newest.branch);
    const { asked, invoke } = start();

    expect(await rest(plain.title)).toBe(true);
    expect(asked()).toEqual([{ threadId: PLAIN }]);
    invoke.mockClear();
    expect(await rest(newestCopy.title)).toBe(true);
    expect(asked()).toEqual([{ threadId: NEWEST }]);
    invoke.mockClear();
    expect(await rest(olderCopy.title)).toBe(true);
    expect(asked()).toEqual([{ threadId: OLDER }]);
  });

  it("reads copies in a workspace's list and of a conversation on another computer, and rows drawn for a conversation Web lists nowhere", async () => {
    const workspace = document.createElement("div");
    workspace.setAttribute("data-sidebar-group", "ws:shop-web");
    const linked = copy(`linked:ws:shop-web:${NEWEST}`, "接续 · 结算页", 100);
    const remote = copy(`recent:${webSessionId(OLDER, HOST)}`, "部署脚本", 140);
    // The row the extension draws for a conversation Web shows nowhere, beyond "Show more" say.
    const drawn = copy(`handoff:${PLAIN}`, "梳理支付接口", 180);
    drawn.branch.setAttribute("data-thread-branch", PLAIN);
    workspace.append(linked.branch, remote.branch, drawn.branch);
    // Copies of rows that are no conversation: the extension's group chat row, a draft.
    const room = copy("group:room-7", "设计评审群", 220);
    const draft = copy("recent:draft-19", "新对话", 260);
    sidebar(workspace, room.branch, draft.branch);
    const { adapter, asked, invoke } = start();

    expect(await rest(linked.title)).toBe(true);
    expect(asked()).toEqual([{ threadId: NEWEST }]);
    invoke.mockClear();
    expect(await rest(remote.title)).toBe(true);
    expect(asked()).toEqual([{ threadId: OLDER, hostId: HOST }]);
    expect(adapter.hostOf?.(OLDER)).toBe(HOST);
    invoke.mockClear();
    expect(await rest(drawn.title)).toBe(true);
    expect(asked()).toEqual([{ threadId: PLAIN }]);
    invoke.mockClear();
    expect(await rest(room.title)).toBe(false);
    expect(await rest(draft.title)).toBe(false);
    expect(asked()).toEqual([]);
  });

  it("counts a click on a copy once, and never a click on its buttons, which the extension passes on to Web's hidden row", async () => {
    const older = branch(`recent:${OLDER}`, "结算页重构", null);
    older.branch.setAttribute(ANCHOR, "");
    const olderCopy = copy(`recent:${OLDER}`, "结算页重构", 164);
    const mount = group(older.branch, olderCopy.branch);
    sidebar(older.branch);
    const archive = (row: HTMLElement, top: number | null) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", "归档会话");
      if (top === null) box(button, 0, 0, 0, 0);
      else box(button, 230, top + 6, 20, 20);
      row.append(button);
      return button;
    };
    const ownArchive = archive(older.row, null);
    const copyArchive = archive(olderCopy.row, 164);
    // As the extension does (its forwardPress): a click in the copy clicks the same element of Web's row.
    mount.addEventListener("click", (event) => (event.target === copyArchive ? ownArchive : older.row).click());
    const archived = vi.fn();
    ownArchive.addEventListener("click", archived);
    const { invoke, publish } = start();
    publish("v2", [news(OLDER, 42)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(bell(OLDER)).not.toBeNull();
    const press = (element: Element) => {
      element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, pointerType: "mouse" }));
      (element as HTMLElement).click();
    };
    const seen = () => invoke.mock.calls.filter(([method]) => method === "refs.seenForThread");

    press(copyArchive);
    await vi.advanceTimersByTimeAsync(10);
    expect(archived).toHaveBeenCalledOnce();
    expect(seen()).toEqual([]);
    press(olderCopy.title);
    await vi.advanceTimersByTimeAsync(10);
    expect(seen()).toEqual([["refs.seenForThread", { threadId: OLDER }]]);
  });

  it("puts a conversation's news square on the copy in sight, not in the summary at the top", async () => {
    const older = branch(`recent:${OLDER}`, "结算页重构", null);
    older.branch.setAttribute(ANCHOR, "");
    const newestCopy = copy(`recent:${NEWEST}`, "接续 · 结算页重构", 100);
    const olderCopy = copy(`recent:${OLDER}`, "结算页重构", 164);
    group(older.branch, newestCopy.branch, olderCopy.branch);
    sidebar(older.branch);
    const { adapter, publish } = start();
    // Web's own row first, then the copy: the square goes where one is in sight.
    expect(adapter.rowsFor?.(OLDER)).toEqual([older.row, olderCopy.row]);
    publish("v2", [news(OLDER, 42)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(bell(OLDER)).not.toBeNull();
    expect(bell(OLDER)!.style.top).toBe(`${164 + 16}px`);
    expect(summary()).toBeNull();
  });
});
