/**
 * The mainline capsule, off by default: a draggable one-line pill over the conversation that names
 * its state, its title, what it is doing now and how far it got, with "■ N" in front while PRs or
 * issues have unseen news. Selecting it opens the hover card's content in a popover (card.ts and
 * session.ts: the same glance, sections and actions), where news of other conversations shows too.
 * Editing a mainline is the overview page's. It renders the view it is given and acts through its
 * options; it never talks to the backend itself.
 */
import type { ConversationView } from "../core/conversation-view.js";
import type { Locale, Settings } from "../core/model.js";
import type { RefView } from "../core/refs.js";
import type { MutateV2Params } from "../core/rpc.js";
import type { Band } from "./band.js";
import { adoptStyles, builder, type Builder } from "./dom.js";
import { cardState } from "./hover/card.js";
import { CardSession } from "./hover/session.js";
import { hoverStrings, type HoverStrings } from "./hover/strings.js";
import { CARD_CSS } from "./hover/styles.js";
import { strings, type Strings } from "./i18n.js";
import { detectScheme, watchScheme } from "./theme.js";
import { applyLook, tokenCss } from "./tokens.js";

/** Injected by the build from styles.css; tests run without it. */
declare const __MAINLINE_CSS__: string | undefined;
const css = typeof __MAINLINE_CSS__ === "string" ? __MAINLINE_CSS__ : "";

export interface CapsuleModel {
  threadId: string | null;
  /** The open conversation's mainline (or draft); null while it loads. */
  view: ConversationView | null;
  settings: Settings;
  offline: boolean;
  now: number;
  /** PRs and issues with unseen GitHub news. */
  alerts?: RefView[];
  /** The backend is summarizing the open conversation now, whoever asked. */
  summarizing?: boolean;
}

export interface Anchor {
  x: number;
  top: number;
  band?: Band | null;
}

export interface CapsuleOptions {
  doc: Document;
  locale: Locale;
  surface: "desktop" | "web";
  /** Applies an edit (handling a spin-off here, dropping it) and refreshes. */
  mutate(params: MutateV2Params): Promise<void>;
  /** Opens a conversation; `hostId` when it is known to be on another computer. */
  openThread(threadId: string, hostId?: string): void;
  /** Other backend calls: `spawn`, `summarize`, `refs.seen` and the attachment uploads. */
  call?(method: string, params?: unknown): Promise<unknown>;
  /** Fetches the data again after an action. */
  refresh?(): unknown;
  /** The remote host of a conversation on another computer, when the surface knows it. */
  hostOf?(threadId: string): string | undefined;
  /**
   * Default spot: horizontal center and top edge, in viewport pixels. With a band, the capsule
   * sits inside it when it fits, so it covers no conversation text.
   */
  anchor(): Anchor | null;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
}

const CAPSULE_HEIGHT = 28;
const EDGE = 8;
/** Space kept between the capsule and whatever sits beside it in the header. */
const BAND_MARGIN = 10;
/** Narrower header gaps would cut the text down too far; the capsule goes below the header then. */
const MIN_BAND_WIDTH = 260;

const STATE_GLYPH = { failed: "✗", waiting: "◐", done: "✓", paused: "‖", idle: "○", error: "✕" } as const;

export class Capsule {
  readonly host: HTMLElement;
  readonly #doc: Document;
  readonly #shadow: ShadowRoot;
  readonly #root: HTMLElement;
  readonly #capsule: HTMLElement;
  readonly #card: HTMLElement;
  /** The popover's content and what the user does in it, as on the hover card. */
  readonly #session: CardSession;
  readonly #t: Strings;
  readonly #ht: HoverStrings;
  readonly #h: Builder;
  readonly #cleanup: Array<() => void> = [];
  #model: CapsuleModel | null = null;
  #threadId: string | null = null;
  #open = false;
  #flashing = false;
  #hovered = false;
  #manual: { fx: number; y: number } | null = null;
  #x = 0;
  #y = 0;
  #flashTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly options: CapsuleOptions) {
    const doc = (this.#doc = options.doc);
    this.#t = strings(options.locale);
    this.#ht = hoverStrings(options.locale);
    this.#h = builder(doc);
    this.host = doc.createElement("div");
    this.host.setAttribute("data-codexhost-mainline", options.surface);
    const style = this.host.style;
    style.position = "fixed";
    style.zIndex = "2147483000";
    style.transform = "translateX(-50%)";
    style.left = "50%";
    style.top = "56px";
    // Over a window drag region (Electron, Tauri) the capsule must stay clickable.
    style.setProperty("-webkit-app-region", "no-drag");
    style.setProperty("app-region", "no-drag");
    this.#shadow = this.host.attachShadow({ mode: "open" });
    adoptStyles(this.#shadow, `:host { all: initial; }\n${tokenCss(".root")}${CARD_CSS}\n${css}`);
    this.#capsule = this.#h("div", {
      class: "capsule",
      attrs: { role: "button", tabindex: "0", "aria-expanded": "false", "aria-haspopup": "dialog" },
    });
    this.#card = this.#h("div", { class: "card", attrs: { role: "dialog", "aria-label": this.#t.mainline } });
    this.#session = new CardSession(
      {
        doc,
        locale: options.locale,
        invoke: (method, params) => (this.options.call ? this.options.call(method, params) : Promise.reject(new Error(`No backend for ${method}`))),
        refresh: () => this.options.refresh?.(),
        mutate: (params) => this.options.mutate(params),
        onHost: (threadId) => {
          const hostId = this.options.hostOf?.(threadId);
          return hostId ? { hostId } : {};
        },
        open: (threadId, hostId) => {
          this.#setOpen(false);
          if (hostId) this.options.openThread(threadId, hostId);
          else this.options.openThread(threadId);
        },
        openFrom: (ref) => this.#openFrom(ref),
        // Let the link open first; the popover has done its job.
        followed: () => {
          setTimeout(() => this.#setOpen(false), 0);
        },
        redraw: (force) => this.#renderCard(force),
        keep: () => undefined,
        settled: () => undefined,
      },
      this.#card,
    );
    this.#root = this.#h("div", { class: "root", attrs: { hidden: "" } }, this.#capsule, this.#card, this.#session.picker, this.#session.live);
    this.#shadow.append(this.#root);
    applyLook(this.#root, undefined);
    this.#readPosition();
    this.#bind();
    this.#applyScheme();
    this.#cleanup.push(watchScheme(doc, () => this.#applyScheme()));
  }

  // -------------------------------------------------------------------------------------------
  // Public surface

  update(model: CapsuleModel): void {
    if (model.threadId !== this.#threadId) {
      this.#threadId = model.threadId;
      // A button armed or a problem typed in another conversation has nothing to do with this one.
      this.#session.close();
    }
    this.#model = model;
    // The user's highlight colour and glass, as the settings say now.
    applyLook(this.#root, model.settings);
    this.#render();
  }

  /** Opens the card for a moment, unless the user opened it or is pointing at it. */
  flash(ms = 3000): void {
    if (this.#open || !this.#model?.threadId) return;
    this.#setOpen(true, true);
    clearTimeout(this.#flashTimer);
    this.#flashTimer = setTimeout(() => this.#endFlash(), ms);
  }

  get isOpen(): boolean {
    return this.#open;
  }

  reposition(): void {
    const view = this.#doc.defaultView;
    if (!view) return;
    let x: number;
    let y: number;
    // Measure the capsule at its natural width before fitting it anywhere.
    this.#capsule.style.maxWidth = "";
    if (this.#manual) {
      // A dragged capsule keeps its left edge where it was put, and grows to the right.
      x = this.#manual.fx * view.innerWidth + (this.#capsule.offsetWidth || 160) / 2;
      y = this.#manual.y;
    } else {
      const anchor = this.options.anchor();
      x = anchor?.x ?? view.innerWidth / 2;
      y = anchor?.top ?? 56;
      const band = anchor?.band;
      const room = band ? band.right - band.left - 2 * BAND_MARGIN : 0;
      if (band && room >= MIN_BAND_WIDTH) {
        // Sit in the header's empty stretch, shortening the text to fit rather than covering the conversation.
        const width = Math.min(this.#capsule.offsetWidth || 160, room);
        if (width < (this.#capsule.offsetWidth || 0)) this.#capsule.style.maxWidth = `${Math.floor(room)}px`;
        x = Math.min(Math.max(x, band.left + BAND_MARGIN + width / 2), band.right - BAND_MARGIN - width / 2);
        y = band.top + Math.max(0, (band.height - CAPSULE_HEIGHT) / 2);
      }
    }
    this.#place(x, y);
  }

  destroy(): void {
    clearTimeout(this.#flashTimer);
    this.#session.stop();
    for (const stop of this.#cleanup.splice(0)) stop();
    this.host.remove();
  }

  // -------------------------------------------------------------------------------------------
  // Placement and interaction

  get #positionKey(): string {
    return `codexhost-mainline:position-v2:${this.options.surface}`;
  }

  #readPosition(): void {
    try {
      const raw = this.options.storage?.getItem(this.#positionKey);
      const parsed = raw ? (JSON.parse(raw) as { fx?: unknown; y?: unknown }) : undefined;
      if (typeof parsed?.fx === "number" && typeof parsed.y === "number") this.#manual = { fx: parsed.fx, y: parsed.y };
    } catch {
      this.#manual = null;
    }
  }

  #savePosition(): void {
    const view = this.#doc.defaultView;
    if (!view) return;
    const left = this.#x - (this.#capsule.offsetWidth || 160) / 2;
    this.#manual = { fx: left / Math.max(1, view.innerWidth), y: this.#y };
    try {
      this.options.storage?.setItem(this.#positionKey, JSON.stringify(this.#manual));
    } catch {
      // Position memory is a convenience.
    }
  }

  #resetPosition(): void {
    this.#manual = null;
    try {
      this.options.storage?.removeItem(this.#positionKey);
      this.options.storage?.removeItem(`codexhost-mainline:position:${this.options.surface}`);
    } catch {
      // Ignore.
    }
    this.reposition();
  }

  #place(x: number, y: number): void {
    const view = this.#doc.defaultView;
    if (!view) return;
    const width = this.#capsule.offsetWidth || 160;
    const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
    this.#x = clamp(x, width / 2 + EDGE, view.innerWidth - width / 2 - EDGE);
    this.#y = clamp(y, EDGE, view.innerHeight - CAPSULE_HEIGHT - EDGE);
    this.host.style.left = `${Math.round(this.#x)}px`;
    this.host.style.top = `${Math.round(this.#y)}px`;
    const below = view.innerHeight - (this.#y + CAPSULE_HEIGHT + EDGE) - EDGE;
    const above = this.#y - 2 * EDGE;
    const flip = below < 240 && above > below;
    this.#root.toggleAttribute("data-flip", flip);
    this.#root.style.setProperty("--sb-card-max", `${Math.max(160, Math.round(flip ? above : below))}px`);
  }

  #bind(): void {
    const capsule = this.#capsule;
    const listen = <T extends Event>(target: EventTarget, type: string, listener: (event: T) => void, options?: AddEventListenerOptions) => {
      target.addEventListener(type, listener as EventListener, options);
      this.#cleanup.push(() => target.removeEventListener(type, listener as EventListener, options));
    };
    listen<PointerEvent>(capsule, "pointerdown", (event) => {
      if (event.button !== 0) return;
      const start = { x: event.clientX, y: event.clientY, left: this.#x, top: this.#y };
      let moved = false;
      try {
        capsule.setPointerCapture?.(event.pointerId);
      } catch {
        // Synthetic events have no active pointer.
      }
      const move = (next: PointerEvent) => {
        const dx = next.clientX - start.x;
        const dy = next.clientY - start.y;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        this.#root.setAttribute("data-dragging", "");
        this.#place(start.left + dx, start.top + dy);
      };
      const end = () => {
        capsule.removeEventListener("pointermove", move);
        capsule.removeEventListener("pointerup", end);
        capsule.removeEventListener("pointercancel", end);
        this.#root.removeAttribute("data-dragging");
        if (moved) this.#savePosition();
        else this.#toggle();
      };
      capsule.addEventListener("pointermove", move);
      capsule.addEventListener("pointerup", end);
      capsule.addEventListener("pointercancel", end);
    });
    listen(capsule, "dblclick", () => this.#resetPosition());
    listen<KeyboardEvent>(capsule, "keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        this.#toggle();
      }
    });
    listen<KeyboardEvent>(this.#root, "keydown", (event) => {
      if (event.key === "Escape" && this.#open && !this.#session.typing()) {
        event.stopPropagation();
        this.#setOpen(false);
        capsule.focus();
      }
    });
    listen(this.#root, "pointerenter", () => {
      this.#hovered = true;
    });
    listen(this.#root, "pointerleave", () => {
      this.#hovered = false;
      if (this.#flashing) {
        clearTimeout(this.#flashTimer);
        this.#flashTimer = setTimeout(() => this.#endFlash(), 800);
      }
    });
    // Draw what arrived while the field had the focus, once the focus has really left it.
    listen(this.#card, "focusout", () => {
      setTimeout(() => this.#session.flush(), 0);
    });
    // A press elsewhere closes the card, unless the user is in the middle of a new problem there.
    listen<PointerEvent>(
      this.#doc,
      "pointerdown",
      (event) => {
        if (this.#open && !event.composedPath().includes(this.host) && !this.#session.holding()) this.#setOpen(false);
      },
      { capture: true },
    );
    const view = this.#doc.defaultView;
    if (view) listen(view, "resize", () => this.reposition());
  }

  #toggle(): void {
    this.#setOpen(!this.#open || this.#flashing);
  }

  #setOpen(open: boolean, flashing = false): void {
    const was = this.#open;
    this.#open = open;
    this.#flashing = open && flashing;
    if (!open) clearTimeout(this.#flashTimer);
    this.#root.toggleAttribute("data-open", open);
    this.#capsule.setAttribute("aria-expanded", String(open));
    const caret = this.#capsule.querySelector(".cap-caret");
    if (caret) caret.textContent = open ? "▴" : "▾";
    if (open) {
      this.#renderCard(false, !was);
      this.reposition();
    } else if (was) this.#session.close();
  }

  #endFlash(): void {
    if (!this.#flashing || this.#hovered || this.#session.typing()) return;
    this.#setOpen(false);
  }

  #applyScheme(): void {
    this.#root.setAttribute("data-scheme", detectScheme(this.#doc));
  }

  /** Opens the conversation a piece of news came from, marking it seen. */
  #openFrom(ref: RefView): void {
    const origin = ref.origin;
    if (!origin) return;
    void Promise.resolve()
      .then(() => this.options.call?.("refs.seen", { key: ref.key }))
      .catch(() => undefined);
    this.#setOpen(false);
    if (origin.hostId) this.options.openThread(origin.threadId, origin.hostId);
    else this.options.openThread(origin.threadId);
  }

  // -------------------------------------------------------------------------------------------
  // Rendering

  #render(): void {
    const model = this.#model;
    const visible = Boolean(model?.threadId && model.view);
    this.#root.toggleAttribute("hidden", !visible);
    if (!visible || !model?.view) {
      if (this.#open) this.#setOpen(false);
      return;
    }
    this.#renderCapsule(model.view);
    if (this.#open) this.#renderCard();
    this.reposition();
  }

  /** One line: news, the state, the title, what it is doing now, the progress. */
  #renderCapsule(view: ConversationView): void {
    const h = this.#h;
    const t = this.#t;
    const ht = this.#ht;
    const model = this.#model!;
    const capsule = this.#capsule;
    const offline = model.offline;
    const open = view.spinoffs.filter((spinoff) => spinoff.state === "open");
    capsule.toggleAttribute("data-drift", open.length > 0 && !view.draft);
    capsule.toggleAttribute("data-empty", view.draft);
    const state = cardState(view, model.summarizing === true);
    const tone = offline || (!view.draft && view.status !== "active") ? "muted" : open.length && !view.draft ? "drift" : "accent";
    const glyph =
      state === "running" || state === "summarizing"
        ? h("span", { class: "dots", attrs: { "aria-hidden": "true" } }, ...Array.from({ length: 9 }, (_, index) => h("i", { attrs: { "data-i": String(index) } })))
        : h("span", { class: "g", text: STATE_GLYPH[state], attrs: { "aria-hidden": "true" } });
    const children: Array<Node | null> = [];
    const tooltip: string[] = [];
    const news = model.alerts ?? [];
    capsule.toggleAttribute("data-alert", news.length > 0);
    if (news.length) {
      const first = news[0]!;
      children.push(h("span", { class: "cap-news" }, h("span", { class: "pix", attrs: { "aria-hidden": "true" } }), h("span", { text: String(news.length) })));
      tooltip.push(news.length === 1 ? t.newsOne(first.number) : t.newsMany(news.length), ...news.map((ref) => `#${ref.number} ${ref.title ?? ""} · ${t.reason(ref.activity?.reason ?? "")}`));
    }
    children.push(h("span", { class: "cap-state", attrs: { "data-state": state, "data-tone": tone, title: ht.state[state] } }, glyph), h("span", { class: "cap-title", text: view.title }));
    const tags = (view.shownTags ?? []).slice(0, 2);
    if (view.draft) {
      children.push(h("span", { class: "cap-label", text: t.draftLabel }));
      tooltip.push(t.labelled(t.draftLabel, view.title), t.noMainline);
    } else {
      const current = view.current?.title ?? view.now?.text;
      if (current) children.push(h("span", { class: "cap-now" }, h("span", { class: "cap-label", text: ht.now }), h("span", { class: "cap-now-text", text: current })));
      if (view.progress.total) children.push(h("span", { class: "cap-count", text: t.progress(view.progress.done, view.progress.total) }));
      tooltip.push(view.title, ht.state[state]);
      if (tags.length) tooltip.push(tags.map((tag) => `#${tag}`).join(" "));
      if (view.current) tooltip.push(t.labelled(t.milestones, view.current.title));
      if (view.now) tooltip.push(t.labelled(t.doing, view.now.text));
      if (open.length) tooltip.push(t.labelled(ht.spinoffs, open[0]!.text));
    }
    if (offline) tooltip.unshift(t.offline);
    children.push(h("span", { class: "cap-caret", text: this.#open ? "▴" : "▾", attrs: { "aria-hidden": "true" } }));
    capsule.replaceChildren(...children.filter((child): child is Node => child !== null));
    capsule.title = tooltip.join("\n");
    capsule.setAttribute("aria-label", t.joinParts(tooltip));
  }

  /** The popover: the hover card's content for the open conversation, and where the overview is. */
  #renderCard(force = false, fromTop = false): void {
    if (!this.#open) return;
    const model = this.#model;
    const view = model?.view;
    if (!model || !view) return;
    this.#session.render(
      view.threadId,
      { kind: "view", view },
      {
        force,
        fromTop,
        label: (title) => this.#t.cardLabel(title),
        ...(model.alerts ? { news: model.alerts } : {}),
        ...(model.summarizing ? { summarizing: true } : {}),
      },
    );
  }
}
