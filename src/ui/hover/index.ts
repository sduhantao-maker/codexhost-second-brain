/**
 * Sidebar hover card: resting the pointer on a conversation row for 0.4 s shows that
 * conversation's glance card beside the sidebar: what it is, where it is now and what comes next,
 * with its milestones, child conversations and PRs or issues one click away (card.ts). See
 * docs/superpowers/specs/2026-11-30-terminal-style-design.md, "The hover card".
 *
 * Data comes from the backend's `conversation` method, per conversation, cached until the
 * controller reports a new snapshot version. From the card the user can open a child conversation
 * (with files uploaded along), ask for a summary, handle spin-offs and mark GitHub news seen
 * (session.ts); nothing here touches the host's nodes: the card and the news squares are overlays
 * in a shadow root under body. The only thing drawn on a host row is the 6 px square in the empty
 * strip left of the row's icon: nothing of the extension's ever sits over a row's title or buttons.
 *
 * A square goes away only when the user acts on it, judged in the window where that happens: a
 * click (or Enter) on one of the conversation's rows while its square or its card's news shows,
 * "Got it" in the card, "Open conversation" or "Got it" in the summary's list, or Go in the
 * overview's PR tab. Opening or switching conversations any other way leaves it. News whose
 * conversation has no row in sight here (in a collapsed group, scrolled away, not listed) is counted
 * in one chip at the top of the sidebar, "■ N", which opens a list of it.
 *
 * While the card shows (or is about to, for the row under the pointer), the host's own preview of
 * the row is hidden: an attribute on the document root switches on a style rule for codexhost Web's
 * and Codex Desktop's previews (PREVIEW_CSS). For other nearby popups the card makes room.
 * Geometry alone cannot distinguish a preview from an interactive menu.
 *
 * Once placed beside its row, the card stays where it is while its data arrives and while a section
 * opens: it grows down as far as the window lets it and scrolls inside beyond that.
 *
 * A conversation on another computer (codexhost Web shows those of the remote hosts paired with
 * it) is named with its host in every call; its card says which computer and whether it is
 * connected, and a child conversation opened from it opens there, without files: that computer
 * cannot read the files kept on this one.
 */
import type { ConversationView } from "../../core/conversation-view.js";
import type { RefView } from "../../core/refs.js";
import type { ConversationParams, MutateV2Params } from "../../core/rpc.js";
import { hostParams, type ControllerHandle, type LiveData, type SurfaceAdapter } from "../controller.js";
import { adoptStyles, builder, documentStyles, type Builder } from "../dom.js";
import { detectScheme } from "../theme.js";
import { applyLook } from "../tokens.js";
import type { CardContent, Failure } from "./card.js";
import { boxOf, CARD_WIDTH, cardSpot, hostContent, hostPopup, keepInside, newsBadgeSpot, onRowControl, SUMMARY_BAND, SUMMARY_SIZE, summarySpot, type Box } from "./layout.js";
import { CardSession, describeError, Said } from "./session.js";
import { hoverLocale, hoverStrings, type HoverStrings } from "./strings.js";
import { HOVER_CSS } from "./styles.js";

export { CONFIRM_MS } from "./session.js";

/** How long the pointer rests on a row before the card shows. */
export const SHOW_DELAY_MS = 400;
/** How long the card stays after the pointer left both the row and the card. */
export const HIDE_DELAY_MS = 150;
/** Rows passed over quicker than this are not fetched. */
export const PREFETCH_DELAY_MS = 100;
/** How often the sidebar is looked up again, since the host may draw it late or anew. */
export const REBIND_MS = 1500;
export const HOST_ATTRIBUTE = "data-codexhost-mainline-hover";
const CACHE_LIMIT = 100;
/** A click counts for the row pressed this long before it at most. */
const PRESS_MS = 5000;
/** Clicking a row and the Enter that led to it count once. */
const ACTIVATED_MS = 1500;
/** Opening a conversation from the summary's list waits this long at most for its news to be marked seen. */
const SEEN_WAIT_MS = 1000;
/** The list the summary opens. */
const LIST_ID = "sb-news-list";
const LIST_WIDTH = 300;
const LIST_GAP = 6;
/** Space kept between the card and the window's bottom edge. */
const EDGE = 8;
/** However little room is left below it, the card keeps this much height and scrolls inside. */
const MIN_CARD_HEIGHT = 160;
/**
 * Where macOS draws a window's close, minimize and zoom buttons over Codex Desktop's page, in CSS
 * pixels: no element of the page shows them, so the summary is kept off this corner.
 */
const WINDOW_BUTTONS: Box = { left: 0, top: 0, right: 84, bottom: 44, width: 84, height: 44 };
/** The extension's own overlays: the capsule, this one and the ★ button. */
const OVERLAYS = "[data-codexhost-mainline], [data-codexhost-mainline-hover], [data-codexhost-mainline-favorites]";
/**
 * On the document root while the card shows, or is about to show, for the conversation row under the
 * pointer: the host's own preview of that row stays hidden meanwhile (PREVIEW_CSS).
 */
export const SUPPRESS_ATTRIBUTE = "data-codexhost-mainline-card";
/**
 * The host's own previews of a sidebar row: codexhost Web's, a fixed child of body whose inline style
 * sets `--dsh-hover-preview-fade` (its class names are hashes that change); Codex Desktop's (as seen
 * in 26.1120), a `popover` element whose id ends in `-hover-card`, drawn by a fixed child of it.
 */
export const PREVIEW_CSS = `:root[${SUPPRESS_ATTRIBUTE}] body > [style*="--dsh-hover-preview-fade"],
:root[${SUPPRESS_ATTRIBUTE}] [popover][id$="-hover-card"] {
  display: none !important;
}`;

/** A value for an attribute selector in double quotes. */
const quoted = (value: string) => value.replace(/["\\]/gu, "\\$&");

interface Row {
  element: HTMLElement;
  threadId: string;
  /** Its remote host, for a conversation on another computer. */
  hostId?: string;
  /** Where the row was when last measured; the host may swap the element for a new one meanwhile. */
  box: Box;
  /** Its conversation's square was in sight as the pointer came onto the row (it hides while the row is hovered). */
  bell: boolean;
}

/** A row pressed: whose, where, when, and whether its conversation's news showed then. */
interface Press {
  threadId: string;
  box: Box;
  at: number;
  showing: boolean;
}

export function startHover(adapter: SurfaceAdapter, controller: ControllerHandle): () => void {
  if (!adapter.doc.defaultView || !adapter.sidebar || !adapter.rowAt) return () => undefined;
  const hover = new SidebarHover(adapter, controller);
  return () => hover.stop();
}

function isConversationView(value: unknown): value is ConversationView {
  if (typeof value !== "object" || value === null) return false;
  const view = value as Partial<Record<keyof ConversationView, unknown>>;
  return (
    typeof view.threadId === "string" &&
    typeof view.title === "string" &&
    Array.isArray(view.tags) &&
    Array.isArray(view.milestones) &&
    Array.isArray(view.children) &&
    Array.isArray(view.refs) &&
    typeof view.progress === "object" &&
    view.progress !== null
  );
}

class SidebarHover {
  readonly #adapter: SurfaceAdapter;
  readonly #doc: Document;
  readonly #win: Window & typeof globalThis;
  readonly #h: Builder;
  readonly #host: HTMLElement;
  readonly #root: HTMLElement;
  readonly #card: HTMLElement;
  /** What the card shows and what the user does on it. */
  readonly #session: CardSession;
  readonly #cleanup: Array<() => void> = [];
  #sidebar: Element | null = null;
  #unbindSidebar: (() => void) | undefined;
  /** The row under the pointer. */
  #row: Row | null = null;
  /** The row whose card is showing; null while the card is hidden. */
  #shown: Row | null = null;
  #overCard = false;
  #showTimer: ReturnType<typeof setTimeout> | undefined;
  #hideTimer: ReturnType<typeof setTimeout> | undefined;
  #prefetchTimer: ReturnType<typeof setTimeout> | undefined;
  #framePending = false;
  #version: string | undefined;
  /** Bumped with every new snapshot version; answers to older requests are dropped. */
  #generation = 0;
  #cache = new Map<string, ConversationView>();
  /** Views of the previous version, shown until fresh ones arrive. */
  #stale = new Map<string, ConversationView>();
  readonly #errors = new Map<string, Failure>();
  readonly #pending = new Map<string, object>();
  /**
   * What the card was placed for: its conversation, the row's top, the host preview beside it and
   * the window's height. While these stay the same, the card stays where it is.
   */
  #placed: string | null = null;
  /** The host's own preview of the row that the card sits beside, if any (only where hiding it did not work). */
  #beside: { element: Element; stop: () => void } | null = null;
  #overBeside = false;
  /** A conversation id over its row, null over the card or outside the sidebar, undefined over an unhandled sidebar row. */
  #pointerThread: string | null | undefined = null;
  /** Whether the host's previews are hidden now (SUPPRESS_ATTRIBUTE on the document root). */
  #suppressing = false;
  /** Takes PREVIEW_CSS off the page again. */
  #removeStyles: (() => void) | undefined;
  readonly #controller: ControllerHandle;
  /** Conversations with unseen GitHub news about PRs and issues they started, and how many. */
  #news = new Map<string, number>();
  /** That news, from the latest snapshot. */
  #alerts: RefView[] = [];
  /** Conversations being summarized right now, whoever asked, from the latest snapshot. */
  #summarizingNow = new Set<string>();
  /** The square on each such conversation's row in the sidebar. */
  readonly #markers = new Map<string, HTMLElement>();
  /** The row pressed last, until its click. */
  #press: Press | null = null;
  /** The conversation whose news was last marked seen from its row, and when. */
  #activated: { threadId: string; at: number } | null = null;
  /** "■ N" at the top of the sidebar: news whose conversation has no row in sight here. */
  readonly #summary: HTMLButtonElement;
  /** The list the summary opens. */
  readonly #list: HTMLElement;
  /** The news the summary counts, newest first. */
  #unplaced: RefView[] = [];
  /** What the summary's place was worked out for (sidebar, window and text), and whether it sits over a list that scrolls. */
  #summaryFor = "";
  #summaryOverList = false;
  /** What the list shows now, to skip rebuilding it when nothing changed. */
  #listShows = "";
  #stopped = false;

  constructor(adapter: SurfaceAdapter, controller: ControllerHandle) {
    this.#adapter = adapter;
    this.#controller = controller;
    const doc = (this.#doc = adapter.doc);
    this.#win = doc.defaultView!;
    const h = (this.#h = builder(doc));
    this.#host = doc.createElement("div");
    this.#host.setAttribute(HOST_ATTRIBUTE, adapter.surface);
    const style = this.#host.style;
    style.position = "fixed";
    style.left = "0";
    style.top = "0";
    style.width = "0";
    style.height = "0";
    // Above the sidebar and the capsule (2147483000).
    style.zIndex = "2147483001";
    style.pointerEvents = "none";
    style.setProperty("-webkit-app-region", "no-drag");
    style.setProperty("app-region", "no-drag");
    const shadow = this.#host.attachShadow({ mode: "open" });
    adoptStyles(shadow, HOVER_CSS);
    this.#card = h("div", { class: "card", attrs: { role: "dialog", hidden: "" } });
    this.#session = new CardSession(
      {
        doc,
        invoke: (method, params) => this.#adapter.invoke(method, params),
        refresh: () => this.#controller.refresh(),
        mutate: async (params: MutateV2Params) => {
          await this.#adapter.invoke("mutate", { ...params, ...this.#onHost(params.threadId) });
          await this.#controller.refresh();
        },
        onHost: (threadId) => this.#onHost(threadId),
        open: (threadId, hostId) => {
          try {
            if (hostId) this.#adapter.openThread(threadId, hostId);
            else this.#adapter.openThread(threadId);
          } catch (error) {
            console.warn("[mainline] could not open the conversation", error);
          } finally {
            this.#hide();
          }
        },
        // Let the link open first; the card has done its job.
        followed: () => {
          this.#cancelHide();
          this.#hideTimer = setTimeout(() => this.#hide(), 0);
        },
        redraw: (force) => this.#renderCard(false, force),
        keep: () => this.#cancelHide(),
        settled: () => {
          if (this.#shown && !this.#row && !this.#overCard && !this.#overBeside) this.#scheduleHide();
        },
      },
      this.#card,
    );
    this.#summary = h("button", {
      class: "summary",
      attrs: { type: "button", hidden: "", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": LIST_ID },
      on: { click: () => this.#toggleList() },
    });
    this.#list = h("div", { class: "news-list", attrs: { id: LIST_ID, role: "dialog", hidden: "" } });
    this.#root = h("div", { class: "root" }, this.#card, this.#summary, this.#list, this.#session.picker, this.#session.live);
    applyLook(this.#root, undefined);
    shadow.append(this.#root);

    this.#listen(this.#card, "pointerenter", () => {
      this.#overCard = true;
      this.#cancelHide();
      this.#suppress();
    });
    this.#listen(this.#card, "pointerleave", () => {
      this.#overCard = false;
      this.#suppress();
      if (!this.#row) this.#scheduleHide();
    });
    // Leaving the field: catch up on what changed meanwhile, and go if the pointer has gone too.
    this.#listen(this.#card, "focusout", () => {
      setTimeout(() => {
        if (this.#stopped || this.#session.typing()) return;
        this.#session.flush();
        if (this.#shown && !this.#row && !this.#overCard && !this.#overBeside) this.#scheduleHide();
      }, 0);
    });
    this.#listen(doc, "keydown", (event) => {
      if ((event as KeyboardEvent).key !== "Escape") return;
      if (this.#shown || this.#showTimer) this.#hide();
      if (!this.#list.hidden) this.#closeList(this.#focusIn(this.#list) || this.#focusIn(this.#summary));
    }, true);
    // A press anywhere but on the summary or its list closes the list.
    this.#listen(doc, "pointerdown", (event) => {
      if (this.#list.hidden) return;
      const path = event.composedPath();
      if (!path.includes(this.#list) && !path.includes(this.#summary)) this.#closeList(false);
    }, true);
    // Going to the background hides the card, unless the user is in the middle of a new problem:
    // picking files, fetching one to drop from another app, or sending them.
    this.#listen(doc, "visibilitychange", () => {
      if (doc.visibilityState === "hidden" && !this.#session.holding()) this.#reset();
    });
    this.#listen(this.#win, "blur", () => {
      if (!this.#session.holding()) this.#reset();
    });
    this.#listen(doc, "scroll", (event) => this.#onScroll(event), { capture: true, passive: true });
    this.#listen(this.#win, "resize", () => this.#onScroll(null));

    // The host's own previews of a row stay hidden while the card shows instead (SUPPRESS_ATTRIBUTE).
    this.#removeStyles = documentStyles(doc, PREVIEW_CSS);
    // The host may show its own preview of the row around the same time as the card: codexhost Web
    // adds it to body, Codex Desktop opens a popover (whose toggle event does not bubble, hence capture).
    const popups = new this.#win.MutationObserver(() => this.#makeRoom());
    popups.observe(doc.body ?? doc.documentElement, { childList: true });
    this.#cleanup.push(() => popups.disconnect());
    this.#listen(doc, "toggle", () => this.#makeRoom(), true);

    this.#cleanup.push(
      controller.subscribe((version, data) => {
        // The user's highlight colour and glass, as the settings say now.
        applyLook(this.#root, data.settings);
        this.#summarizingNow = new Set(data.summarizing ?? []);
        this.#onVersion(version);
        this.#onNews(data);
      }),
    );
    this.#bindSidebar();
    // The host may draw the sidebar late or anew, and move rows without scrolling: look again now and then.
    const rebind = setInterval(() => {
      this.#bindSidebar();
      this.#placeMarkers(true);
    }, REBIND_MS);
    this.#cleanup.push(() => clearInterval(rebind));
  }

  stop(): void {
    if (this.#stopped) return;
    this.#stopped = true;
    this.#session.stop();
    clearTimeout(this.#showTimer);
    this.#cancelHide();
    clearTimeout(this.#prefetchTimer);
    this.#unbindSidebar?.();
    this.#unbindSidebar = undefined;
    this.#bridge(null);
    this.#shown = null;
    this.#row = null;
    this.#pointerThread = null;
    this.#suppress();
    this.#removeStyles?.();
    this.#removeStyles = undefined;
    for (const stop of this.#cleanup.splice(0)) {
      try {
        stop();
      } catch {
        // Keep tearing down.
      }
    }
    this.#host.remove();
    this.#markers.clear();
    this.#alerts = [];
    this.#unplaced = [];
    this.#press = null;
    this.#cache.clear();
    this.#stale.clear();
    this.#errors.clear();
    this.#pending.clear();
    this.#row = null;
    this.#shown = null;
  }

  // -------------------------------------------------------------------------------------------
  // Following the pointer

  #listen(target: EventTarget, type: string, listener: (event: Event) => void, options?: boolean | AddEventListenerOptions): void {
    target.addEventListener(type, listener, options);
    this.#cleanup.push(() => target.removeEventListener(type, listener, options));
  }

  /** Listens on the sidebar the adapter reports, moving over when the host draws a new one. */
  #bindSidebar(): void {
    if (this.#stopped) return;
    let next: Element | null;
    try {
      next = this.#adapter.sidebar?.() ?? null;
    } catch {
      next = null;
    }
    if (next === this.#sidebar) return;
    this.#unbindSidebar?.();
    this.#unbindSidebar = undefined;
    this.#sidebar = next;
    if (this.#row && !next?.contains(this.#row.element)) this.#leaveRow();
    if (!next) return;
    const over = (event: Event) => this.#onOver(event);
    const out = (event: Event) => this.#onOut(event);
    const leave = () => this.#leaveRow();
    // Clicking a row opens it; the card would only be in the way. Whether the row's news showed is
    // noted first: the click that follows counts as seeing it.
    const down = (event: Event) => {
      this.#notePress(event);
      this.#hide();
    };
    // In the capture phase, so that the host stopping the event on the row cannot hide it from here.
    const click = (event: Event) => this.#onRowClick(event as MouseEvent);
    const key = (event: Event) => this.#onRowKey(event as KeyboardEvent);
    next.addEventListener("pointerover", over);
    next.addEventListener("pointerout", out);
    next.addEventListener("pointerleave", leave);
    next.addEventListener("pointerdown", down, true);
    next.addEventListener("click", click, true);
    next.addEventListener("keydown", key, true);
    this.#unbindSidebar = () => {
      next.removeEventListener("pointerover", over);
      next.removeEventListener("pointerout", out);
      next.removeEventListener("pointerleave", leave);
      next.removeEventListener("pointerdown", down, true);
      next.removeEventListener("click", click, true);
      next.removeEventListener("keydown", key, true);
    };
  }

  /** The conversation row under an event target, if any. */
  #rowAt(target: EventTarget | null): { element: HTMLElement; threadId: string; hostId?: string } | null {
    try {
      return this.#adapter.rowAt?.(target) ?? null;
    } catch {
      return null;
    }
  }

  /** Whether this conversation's square is on screen in the sidebar now. */
  #bellInSight(threadId: string): boolean {
    const marker = this.#markers.get(threadId);
    return Boolean(marker?.isConnected && !marker.hidden);
  }

  /**
   * Whether the user can see that this conversation has news: its square in the sidebar, or the
   * news band of its hover card. The square hides while its row is hovered, so the row under the
   * pointer counts when the square was in sight as the pointer came onto it.
   */
  #newsShowing(threadId: string): boolean {
    if (this.#bellInSight(threadId)) return true;
    if (this.#row?.threadId === threadId && this.#row.bell) return true;
    return this.#shown?.threadId === threadId && !this.#card.hidden && this.#card.querySelector('[data-section="news"]') !== null;
  }

  #notePress(event: Event): void {
    const hit = this.#rowAt(event.target);
    this.#press =
      hit && !onRowControl(event.target, hit.element)
        ? { threadId: hit.threadId, box: boxOf(hit.element), at: Date.now(), showing: this.#newsShowing(hit.threadId) }
        : null;
  }

  /**
   * A click that opens a conversation from its row while its square or its card's news showed (as
   * it was when the row was pressed) marks the news of the PRs and issues it started as seen. Clicks
   * on the row's own small buttons (pin, archive, a menu) do not open it, and do not count. Nor does
   * a click on a row of no size, which nobody can point at: another extension passing on a click on
   * its copy of the row (the Sidebar Thread Tree in codexhost Web, judged on the copy already), or a
   * script opening the conversation. Such a row's buttons cannot be told from the row itself.
   */
  #onRowClick(event: MouseEvent): void {
    const press = this.#press;
    this.#press = null;
    const recent = press && Date.now() - press.at < PRESS_MS ? press : null;
    const found = this.#rowAt(event.target);
    if (found) {
      const own = boxOf(found.element);
      if (own.width <= 0 || own.height <= 0) return;
    }
    let hit: { element: HTMLElement | null; threadId: string } | null = found;
    // The host drew the row anew between the press and the click: where it was pressed tells.
    if (!hit && recent && event.clientX >= recent.box.left && event.clientX <= recent.box.right && event.clientY >= recent.box.top && event.clientY <= recent.box.bottom)
      hit = { element: null, threadId: recent.threadId };
    if (!hit || (hit.element && onRowControl(event.target, hit.element))) return;
    const showing = recent?.threadId === hit.threadId ? recent.showing : this.#newsShowing(hit.threadId);
    if (showing) this.#seenFromRow(hit.threadId);
  }

  /** Enter on a row opens it too (a row that is a button or link also gets a click, which counts once with it). */
  #onRowKey(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.isComposing || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const hit = this.#rowAt(event.target);
    if (!hit || onRowControl(event.target, hit.element)) return;
    if (this.#newsShowing(hit.threadId)) this.#seenFromRow(hit.threadId);
  }

  /** Marks seen the news of every PR and issue this conversation started, as opening it from its row while the news showed. */
  #seenFromRow(threadId: string): void {
    const last = this.#activated;
    if (last?.threadId === threadId && Date.now() - last.at < ACTIVATED_MS) return;
    this.#activated = { threadId, at: Date.now() };
    void Promise.resolve()
      .then(() => this.#adapter.invoke("refs.seenForThread", { threadId, ...this.#onHost(threadId) }))
      .then(() => this.#controller.refresh())
      .catch(() => undefined);
  }

  /**
   * The `hostId` a call names this conversation's remote host by, when it is on another computer:
   * its row's, else what the surface knows; nothing for a local conversation.
   */
  #onHost(threadId: string): { hostId?: string } {
    const row = this.#shown?.threadId === threadId ? this.#shown : this.#row?.threadId === threadId ? this.#row : null;
    return row?.hostId ? { hostId: row.hostId } : hostParams(this.#adapter, threadId);
  }

  #onOver(event: Event): void {
    // Touch has no hover; a long press would only leave a card behind.
    if ((event as PointerEvent).pointerType === "touch") return;
    const hit = this.#rowAt(event.target);
    if (hit) this.#enterRow(hit);
    else this.#leaveRow(true);
  }

  #onOut(event: Event): void {
    if ((event as PointerEvent).pointerType === "touch") return;
    const to = (event as MouseEvent).relatedTarget;
    // Moving within the sidebar: the pointerover that follows decides.
    if (to instanceof Node && this.#sidebar?.contains(to)) return;
    this.#leaveRow();
  }

  #enterRow(found: { element: HTMLElement; threadId: string; hostId?: string }): void {
    this.#cancelHide();
    this.#pointerThread = found.threadId;
    // While the user types a new problem (or one is being opened), the card stays with its conversation.
    if (this.#shown && this.#session.holding() && found.threadId !== this.#shown.threadId) {
      // The host's preview of this other row shows as usual: the card is not about this row.
      this.#suppress();
      return;
    }
    const row = this.#row;
    if (row && row.element === found.element && row.threadId === found.threadId) {
      // Back on the card's own row (from another one, while the user typed): its preview hides again.
      this.#suppress();
      return;
    }
    // The square hides once the pointer is on its conversation's row: note whether it was in sight first.
    const bell = this.#bellInSight(found.threadId) || (row?.threadId === found.threadId && row.bell);
    const hit: Row = { element: found.element, threadId: found.threadId, box: boxOf(found.element), bell, ...(found.hostId ? { hostId: found.hostId } : {}) };
    this.#row = hit;
    clearTimeout(this.#prefetchTimer);
    this.#placeMarkers();
    if (!this.#cache.has(hit.threadId)) this.#prefetchTimer = setTimeout(() => this.#load(hit.threadId), PREFETCH_DELAY_MS);
    if (this.#shown) {
      // The card is open: follow the pointer at once.
      this.#show(hit);
      return;
    }
    clearTimeout(this.#showTimer);
    this.#showTimer = setTimeout(() => {
      this.#showTimer = undefined;
      if (this.#row === hit) this.#show(hit);
    }, SHOW_DELAY_MS);
    // The card is about to show for this row: the host's own preview of it does not show first.
    this.#suppress();
  }

  #leaveRow(overOtherSidebarItem = false): void {
    clearTimeout(this.#showTimer);
    this.#showTimer = undefined;
    clearTimeout(this.#prefetchTimer);
    this.#row = null;
    this.#pointerThread = overOtherSidebarItem ? undefined : null;
    this.#placeMarkers();
    if (this.#shown && !this.#overCard) this.#scheduleHide();
    this.#suppress();
  }

  /** Hides the card soon, unless the pointer comes back to a row or onto the card (or the host's preview beside it) first. */
  #scheduleHide(): void {
    if (this.#hideTimer !== undefined) return;
    this.#hideTimer = setTimeout(() => {
      this.#hideTimer = undefined;
      if (!this.#row && !this.#overCard && !this.#overBeside && !this.#session.holding()) this.#hide();
    }, HIDE_DELAY_MS);
  }

  /**
   * Follows the host's own preview that the card sits beside: the pointer crosses it on the way
   * from the row to the card, so being on it keeps the card.
   */
  #bridge(element: Element | null): void {
    if (element === (this.#beside?.element ?? null)) return;
    this.#beside?.stop();
    this.#beside = null;
    this.#overBeside = false;
    if (!element) return;
    const enter = () => {
      this.#overBeside = true;
      this.#cancelHide();
    };
    const leave = () => {
      this.#overBeside = false;
      if (!this.#row && !this.#overCard) this.#scheduleHide();
    };
    element.addEventListener("pointerenter", enter);
    element.addEventListener("pointerleave", leave);
    this.#beside = {
      element,
      stop: () => {
        element.removeEventListener("pointerenter", enter);
        element.removeEventListener("pointerleave", leave);
      },
    };
  }

  #cancelHide(): void {
    clearTimeout(this.#hideTimer);
    this.#hideTimer = undefined;
  }

  /** Keeps the card and the squares on their rows while the sidebar scrolls; other scrolling is ignored. */
  #onScroll(event: Event | null): void {
    const element = this.#shown?.element ?? this.#row?.element ?? (this.#news.size ? this.#sidebar : null);
    if (!element || this.#framePending) return;
    const target = event?.target;
    // What scrolls holds the row, or is a list in the sidebar (codexhost Web's sidebar holds its own).
    if (target instanceof Node && target !== this.#doc && !target.contains(element) && !(this.#news.size && this.#sidebar?.contains(target))) return;
    this.#framePending = true;
    const run = () => {
      this.#framePending = false;
      if (this.#stopped) return;
      this.#reposition();
      // The summary moves only when what scrolled went under it.
      this.#placeMarkers(this.#summaryOverList);
    };
    if (typeof this.#win.requestAnimationFrame === "function") this.#win.requestAnimationFrame(run);
    else setTimeout(run, 16);
  }

  #reposition(): void {
    const shown = this.#shown;
    if (shown?.element.isConnected && this.#sidebar) {
      const row = boxOf(shown.element);
      const area = boxOf(this.#sidebar);
      // Its row scrolled out of the sidebar: the card no longer points at anything.
      if (area.height > 0 && (row.bottom <= area.top || row.top >= area.bottom)) this.#hide();
      else this.#placeCard();
    }
  }

  /** Hides everything at once, as when the page goes to the background. */
  #reset(): void {
    this.#hide();
    clearTimeout(this.#prefetchTimer);
    this.#row = null;
    this.#pointerThread = null;
    if (!this.#list.hidden) this.#closeList(false);
    this.#suppress();
  }

  // -------------------------------------------------------------------------------------------
  // Data

  #onVersion(version: string): void {
    if (this.#stopped || version === this.#version) return;
    this.#version = version;
    this.#generation += 1;
    this.#stale = this.#cache;
    this.#cache = new Map();
    this.#errors.clear();
    this.#pending.clear();
    if (this.#shown) this.#load(this.#shown.threadId);
    if (this.#row) this.#load(this.#row.threadId);
  }

  #viewOf(threadId: string): ConversationView | undefined {
    return this.#cache.get(threadId) ?? this.#stale.get(threadId);
  }

  #load(threadId: string): void {
    if (this.#stopped || this.#cache.has(threadId) || this.#pending.has(threadId)) return;
    const generation = this.#generation;
    const token = {};
    this.#pending.set(threadId, token);
    let request: Promise<unknown>;
    try {
      request = Promise.resolve(this.#adapter.invoke("conversation", { threadId, ...this.#onHost(threadId) } satisfies ConversationParams));
    } catch (error) {
      request = Promise.reject(error);
    }
    request
      .then(
        (result) => this.#settle(threadId, generation, token, isConversationView(result) ? result : new Said(this.#strings().badResponse)),
        (error: unknown) => this.#settle(threadId, generation, token, error instanceof Error ? error : new Error(String(error))),
      )
      .catch((error: unknown) => console.warn("[mainline] hover card", error));
  }

  #settle(threadId: string, generation: number, token: object, outcome: ConversationView | Error): void {
    if (this.#pending.get(threadId) === token) this.#pending.delete(threadId);
    if (this.#stopped) return;
    if (generation !== this.#generation) {
      // An answer from before the latest version: still better than "loading" until the fresh one arrives.
      if (outcome instanceof Error || this.#cache.has(threadId)) return;
      this.#stale.set(threadId, outcome);
    } else if (outcome instanceof Error) this.#errors.set(threadId, describeError(outcome, this.#strings()));
    else {
      this.#session.linked(threadId, outcome);
      this.#cache.delete(threadId);
      this.#cache.set(threadId, outcome);
      if (this.#cache.size > CACHE_LIMIT) {
        const oldest = this.#cache.keys().next().value;
        if (oldest !== undefined) this.#cache.delete(oldest);
      }
      this.#stale.delete(threadId);
      this.#errors.delete(threadId);
    }
    if (this.#shown?.threadId === threadId) this.#renderCard();
  }

  // -------------------------------------------------------------------------------------------
  // Drawing

  #strings(): HoverStrings {
    return hoverStrings(hoverLocale(this.#doc));
  }

  /** Puts the overlay under body (again, if the host replaced body's children) in the sidebar's light or dark. */
  #mount(): void {
    if (!this.#host.isConnected) (this.#doc.body ?? this.#doc.documentElement).append(this.#host);
    let scheme: string;
    try {
      scheme = detectScheme(this.#doc, this.#sidebar);
    } catch {
      scheme = "light";
    }
    if (this.#root.getAttribute("data-scheme") !== scheme) this.#root.setAttribute("data-scheme", scheme);
  }

  #show(hit: Row): void {
    clearTimeout(this.#showTimer);
    this.#showTimer = undefined;
    this.#cancelHide();
    const switching = this.#shown?.threadId !== hit.threadId;
    this.#shown = hit;
    if (switching) {
      this.#session.show(hit.threadId);
      this.#placed = null;
    }
    this.#mount();
    this.#card.hidden = false;
    this.#suppress();
    this.#renderCard(switching);
    this.#load(hit.threadId);
  }

  #hide(): void {
    clearTimeout(this.#showTimer);
    this.#showTimer = undefined;
    this.#cancelHide();
    this.#overCard = false;
    this.#bridge(null);
    // Closing the card drops its files and stops an upload under way.
    const shown = this.#shown;
    this.#session.close();
    this.#placed = null;
    if (!shown) {
      this.#suppress();
      return;
    }
    this.#shown = null;
    this.#card.hidden = true;
    // The card is gone: the host's own previews show again as usual.
    this.#suppress();
  }

  /** Draws the card for the conversation it shows; `force` also while the user types in it. */
  #renderCard(fromTop = false, force = false): void {
    const shown = this.#shown;
    if (!shown) return;
    const threadId = shown.threadId;
    const view = this.#viewOf(threadId);
    const error = this.#errors.get(threadId);
    const content: CardContent = view
      ? { kind: "view", view }
      : error !== undefined
        ? { kind: "error", message: error.message, ...(error.cause ? { cause: error.cause } : {}) }
        : { kind: "loading" };
    this.#session.render(threadId, content, { fromTop, force, summarizing: this.#summarizingNow.has(threadId) });
    this.#placeCard();
  }

  /**
   * A host preview opened or closed: hidden while the card shows (or is about to) for its row, else
   * the card makes room for it; but the card never moves from under the pointer: a preview closing
   * while the user reads the card leaves the card where it is.
   */
  #makeRoom(): void {
    if (this.#shown && !this.#overCard) this.#placeCard();
  }

  /**
   * Whether the host's own previews are hidden now: while the card shows, unless the pointer is on
   * another conversation's row (the card stays with its own while the user types), and while it is
   * about to show for the row under the pointer. Sets or clears SUPPRESS_ATTRIBUTE on the document
   * root, and restores the host rule once it is off. Never on when the card is not
   * going to show.
   */
  #suppress(): void {
    const shown = this.#shown;
    const on = !this.#stopped && (shown
      ? this.#pointerThread === shown.threadId || (this.#pointerThread === null && (this.#overCard || !this.#session.holding()))
      : this.#showTimer !== undefined && this.#row !== null && this.#pointerThread === this.#row.threadId);
    if (on !== this.#suppressing) {
      this.#suppressing = on;
      this.#doc.documentElement.toggleAttribute(SUPPRESS_ATTRIBUTE, on);
    }
  }

  /**
   * Places the card beside its row, reading the card's size so that it stays inside the window; then
   * it stays there while its data arrives and while a section opens (and while the pointer is on it
   * or the user types in it), and only grows down as far as the window lets it, scrolling inside
   * beyond that. It moves when its row moves or a host preview comes or goes beside it.
   */
  #placeCard(): void {
    const shown = this.#shown;
    if (!shown) return;
    // A row the host has swapped for a new element: its last known place stands in until the pointer moves on.
    if (shown.element.isConnected) shown.box = boxOf(shown.element);
    const viewport = { width: this.#win.innerWidth, height: this.#win.innerHeight };
    if ((this.#overCard || this.#session.holding()) && this.#card.style.left) {
      // The user is pointing at the card or typing in it: it stays put.
      this.#fit(viewport);
      return;
    }
    const sidebar = this.#sidebar?.isConnected ? boxOf(this.#sidebar) : null;
    const popup = hostPopup(this.#doc, shown.box, sidebar, (element) => element === this.#host || element.hasAttribute("data-codexhost-mainline"));
    this.#bridge(popup);
    const beside = popup ? boxOf(popup) : null;
    const placing = [shown.threadId, Math.round(shown.box.top), Math.round(shown.box.left), beside ? [beside.left, beside.top, beside.width, beside.height].map(Math.round).join(",") : "", viewport.width, viewport.height].join("|");
    if (placing === this.#placed && this.#card.style.left) {
      this.#fit(viewport);
      return;
    }
    // Measured at its full height, so that the place found fits all of it where the window allows.
    this.#card.style.maxHeight = "";
    const size = { width: this.#card.offsetWidth || CARD_WIDTH, height: this.#card.offsetHeight || 0 };
    const spot = cardSpot(shown.box, sidebar, size, viewport, beside);
    // For diagnosis: whether the card made room for a host preview, and what kind.
    this.#card.toggleAttribute("data-beside", popup !== null);
    if (popup) this.#card.setAttribute("data-beside", popup.closest("[popover]") ? "popover" : "fixed");
    this.#card.style.left = `${spot.left}px`;
    this.#card.style.top = `${spot.top}px`;
    this.#placed = placing;
    this.#fit(viewport);
  }

  /** Keeps the card inside the window where it is: as tall as the room below it, scrolling inside when it needs more. */
  #fit(viewport: { height: number }): void {
    const top = parseFloat(this.#card.style.top) || 0;
    const room = Math.max(MIN_CARD_HEIGHT, Math.floor(viewport.height - EDGE - top));
    const value = `${room}px`;
    if (this.#card.style.maxHeight !== value) this.#card.style.maxHeight = value;
    // A window too short for even that: the card moves up as far as it must.
    if (top + Math.min(room, this.#card.offsetHeight || 0) > viewport.height - EDGE) this.#card.style.top = `${keepInside(top, Math.min(room, this.#card.offsetHeight || 0), viewport)}px`;
  }

  /** Which conversations have unseen GitHub news, from the latest snapshot. */
  #onNews(data: LiveData | undefined): void {
    if (this.#stopped || !data) return;
    const news = new Map<string, number>();
    for (const ref of data.alerts ?? []) {
      const threadId = ref.origin?.threadId;
      if (threadId) news.set(threadId, (news.get(threadId) ?? 0) + 1);
    }
    this.#news = news;
    this.#alerts = data.alerts ?? [];
    this.#placeMarkers();
  }

  /**
   * A 6 px square on the sidebar row of each conversation with unseen GitHub news, so a
   * maintainer's reply points at the conversation it belongs to; the hovered row shows its card
   * instead. News whose conversation has no row in sight goes to the summary at the top of the
   * sidebar. `relayout`: the summary's place is worked out again even if the sidebar did not move.
   */
  #placeMarkers(relayout = false): void {
    if (this.#stopped) return;
    for (const [threadId, marker] of this.#markers)
      if (!this.#news.has(threadId)) {
        marker.remove();
        this.#markers.delete(threadId);
      }
    const t = this.#strings();
    const unplaced = new Set<string>();
    for (const [threadId, count] of this.#news) {
      let spot: { x: number; y: number } | null = null;
      for (const row of this.#adapter.rowsFor?.(threadId) ?? []) {
        // In the empty strip left of the row's icon: the title and the row's buttons stay clear.
        spot = newsBadgeSpot(row, this.#sidebar);
        if (spot) break;
      }
      if (!spot) unplaced.add(threadId);
      let marker = this.#markers.get(threadId);
      if (!spot || this.#row?.threadId === threadId) {
        if (marker) marker.hidden = true;
        continue;
      }
      if (!marker) {
        this.#mount();
        // Just the square, however many news there are: the hover card lists them.
        marker = this.#h("div", { class: "news-marker", attrs: { "data-thread": threadId, "aria-hidden": "true" } });
        this.#root.append(marker);
        this.#markers.set(threadId, marker);
      }
      marker.setAttribute("data-count", String(count));
      marker.title = t.news;
      marker.style.left = `${spot.x}px`;
      marker.style.top = `${spot.y}px`;
      marker.hidden = false;
    }
    this.#unplaced = this.#alerts.filter((ref) => ref.origin && unplaced.has(ref.origin.threadId));
    this.#placeSummary(relayout);
  }

  /**
   * "■ N" at the top of the sidebar, N being the news whose conversation has no row in sight here
   * (in a collapsed group, scrolled away, or not listed): a button that opens the list of it. It
   * sits where it covers none of the host's text or buttons (see summarySpot).
   */
  #placeSummary(relayout: boolean): void {
    const count = this.#unplaced.length;
    const sidebar = this.#sidebar?.isConnected ? boxOf(this.#sidebar) : null;
    if (!count || !sidebar || sidebar.width <= 0 || sidebar.height <= 0) {
      if (!this.#list.hidden) this.#closeList(this.#focusIn(this.#list) || this.#focusIn(this.#summary));
      this.#summary.hidden = true;
      this.#summaryFor = "";
      this.#summaryOverList = false;
      return;
    }
    const t = this.#strings();
    const label = t.summary(count);
    if (this.#summary.getAttribute("data-count") !== String(count) || this.#summary.getAttribute("aria-label") !== label) {
      this.#summary.replaceChildren(this.#h("span", { class: "pix", attrs: { "aria-hidden": "true" } }), this.#h("span", { class: "count", text: String(count) }));
      this.#summary.setAttribute("data-count", String(count));
      this.#summary.setAttribute("aria-label", label);
      this.#summary.title = t.summary(count);
    }
    if (this.#summary.hidden) {
      this.#mount();
      this.#summary.hidden = false;
    }
    const viewport = { width: this.#win.innerWidth, height: this.#win.innerHeight };
    const where = [sidebar.left, sidebar.top, sidebar.width, sidebar.height, viewport.width, viewport.height, count, t.locale].join(",");
    if (relayout || where !== this.#summaryFor) {
      this.#summaryFor = where;
      const size = { width: this.#summary.offsetWidth || SUMMARY_SIZE.width, height: this.#summary.offsetHeight || SUMMARY_SIZE.height };
      // The top of the sidebar, and above it up to the window's top edge.
      const bottom = Math.min(sidebar.top + SUMMARY_BAND, sidebar.bottom, viewport.height);
      const area: Box = { left: sidebar.left, right: sidebar.right, top: 0, bottom, width: sidebar.width, height: Math.max(0, bottom) };
      const content = hostContent(
        this.#doc,
        area,
        (element) => element === this.#host || element.matches(OVERLAYS),
        (element) => this.#rowAt(element)?.element === element,
      );
      const spot = summarySpot(sidebar, size, viewport, content, this.#adapter.surface === "desktop" ? [WINDOW_BUTTONS] : []);
      this.#summaryOverList = spot.over;
      this.#summary.style.left = `${spot.left}px`;
      this.#summary.style.top = `${spot.top}px`;
    }
    if (!this.#list.hidden) {
      this.#renderList();
      this.#placeList();
    }
  }

  /** Whether the focus is on `element` or in it, within this overlay. */
  #focusIn(element: Element): boolean {
    const active = this.#host.shadowRoot?.activeElement;
    return Boolean(active && (active === element || element.contains(active)));
  }

  #toggleList(): void {
    if (this.#list.hidden) this.#openList();
    else this.#closeList(true);
  }

  #openList(): void {
    if (!this.#unplaced.length || this.#summary.hidden) return;
    this.#listShows = "";
    this.#renderList();
    this.#list.hidden = false;
    this.#summary.setAttribute("aria-expanded", "true");
    this.#placeList();
    this.#list.querySelector<HTMLButtonElement>("button")?.focus();
  }

  /** Closes the list; `focusSummary`: the focus goes back to the summary (it was in the list). */
  #closeList(focusSummary: boolean): void {
    this.#list.hidden = true;
    this.#list.replaceChildren();
    this.#listShows = "";
    this.#summary.setAttribute("aria-expanded", "false");
    if (focusSummary && !this.#summary.hidden) this.#summary.focus();
  }

  /** Under the summary, or over it where there is no room below; inside the window either way. */
  #placeList(): void {
    const summary = boxOf(this.#summary);
    const viewport = { width: this.#win.innerWidth, height: this.#win.innerHeight };
    const width = this.#list.offsetWidth || LIST_WIDTH;
    const height = this.#list.offsetHeight || 0;
    const left = Math.max(8, Math.min(summary.left, viewport.width - 8 - width));
    const below = summary.bottom + LIST_GAP;
    const above = summary.top - LIST_GAP - height;
    const top = below + height <= viewport.height - 8 || above < 8 ? keepInside(below, height, viewport) : above;
    this.#list.style.left = `${Math.round(left)}px`;
    this.#list.style.top = `${Math.round(top)}px`;
  }

  /**
   * The news the summary counts, newest first: repository and number, title, what happened and
   * when, which conversation it came from; "Open conversation" and "Got it" on each.
   */
  #renderList(): void {
    const t = this.#strings();
    const now = Date.now();
    const shows = JSON.stringify([t.locale, Math.floor(now / 60_000), this.#unplaced.map((ref) => [ref.key, ref.title, ref.activity, ref.origin])]);
    if (shows === this.#listShows) return;
    this.#listShows = shows;
    // The focus stays on the same button, or moves to the item that takes the place of the one gone.
    const active = this.#host.shadowRoot?.activeElement;
    const focused = active && this.#list.contains(active) ? active.getAttribute("data-key") : null;
    const index = focused ? this.#unplacedIndex(focused) : -1;
    const h = this.#h;
    this.#list.setAttribute("aria-label", t.news);
    this.#list.replaceChildren(
      h("div", { class: "section-title" }, h("span", { class: "pix", attrs: { "aria-hidden": "true" } }), h("span", { text: t.news })),
      h("ul", { class: "news-items" }, ...this.#unplaced.map((ref) => this.#listItem(ref, t, now))),
    );
    if (!focused) return;
    const kind = focused.split(":")[0];
    const again =
      this.#list.querySelector<HTMLElement>(`[data-key="${quoted(focused)}"]`) ??
      [...this.#list.querySelectorAll<HTMLElement>(`[data-key^="${kind}:"]`)][Math.min(Math.max(index, 0), this.#unplaced.length - 1)] ??
      this.#list.querySelector<HTMLElement>("button");
    if (again) again.focus();
    else this.#summary.focus();
  }

  /** Where a button's piece of news was in the list last drawn. */
  #unplacedIndex(key: string): number {
    const items = [...this.#list.querySelectorAll(".news-item")];
    return items.findIndex((item) => item.querySelector(`[data-key="${quoted(key)}"]`) !== null);
  }

  #listItem(ref: RefView, t: HoverStrings, now: number): HTMLElement {
    const h = this.#h;
    const origin = ref.origin;
    const conversation = origin ? (origin.title ?? `#${origin.threadId.slice(0, 8)}`) : "";
    return h(
      "li",
      { class: "news-item", attrs: { "data-ref": ref.key } },
      h(
        "div",
        { class: "news-item-head" },
        h("span", { class: "ref-number", text: `${ref.repo}#${ref.number}` }),
        ref.title ? h("span", { class: "ref-title", text: ref.title, title: ref.title }) : null,
      ),
      ref.activity ? h("div", { class: "news-item-meta", text: `${t.reason(ref.activity.reason)} · ${t.time(ref.activity.at, now)}`, title: t.date(ref.activity.at) }) : null,
      origin ? h("div", { class: "news-item-meta", text: t.fromConversation(conversation, origin.turn) }) : null,
      h(
        "div",
        { class: "news-item-actions" },
        origin
          ? h("button", { class: "btn small", text: t.openConversation, attrs: { type: "button", "data-key": `open:${ref.key}` }, on: { click: () => this.#openFromList(ref) } })
          : null,
        h("button", { class: "btn small", text: t.seen, attrs: { type: "button", "data-key": `seen:${ref.key}` }, on: { click: () => this.#seenFromList(ref) } }),
      ),
    );
  }

  /** Opens the conversation a piece of news came from, once its news is marked seen (opening may reload the page). */
  #openFromList(ref: RefView): void {
    const threadId = ref.origin?.threadId;
    if (!threadId) return;
    // On another computer: opened by its host (codexhost Web's `web-remote:` session).
    const hostId = ref.origin?.hostId ?? this.#onHost(threadId).hostId;
    this.#closeList(false);
    const seen = Promise.resolve()
      .then(() => this.#adapter.invoke("refs.seen", { key: ref.key }))
      .catch(() => undefined);
    void Promise.race([seen, new Promise((resolve) => setTimeout(resolve, SEEN_WAIT_MS))]).then(() => {
      if (this.#stopped) return;
      try {
        if (hostId) this.#adapter.openThread(threadId, hostId);
        else this.#adapter.openThread(threadId);
      } catch (error) {
        console.warn("[mainline] could not open the conversation", error);
      }
      void this.#controller.refresh();
    });
  }

  #seenFromList(ref: RefView): void {
    void Promise.resolve()
      .then(() => this.#adapter.invoke("refs.seen", { key: ref.key }))
      .then(() => this.#controller.refresh())
      .catch(() => undefined);
  }
}
