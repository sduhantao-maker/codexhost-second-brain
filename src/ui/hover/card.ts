/**
 * The hover card's content, built from a ConversationView, top to bottom: the title; one mono meta
 * line with the merged state, the progress and the age; the folder the conversation works in (and
 * the computer, for a conversation on another one); a 2 px progress rail; the glance (now, next, last, asked); unseen PR and issue
 * news; spin-offs with their actions; a disclosure row that opens the milestones, the child
 * conversations or the PRs and issues in place, one at a time; and a footer to open a child
 * conversation or summarize again, with at most two tags. See
 * docs/superpowers/specs/2026-11-30-terminal-style-design.md, "The hover card".
 *
 * Pure rendering; the caller owns the card element, its state and its placement. The capsule shows
 * the same content in its popover.
 */
import { formatSize, type AttachmentKind } from "../../core/attachments.js";
import type { ConversationView, MilestoneView, RelatedView, TaskView } from "../../core/conversation-view.js";
import type { ThreadStatus } from "../../core/model.js";
import type { RefView } from "../../core/refs.js";
import type { Builder, Child } from "../dom.js";
import type { CardState, HoverStrings } from "./strings.js";

/** More milestones than this, and the oldest reached ones fold into "N earlier milestones". */
export const MILESTONES_SHOWN = 8;
/** Done tasks of the current milestone shown before the older ones fold away. */
export const DONE_TASKS_SHOWN = 3;
export const CHILDREN_SHOWN = 6;
export const REFS_SHOWN = 3;
/** Pieces of news in the band before the rest go behind "+N". */
export const NEWS_SHOWN = 2;
export const TAGS_SHOWN = 2;

/** What the disclosure row opens, one at a time. */
export type Section = "milestones" | "children" | "refs";
/** Folded lists that unfold on request. */
export type Expandable = "milestones" | "tasks" | "children" | "refs" | "news";
/**
 * Lines that wrap to two at most: the title and the rows of the glance. One still cut after two
 * lines becomes a button that opens it in full in place, and closes it again (fitCard).
 */
export type Clip = "title" | "now" | "next" | "last" | "asked" | "origin" | "parent" | "related";
/** The tags in the footer are left out when less room than this is left for them (about six characters). */
export const TAGS_MIN_WIDTH = 42;

export type CardContent =
  | { kind: "view"; view: ConversationView }
  | { kind: "loading" }
  /** `message` in the card's language; `cause`, the raw one, goes in its tooltip. */
  | { kind: "error"; message: string; cause?: string };

/** Something that went wrong, said in the card's language, and the raw cause for the tooltip. */
export interface Failure {
  message: string;
  cause?: string;
}

/** What a child conversation is opened for: a spin-off already noted, or a new problem. */
export type SpawnTarget = { spinoffId: string; text: string } | { text: string };

/** A file to send along with the new problem; the hover keeps the file itself under this id. */
export interface PendingFile {
  id: string;
  name: string;
  size: number;
  kind: AttachmentKind;
}

/** The card's part for opening child conversations. */
export interface ComposeState {
  /** The field for a new problem is open. */
  open: boolean;
  /** What has been typed in it. */
  text: string;
  /** Photos, videos and other files that go with the new problem. */
  files: PendingFile[];
  /**
   * The button waiting for its confirming second click: "new" or a spin-off's id (opening a child),
   * or `dismiss:<id>` (dismissing a spin-off).
   */
  armed: string | null;
  /** A child conversation is being opened. */
  busy: boolean;
  /** While the files are sent: how far, in percent. */
  uploading?: number;
  /** Why files were left out (too large, too many). */
  notice?: string;
  /**
   * How the last try went; `pending`: codexhost has not answered yet, and the child may still open.
   * `hostId`: the child opened on another computer (its parent's), which opening it names.
   */
  result?: { ok: true; childThreadId: string; title: string; hostId?: string } | ({ ok: false; pending?: true } & Failure);
}

export const COMPOSE_IDLE: ComposeState = { open: false, text: "", files: [], armed: null, busy: false };

export interface CardActions {
  /** Opens another conversation (a child, the parent, a linked one); `hostId` when it is known to be on another computer. */
  open(threadId: string, hostId?: string): void;
  /** Unfolds a folded list. */
  expand(what: Expandable): void;
  /** Opens a section of the disclosure row in place, or closes it when it is the one open. */
  disclose(section: Section): void;
  /** Shows a line cut after two lines in full, or cut again. */
  clip(line: Clip): void;
  /** A PR or issue link was followed. */
  followed(): void;
  /** Opens or closes the field for a new problem. */
  compose(open: boolean): void;
  /** Keeps what is typed in that field. */
  type(text: string): void;
  /** Opens the file picker for photos, videos and other files to send along. */
  attach(): void;
  /** Takes a file off the list. */
  detach(fileId: string): void;
  /** The first click arms the button; a second one opens the child conversation. */
  spawn(target: SpawnTarget, key: string): void;
  /** The spin-off is handled in this conversation after all. */
  keep(spinoffId: string): void;
  /** The first click arms the button; a second one drops the spin-off, which cannot be undone. */
  dismiss(spinoffId: string): void;
  /** The user has seen a PR or issue's GitHub news. */
  seen(refKey: string): void;
  /** Opens the conversation a piece of news came from (news of other conversations, in the capsule). */
  openFrom?(ref: RefView): void;
  /** Asks the model to summarize this conversation again. */
  summarize(): void;
}

export interface CardContext {
  h: Builder;
  t: HoverStrings;
  now: number;
  expanded: ReadonlySet<Expandable>;
  /** The section the disclosure row has open. */
  open?: Section | null;
  /** Lines cut after two lines that the user opened in full. */
  opened?: ReadonlySet<Clip>;
  actions: CardActions;
  compose: ComposeState;
  /** A summary was asked for and has not arrived yet. */
  summarizing?: boolean;
  /** A summary asked for was refused: no model is set for this agent's conversations. */
  summaryRefused?: boolean;
  /** A summary asked for failed for another reason. */
  summaryFailed?: Failure;
  /** A change to a spin-off failed. */
  changeFailed?: Failure;
  /** The conversation is on another computer: a child opens there, and no files can go along. */
  remote?: boolean;
  /** The news the band shows instead of the conversation's own: the capsule's, which has all of it. */
  news?: readonly RefView[];
}

const shortId = (threadId: string) => `#${threadId.slice(0, 8)}`;

/**
 * The one state that matters most of the thread's run state and the mainline's status, in this
 * order: failed (codexhost says the last turn failed; one the user interrupted is no failure),
 * waiting for the user, running, summarizing, done, paused, idle. A thread whose state codexhost
 * does not tell counts as idle.
 */
export function cardState(view: ConversationView, summarizing = false): CardState {
  if (view.threadStatus === "failed") return "failed";
  if (view.threadStatus === "waiting") return "waiting";
  if (view.threadStatus === "running") return "running";
  if (summarizing) return "summarizing";
  if (!view.draft && view.status === "done") return "done";
  if (!view.draft && view.status === "paused") return "paused";
  return "idle";
}

const STATE_GLYPH: Record<Exclude<CardState, "running" | "summarizing">, string> = { failed: "✗", waiting: "◐", done: "✓", paused: "‖", idle: "○", error: "✕" };
const LIVE_GLYPH: Record<ThreadStatus, string> = { running: "●", waiting: "◐", failed: "✗", idle: "○", unknown: "○" };

export function cardNodes(content: CardContent, ctx: CardContext): Node[] {
  const { h, t } = ctx;
  if (content.kind === "loading") return skeleton(ctx);
  if (content.kind === "error")
    return [
      h("div", { class: "head" }, h("div", { class: "meta" }, stateNode("error", ctx))),
      h("div", { class: "note error", title: content.cause, attrs: { role: "alert" }, text: content.message || t.unknownError }),
    ];
  const view = content.view;
  return [
    head(view, ctx),
    rail(view, ctx),
    glance(view, ctx),
    band(view, ctx),
    spinoffs(view, ctx),
    disclosure(view, ctx),
    section(view, ctx),
    compose(ctx),
    footer(view, ctx),
  ].filter((node): node is HTMLElement => node !== null);
}

// ---------------------------------------------------------------------------------------------
// While the view loads: the same rows at the same heights, so nothing moves when it arrives.

function skeleton(ctx: CardContext): Node[] {
  const { h, t } = ctx;
  const bone = (width: number) => {
    const node = h("span", { class: "bone" });
    node.style.width = `${width}%`;
    return node;
  };
  const row = (width: number) => [h("dt", null, bone(100)), h("dd", null, bone(width))];
  return [
    h("div", { class: "head skeleton", attrs: { "aria-hidden": "true" } }, h("div", { class: "title" }, bone(64)), h("div", { class: "meta" }, bone(40))),
    h("div", { class: "rail", attrs: { "aria-hidden": "true" } }),
    h("dl", { class: "glance skeleton", attrs: { "aria-hidden": "true" } }, ...[52, 38, 46, 72].flatMap(row)),
    h("div", { class: "more-row skeleton", attrs: { "aria-hidden": "true" } }, bone(68)),
    h("div", { class: "foot skeleton", attrs: { "aria-hidden": "true" } }, bone(36)),
    h("div", { class: "sr-only", text: t.loading }),
  ];
}

// ---------------------------------------------------------------------------------------------
// Title, meta line, rail

function stateNode(state: CardState, ctx: CardContext): HTMLElement {
  const { h, t } = ctx;
  const mark =
    state === "running" || state === "summarizing"
      ? h("span", { class: "dots", attrs: { "aria-hidden": "true" } }, ...Array.from({ length: 9 }, (_, index) => h("i", { attrs: { "data-i": String(index) } })))
      : h("span", { class: "g", text: STATE_GLYPH[state], attrs: { "aria-hidden": "true" } });
  return h("span", { class: "state", attrs: { "data-state": state } }, mark, h("span", { class: "word", text: t.state[state] }));
}

const sep = (ctx: CardContext) => ctx.h("span", { class: "sep", text: "·", attrs: { "aria-hidden": "true" } });

function head(view: ConversationView, ctx: CardContext): HTMLElement {
  const { h, t, now } = ctx;
  const meta: Child[] = [stateNode(cardState(view, ctx.summarizing), ctx)];
  const { done, total } = view.progress;
  if (total > 0) meta.push(sep(ctx), h("span", { class: "progress", text: `${done}/${total}`, title: t.progress(done, total) }));
  if (view.draft) meta.push(sep(ctx), h("span", { class: "draft", text: t.draft }));
  const at = view.updatedAt ?? (view.draft ? view.lastPrompt?.at : undefined);
  if (at) meta.push(sep(ctx), h("span", { class: "when", text: t.time(at, now), title: t.date(at) }));
  return h(
    "div",
    { class: "head" },
    // Two lines at most; a longer title opens in full in place (fitCard), never in a tooltip over the card.
    h("div", { class: "title" }, clipped(ctx, "title", t.titleLabel, [h("span", { class: "title-text", text: view.title })])),
    h("div", { class: "meta" }, ...meta),
    // The folder it works in, as the sidebar groups it: a row in the Recent list does not say.
    view.workspace
      ? h("div", { class: "folder", title: t.folder(view.workspace) }, h("span", { class: "folder-label", text: t.folderLabel }), h("span", { class: "folder-text", text: view.workspace }))
      : null,
    view.host
      ? h("div", { class: "host", attrs: { "data-state": view.host.state } }, h("span", { class: "host-text", text: t.host(view.host.name, view.host.state) }))
      : null,
  );
}

function rail(view: ConversationView, ctx: CardContext): HTMLElement | null {
  const { done, total } = view.progress;
  if (!(total > 0)) return null;
  const fill = ctx.h("b");
  fill.style.width = `${Math.round((Math.min(done, total) / total) * 100)}%`;
  return ctx.h("div", { class: "rail", attrs: { "aria-hidden": "true" } }, fill);
}

// ---------------------------------------------------------------------------------------------
// The glance

/** The reached milestone reached last: by its time, else the last in the list. */
function lastReached(milestones: readonly MilestoneView[]): MilestoneView | undefined {
  const done = milestones.filter((milestone) => milestone.state === "done");
  return done.reduce<MilestoneView | undefined>((best, item) => (!best || (item.doneAt ?? 0) >= (best.doneAt ?? 0) ? item : best), undefined);
}

/**
 * A line that wraps to two at most. Opened in full, it is the button that cuts it again; otherwise
 * plain text, which fitCard turns into the button that opens it once it measures it cut.
 */
function clipped(ctx: CardContext, line: Clip, label: string, content: Child[]): HTMLElement {
  const { h, t } = ctx;
  const text = h("span", { class: "clip-text", attrs: { "data-clamp": line, "data-label": label } }, ...content);
  if (!ctx.opened?.has(line)) return text;
  text.classList.add("open");
  return h(
    "button",
    {
      class: "clip",
      attrs: { type: "button", "aria-expanded": "true", "data-clip": line, "aria-label": t.clipName(label, text.textContent ?? "", true) },
      on: { click: () => ctx.actions.clip(line) },
    },
    text,
  );
}

function glance(view: ConversationView, ctx: CardContext): HTMLElement | null {
  const { h, t, now } = ctx;
  const rows: Array<[role: Clip, label: string, value: Child[]]> = [];
  const asked = view.lastPrompt?.text.trim();
  if (view.draft) {
    const first = view.firstPrompt?.trim();
    if (first) rows.push(["origin", t.origin, [clipped(ctx, "origin", t.origin, [first])]]);
    if (asked && asked !== first) rows.push(["asked", t.asked, [clipped(ctx, "asked", t.asked, [asked])]]);
  } else {
    const current = view.current ?? view.milestones.find((milestone) => milestone.state === "current");
    const doing = view.now?.text.trim();
    // The current thing in the highlight, bold; a task after it in the text colour.
    if (current) rows.push(["now", t.now, [clipped(ctx, "now", t.now, [h("b", { class: "now-title", text: current.title }), doing ? h("span", { class: "now-task", text: doing }) : null])]]);
    else if (doing) rows.push(["now", t.now, [clipped(ctx, "now", t.now, [h("b", { class: "now-title", text: doing })])]]);
    const next = view.milestones.find((milestone) => milestone.state === "planned");
    if (next) rows.push(["next", t.next, [clipped(ctx, "next", t.next, [next.title])]]);
    const last = lastReached(view.milestones);
    if (last)
      rows.push(["last", t.last, [clipped(ctx, "last", t.last, [last.title, last.doneAt ? h("span", { class: "t", text: t.ago(last.doneAt, now), title: t.date(last.doneAt) }) : null])]]);
    if (asked) rows.push(["asked", t.asked, [clipped(ctx, "asked", t.asked, [asked])]]);
  }
  if (view.parent) rows.push(["parent", t.from, relation(view.parent, "parent", t.from, ctx)]);
  if (view.related) rows.push(["related", t.related, relation(view.related, "related", t.related, ctx)]);
  if (!rows.length) return null;
  return h(
    "dl",
    { class: "glance" },
    ...rows.flatMap(([role, label, value]) => [h("dt", { text: label, attrs: { "data-role": role } }), h("dd", { attrs: { "data-role": role } }, ...value)]),
  );
}

/**
 * The parent or a linked conversation: a way over to it, its title on two lines at most. A title
 * still cut gets a small button beside it that shows it in full (fitCard): the row itself opens the
 * conversation.
 */
function relation(other: RelatedView, role: "parent" | "related", label: string, ctx: CardContext): Child[] {
  const { h, t } = ctx;
  const open = ctx.opened?.has(role) === true;
  const title = h("span", { class: `rel-title clip-text${open ? " open" : ""}`, text: other.title, attrs: open ? { "data-label": label } : { "data-clamp": role, "data-label": label } });
  return [
    h(
      "button",
      {
        class: "rel",
        attrs: { type: "button", "data-role": role, "data-thread": other.threadId, "aria-label": t.open(other.title) },
        on: { click: () => ctx.actions.open(other.threadId, other.hostId) },
      },
      // The glyph's word on hover: a state is never told by colour alone.
      h("span", { class: "g", text: LIVE_GLYPH[other.threadStatus], title: t.live[other.threadStatus], attrs: { "data-status": other.threadStatus, "aria-hidden": "true" } }),
      title,
    ),
    open ? clipMore(ctx, role, label, other.title, true) : null,
  ];
}

/** The small button beside a cut title of a row that does something else when selected (opens a conversation). */
function clipMore(ctx: Pick<CardContext, "h" | "t" | "actions">, line: Clip, label: string, text: string, open: boolean): HTMLElement {
  const { h, t } = ctx;
  return h("button", {
    class: "clip-more",
    text: open ? "▴" : "…",
    attrs: { type: "button", "aria-expanded": String(open), "data-clip": line, "aria-label": t.clipName(label, text, open) },
    on: { click: () => ctx.actions.clip(line) },
  });
}

/**
 * After the card is laid out: each line cut after two lines becomes the button that opens it in
 * full in place; the footer's tags, when cut, carry their whole list in a tooltip (below the card,
 * over none of its lines), and are left out where less than about six characters would fit. Does
 * nothing where nothing is laid out (a card not on screen).
 */
export function fitCard(card: HTMLElement, ctx: Pick<CardContext, "h" | "t" | "actions">): void {
  const { h, t } = ctx;
  for (const text of [...card.querySelectorAll<HTMLElement>("[data-clamp]")]) {
    if (!(text.clientHeight > 0) || text.scrollHeight <= text.clientHeight + 1) continue;
    const line = text.dataset.clamp as Clip;
    const label = text.dataset.label ?? "";
    text.removeAttribute("data-clamp");
    if (text.classList.contains("rel-title")) {
      text.closest("button.rel")?.after(clipMore(ctx, line, label, text.textContent ?? "", false));
      continue;
    }
    const button = h("button", {
      class: "clip",
      attrs: { type: "button", "aria-expanded": "false", "data-clip": line, "aria-label": t.clipName(label, text.textContent ?? "", false) },
      on: { click: () => ctx.actions.clip(line) },
    });
    text.replaceWith(button);
    button.append(text);
  }
  const tags = card.querySelector<HTMLElement>(".foot .tags");
  const foot = tags?.parentElement;
  if (!tags || !foot || !(foot.clientWidth > 0)) return;
  tags.hidden = false;
  tags.removeAttribute("title");
  // Cut, they show their whole list on hover; cut to less than about six characters, they leave.
  // Tags that fit in full stay, however short.
  if (tags.scrollWidth <= tags.clientWidth + 1) return;
  if (tags.clientWidth < TAGS_MIN_WIDTH) tags.hidden = true;
  else tags.title = tags.dataset.full ?? tags.textContent ?? "";
}

// ---------------------------------------------------------------------------------------------
// News and spin-offs

/** Unseen GitHub news about the PRs and issues this conversation started: the two newest, then "+N". */
function band(view: ConversationView, ctx: CardContext): HTMLElement | null {
  const { h, t } = ctx;
  const fresh = (ctx.news ?? view.refs).filter((ref) => ref.activity?.unseen).sort((a, b) => (b.activity?.at ?? 0) - (a.activity?.at ?? 0));
  if (!fresh.length) return null;
  const shown = ctx.expanded.has("news") ? fresh : fresh.slice(0, NEWS_SHOWN);
  const rest = fresh.length - shown.length;
  return h(
    "div",
    { class: "news", attrs: { "data-section": "news", role: "group", "aria-label": t.news } },
    ...shown.map((ref) => newsRow(ref, view, ctx)),
    rest > 0
      ? h("button", {
          class: "more news-more",
          text: `+${rest}`,
          title: t.moreNews(rest),
          attrs: { type: "button", "data-expand": "news", "aria-label": t.moreNews(rest) },
          on: { click: () => ctx.actions.expand("news") },
        })
      : null,
  );
}

function newsRow(ref: RefView, view: ConversationView, ctx: CardContext): HTMLElement {
  const { h, t, now } = ctx;
  const activity = ref.activity!;
  const origin = ref.origin;
  const elsewhere = origin && origin.threadId !== view.threadId ? origin : undefined;
  const href = /^https:\/\//iu.test(ref.url) ? ref.url : undefined;
  const about = [`${t.kind[ref.kind] ?? ref.kind} #${ref.number}${ref.title ? ` ${ref.title}` : ""}`, ref.repo, ...(elsewhere ? [t.fromConversation(elsewhere.title ?? shortId(elsewhere.threadId), elsewhere.turn)] : [])].join("\n");
  return h(
    "div",
    { class: "news-row", title: about, attrs: { "data-ref": ref.key } },
    h("span", { class: "pix", attrs: { "aria-hidden": "true" } }),
    h("a", {
      class: "news-ref",
      text: `#${ref.number}`,
      title: href ?? ref.url,
      attrs: {
        href,
        target: href ? "_blank" : undefined,
        rel: "noopener noreferrer",
        "data-ref": ref.key,
        "aria-label": `${t.kind[ref.kind] ?? ref.kind} #${ref.number}${ref.title ? ` ${ref.title}` : ""}`,
      },
      on: {
        click: () => {
          ctx.actions.seen(ref.key);
          ctx.actions.followed();
        },
      },
    }),
    h("span", { class: "news-what", text: t.reason(activity.reason) }),
    h("span", { class: "news-age", text: t.ago(activity.at, now), title: t.date(activity.at) }),
    elsewhere && ctx.actions.openFrom
      ? h("button", { class: "btn small", text: t.openConversation, attrs: { type: "button", "data-open-from": elsewhere.threadId }, on: { click: () => ctx.actions.openFrom!(ref) } })
      : null,
    h("button", { class: "btn small seen", text: t.seen, attrs: { type: "button" }, on: { click: () => ctx.actions.seen(ref.key) } }),
  );
}

/** Problems noted while working that are not opened yet: a child conversation, handled here, or dropped. */
function spinoffs(view: ConversationView, ctx: CardContext): HTMLElement | null {
  const { h, t } = ctx;
  const open = view.spinoffs.filter((spinoff) => spinoff.state === "open");
  if (!open.length) return null;
  return h(
    "div",
    { class: "spinoffs", attrs: { "data-section": "spinoffs" } },
    ...open.map((spinoff) =>
      h(
        "div",
        { class: "spinoff", attrs: { "data-spinoff": spinoff.id } },
        h(
          "div",
          { class: "spinoff-line" },
          h("span", { class: "g", text: "↳", attrs: { "aria-hidden": "true" } }),
          h("span", { class: "spinoff-label", text: t.spinoffs }),
          h("span", { class: "spinoff-text", text: spinoff.text }),
        ),
        h(
          "div",
          { class: "spinoff-actions" },
          spawnButton(ctx, spinoff.id, () => ({ spinoffId: spinoff.id, text: spinoff.text })),
          h("button", { class: "btn small keep", text: t.keepHere, attrs: { type: "button", disabled: ctx.compose.busy ? "" : undefined }, on: { click: () => ctx.actions.keep(spinoff.id) } }),
          dismissButton(ctx, spinoff.id),
        ),
      ),
    ),
  );
}

/** A button that asks for a second click before it opens a child conversation. */
function spawnButton(ctx: CardContext, key: string, target: () => SpawnTarget | null): HTMLElement {
  const { h, t } = ctx;
  const { armed, busy } = ctx.compose;
  const mine = armed === key;
  const uploading = ctx.compose.uploading;
  return h("button", {
    class: `btn small spawn${mine ? " armed" : ""}`,
    text: mine && busy ? (uploading !== undefined ? t.uploading(uploading) : t.spawning) : mine ? t.confirm : t.spawnChild,
    attrs: { type: "button", "data-spawn": key, "data-confirm": mine && !busy ? "" : undefined, disabled: busy ? "" : undefined },
    on: {
      click: () => {
        const what = target();
        if (what) ctx.actions.spawn(what, key);
      },
    },
  });
}

/** "Dismiss": dropping a spin-off cannot be undone, so it takes a second click within three seconds. */
function dismissButton(ctx: CardContext, spinoffId: string): HTMLElement {
  const { h, t } = ctx;
  const mine = ctx.compose.armed === `dismiss:${spinoffId}`;
  return h("button", {
    class: `btn small dismiss${mine ? " armed" : ""}`,
    text: mine ? t.confirm : t.dismiss,
    attrs: { type: "button", "data-dismiss": spinoffId, "data-confirm": mine ? "" : undefined, disabled: ctx.compose.busy ? "" : undefined },
    on: { click: () => ctx.actions.dismiss(spinoffId) },
  });
}

// ---------------------------------------------------------------------------------------------
// The disclosure row and the section it opens

/** Whether a PR or issue has GitHub news the user has not seen. */
const unseen = (ref: RefView) => ref.activity?.unseen === true;

function disclosure(view: ConversationView, ctx: CardContext): HTMLElement | null {
  const { h, t } = ctx;
  const items: Array<[Section, string, string, boolean]> = [];
  if (view.milestones.length || (!view.draft && view.now)) items.push(["milestones", t.milestones, view.progress.total > 0 ? `${view.progress.done}/${view.progress.total}` : "", false]);
  if (view.children.length) items.push(["children", t.childrenShort, String(view.children.length), false]);
  // "PR/Issue N" lights up, the news square before it, while any of them has news not seen yet.
  if (view.refs.length) items.push(["refs", t.refsShort, String(view.refs.length), view.refs.some(unseen)]);
  if (!items.length) return null;
  return h(
    "div",
    { class: "more-row" },
    ...items.map(([section, label, count, news]) => {
      const open = ctx.open === section;
      return h(
        "button",
        {
          class: "disclose",
          attrs: { type: "button", "data-disclose": section, "aria-expanded": String(open), "aria-controls": `sb-${section}`, "data-news": news ? "" : undefined },
          on: { click: () => ctx.actions.disclose(section) },
        },
        h("span", { class: "g", text: open ? "▾" : "▸", attrs: { "aria-hidden": "true" } }),
        news ? h("span", { class: "pix", attrs: { "aria-hidden": "true" } }) : null,
        h("span", { class: "label", text: label }),
        count ? h("b", { class: "count", text: count }) : null,
        news ? h("span", { class: "sr-only", text: t.hasNews }) : null,
      );
    }),
  );
}

function section(view: ConversationView, ctx: CardContext): HTMLElement | null {
  if (ctx.open === "milestones") return timeline(view, ctx);
  if (ctx.open === "children") return children(view, ctx);
  if (ctx.open === "refs") return refs(view, ctx);
  return null;
}

function region(ctx: CardContext, role: Section, label: string, ...children: Child[]): HTMLElement {
  return ctx.h("section", { class: "section", attrs: { "data-section": role, id: `sb-${role}`, role: "region", "aria-label": label } }, ...children);
}

function moreButton(ctx: CardContext, text: string, what: Expandable): HTMLElement {
  return ctx.h("button", {
    class: "more",
    text,
    attrs: { type: "button", "data-expand": what },
    on: { click: () => ctx.actions.expand(what) },
  });
}

/** Milestones: ✓ reached, ● current with its tasks, ○ planned; past eight, the oldest reached fold away. */
function timeline(view: ConversationView, ctx: CardContext): HTMLElement | null {
  const { h, t } = ctx;
  const milestones = view.milestones;
  if (!milestones.length) {
    if (view.draft || !view.now) return null;
    return region(ctx, "milestones", t.milestones, h("ul", { class: "tasks" }, taskRow({ id: "now", text: view.now.text, done: false, at: view.now.at }, true, ctx)));
  }
  // Fold the oldest of the reached milestones that lead the list, so the current one stays in sight.
  let leading = 0;
  while (leading < milestones.length && milestones[leading]?.state === "done") leading += 1;
  const over = Math.min(leading, milestones.length - MILESTONES_SHOWN);
  const folded = !ctx.expanded.has("milestones") && over > 1 ? over : 0;
  return region(
    ctx,
    "milestones",
    t.milestones,
    folded ? moreButton(ctx, t.earlierMilestones(folded), "milestones") : null,
    h("ol", { class: "tree" }, ...milestones.slice(folded).map((milestone) => milestoneRow(milestone, view, ctx))),
  );
}

function milestoneRow(milestone: MilestoneView, view: ConversationView, ctx: CardContext): HTMLElement {
  const { h, t } = ctx;
  const mark = milestone.state === "done" ? "✓" : milestone.state === "current" ? "●" : "○";
  // Times only on hover: the list stays one column of words.
  const when = milestone.state === "done" && milestone.doneAt ? t.reachedAt(t.date(milestone.doneAt)) : undefined;
  return h(
    "li",
    { class: "ms", title: when, attrs: { "data-state": milestone.state, "data-id": milestone.id } },
    h("span", { class: "mark", text: mark, attrs: { "aria-hidden": "true" } }),
    h("div", { class: "ms-body" }, h("span", { class: "ms-title", text: milestone.title }), milestone.state === "current" ? tasksOf(milestone, view, ctx) : null),
  );
}

/** Tasks of the current milestone: ✓ done, ▸ the one in progress, ↳ carried by a child conversation, ○ open. */
function tasksOf(milestone: MilestoneView, view: ConversationView, ctx: CardContext): HTMLElement | null {
  const tasks = Array.isArray(milestone.tasks) ? milestone.tasks : [];
  const nowText = view.now?.text.trim();
  const nowIndex = nowText ? tasks.findIndex((task) => !task.done && task.text.trim() === nowText) : -1;
  const doneCount = tasks.filter((task) => task.done).length;
  const folded = !ctx.expanded.has("tasks") && doneCount > DONE_TASKS_SHOWN + 1 ? doneCount - DONE_TASKS_SHOWN : 0;
  const rows: Child[] = [];
  let skipped = 0;
  tasks.forEach((task, index) => {
    if (task.done && skipped < folded) {
      skipped += 1;
      return;
    }
    rows.push(taskRow(task, index === nowIndex, ctx));
  });
  // "Doing" belongs to the current milestone even when no task has its words.
  if (view.now && nowIndex < 0) rows.push(taskRow({ id: "now", text: view.now.text, done: false, at: view.now.at }, true, ctx));
  if (!rows.length) return null;
  const list = ctx.h("ul", { class: "tasks" }, ...rows);
  return folded ? ctx.h("div", null, moreButton(ctx, ctx.t.earlierTasks(folded), "tasks"), list) : list;
}

function taskRow(task: TaskView, isNow: boolean, ctx: CardContext): HTMLElement {
  const { h, t } = ctx;
  const kind = task.done ? "done" : isNow ? "now" : task.threadId ? "child" : "open";
  const mark = { done: "✓", now: "▸", child: "↳", open: "○" }[kind];
  const childId = task.threadId;
  const childTitle = childId ? (task.threadTitle ?? shortId(childId)) : undefined;
  return h(
    "li",
    { class: "task", attrs: { "data-kind": kind, "data-id": task.id } },
    h("span", { class: "mark", text: mark, attrs: { "aria-hidden": "true" } }),
    h(
      "div",
      { class: "task-body" },
      h("span", { class: "task-text", text: task.text }),
      // The ▸ says it on screen; screen readers hear it in words.
      isNow ? h("span", { class: "now-label sr-only", text: t.doing }) : null,
      childId && childTitle
        ? h("button", {
            class: "task-child",
            text: t.inChild(childTitle),
            title: t.open(childTitle),
            attrs: { type: "button", "data-thread": childId },
            on: { click: () => ctx.actions.open(childId) },
          })
        : null,
    ),
  );
}

/** Child conversations: state, title and the milestone each is at. */
function children(view: ConversationView, ctx: CardContext): HTMLElement | null {
  const { h, t } = ctx;
  if (!view.children.length) return null;
  const shown = ctx.expanded.has("children") ? view.children : view.children.slice(0, CHILDREN_SHOWN);
  const rest = view.children.length - shown.length;
  return region(
    ctx,
    "children",
    t.children(view.children.length),
    ...shown.map((child) => {
      const meta = [child.current, child.progress?.total ? `${child.progress.done}/${child.progress.total}` : null, child.draft ? t.draft : null].filter(Boolean).join(" · ");
      return h(
        "button",
        {
          class: "child",
          attrs: { type: "button", "data-thread": child.threadId, "aria-label": [t.open(child.title), t.live[child.threadStatus], meta].filter(Boolean).join(" · ") },
          on: { click: () => ctx.actions.open(child.threadId, child.hostId) },
        },
        h("span", { class: "g", text: LIVE_GLYPH[child.threadStatus], title: t.live[child.threadStatus], attrs: { "data-status": child.threadStatus, "aria-hidden": "true" } }),
        h("span", { class: "child-body" }, h("span", { class: "child-title", text: child.title }), meta ? h("span", { class: "child-meta", text: meta }) : null),
      );
    }),
    rest > 0 ? moreButton(ctx, t.moreChildren(rest), "children") : null,
  );
}

/** PRs and issues: those with news first, then number, title and state; three at first, the rest on request. */
function refs(view: ConversationView, ctx: CardContext): HTMLElement | null {
  const { t } = ctx;
  if (!view.refs.length) return null;
  const ordered = [...view.refs.filter(unseen), ...view.refs.filter((ref) => !unseen(ref))];
  const shown = ctx.expanded.has("refs") ? ordered : ordered.slice(0, Math.max(REFS_SHOWN, ordered.filter(unseen).length));
  const rest = ordered.length - shown.length;
  return region(ctx, "refs", t.refs, ...shown.map((ref) => refRow(ref, ctx)), rest > 0 ? moreButton(ctx, t.moreRefs(rest), "refs") : null);
}

/**
 * One PR or issue: a link out with its number, title and state; with unseen news, a second line
 * with the news square, what happened, how long ago and "Got it".
 */
function refRow(ref: RefView, ctx: CardContext): HTMLElement {
  const { h, t, now } = ctx;
  const state = ref.state ?? "unknown";
  // Only web links leave the card; anything else stays inert text.
  const href = /^https:\/\//iu.test(ref.url) ? ref.url : undefined;
  const news = unseen(ref) ? ref.activity! : undefined;
  return h(
    "div",
    { class: "ref", attrs: { "data-ref": ref.key, "data-news": news ? "" : undefined } },
    h(
      "a",
      {
        class: "ref-link",
        attrs: { href, target: href ? "_blank" : undefined, rel: "noopener noreferrer", "data-ref": ref.key },
        on: {
          click: () => {
            if (news) ctx.actions.seen(ref.key);
            ctx.actions.followed();
          },
        },
      },
      h("span", { class: "ref-number", text: `${t.kind[ref.kind] ?? ref.kind} #${ref.number}` }),
      h("span", { class: "ref-title", text: ref.title ?? ref.repo }),
      h("span", { class: "ref-state", text: t.refState[state] ?? state, attrs: { "data-state": state } }),
    ),
    news
      ? h(
          "div",
          { class: "ref-news" },
          h("span", { class: "pix", attrs: { "aria-hidden": "true" } }),
          h("span", { class: "ref-what", text: t.reason(news.reason) }),
          h("span", { class: "ref-age", text: t.ago(news.at, now), title: t.date(news.at) }),
          h("button", { class: "btn small seen", text: t.seen, attrs: { type: "button", "data-seen": ref.key }, on: { click: () => ctx.actions.seen(ref.key) } }),
        )
      : null,
  );
}

// ---------------------------------------------------------------------------------------------
// Opening a child conversation, and what the card says about its own actions

/** A line that says what went wrong in the card's language, with the raw cause in its tooltip. */
function alert(ctx: CardContext, className: string, failure: Failure, text = failure.message): HTMLElement {
  return ctx.h("div", { class: `compose-result ${className}`.trim(), title: failure.cause, attrs: { role: "alert" }, text });
}

/**
 * The field for a new problem, with photos, videos or other files to send along, opened as a child
 * after a confirming click; and above it how the last try went. (Screen readers hear when a button
 * waits for that click, and that a child is still opening, from a status line outside the card,
 * which is rebuilt all the time.)
 */
function compose(ctx: CardContext): HTMLElement | null {
  const { h, t } = ctx;
  const state = ctx.compose;
  const notes: Child[] = [];
  const result = state.result;
  if (result?.ok)
    notes.push(
      h(
        "div",
        { class: "compose-result", attrs: { "data-ok": "" } },
        h("span", { text: t.spawned(result.title) }),
        h("button", { class: "btn small", text: t.openIt, attrs: { type: "button" }, on: { click: () => ctx.actions.open(result.childThreadId, result.hostId) } }),
      ),
    );
  else if (result?.pending) notes.push(h("div", { class: "compose-result", attrs: { "data-pending": "" }, text: result.message }));
  else if (result) notes.push(alert(ctx, "", result, t.spawnFailed(result.message)));
  if (ctx.summaryRefused) notes.push(alert(ctx, "summary-refused", { message: t.noSummarizer }));
  if (ctx.summaryFailed) notes.push(alert(ctx, "summary-refused", ctx.summaryFailed));
  if (ctx.changeFailed) notes.push(alert(ctx, "change-failed", ctx.changeFailed));
  if (!state.open) return notes.length ? h("div", { class: "compose" }, ...notes) : null;
  const input = h("input", {
    class: "compose-input",
    attrs: { type: "text", placeholder: t.newChildHint, "aria-label": t.newChildHint, maxlength: "200", disabled: state.busy ? "" : undefined },
  });
  input.value = state.text;
  input.addEventListener("input", () => ctx.actions.type(input.value));
  input.addEventListener("keydown", (event) => {
    if (event.isComposing || event.key !== "Enter") return;
    event.preventDefault();
    const text = input.value.trim();
    if (text) ctx.actions.spawn({ text }, "new");
  });
  // A child of a conversation on another computer opens there, where files kept here cannot be read: none is offered.
  const attach = ctx.remote
    ? null
    : h("button", {
        class: "btn small attach",
        text: t.attachShort,
        attrs: { type: "button", "aria-label": t.attach, disabled: state.busy ? "" : undefined },
        on: { click: () => ctx.actions.attach() },
      });
  const notice = state.notice ?? (ctx.remote ? t.remoteFiles : undefined);
  return h(
    "div",
    { class: "compose", attrs: { "data-open": "", "data-remote": ctx.remote ? "" : undefined } },
    ...notes,
    h("div", { class: "compose-field" }, input, attach),
    state.files.length ? h("ul", { class: "attachments" }, ...state.files.map((file) => attachmentRow(file, ctx))) : null,
    notice ? h("div", { class: "compose-notice", attrs: { role: "status" }, text: notice }) : null,
    h(
      "div",
      { class: "compose-buttons" },
      spawnButton(ctx, "new", () => {
        const text = input.value.trim();
        return text ? { text } : null;
      }),
      h("button", { class: "btn small", text: t.cancel, attrs: { type: "button", disabled: state.busy ? "" : undefined }, on: { click: () => ctx.actions.compose(false) } }),
    ),
  );
}

/** One file going with the new problem: what it is, its name and size, and a way to take it off. */
function attachmentRow(file: PendingFile, ctx: CardContext): HTMLElement {
  const { h, t } = ctx;
  return h(
    "li",
    { class: "attachment", title: file.name, attrs: { "data-kind": file.kind, "data-file": file.id } },
    h("span", { class: "attachment-icon", text: t.fileKind[file.kind] }),
    h("span", { class: "attachment-name", text: file.name }),
    h("span", { class: "attachment-size", text: formatSize(file.size) }),
    h("button", {
      class: "attachment-remove",
      text: "×",
      title: t.detach(file.name),
      attrs: { type: "button", "aria-label": t.detach(file.name), disabled: ctx.compose.busy ? "" : undefined },
      on: { click: () => ctx.actions.detach(file.id) },
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// The footer

/**
 * "+ Child" and "↻ Summarize", each on one line at every width, then the tags in what room is left
 * on the same line: cut as a whole with an ellipsis (fitCard gives them their tooltip then), left
 * out where about six characters would not fit.
 */
function footer(view: ConversationView, ctx: CardContext): HTMLElement {
  const { h, t, now } = ctx;
  // The folder line already names the folder; a tag that only says it again is left out.
  const folder = view.workspace?.toLowerCase();
  const tags = (view.shownTags ?? []).filter((tag) => tag.toLowerCase() !== folder).slice(0, TAGS_SHOWN);
  const last = view.summary ? `${t.summarized(t.time(view.summary.at, now))} · ${view.summary.model}` : undefined;
  const tip = [view.draft ? t.summarizeNow : t.resummarize, ...(last ? [last] : [])].join("\n");
  const list = tags.map((tag) => `#${tag}`).join(" ");
  return h(
    "div",
    { class: "foot" },
    h("button", {
      class: "link compose-open",
      text: t.newChild,
      attrs: { type: "button", "aria-expanded": String(ctx.compose.open) },
      on: { click: () => ctx.actions.compose(!ctx.compose.open) },
    }),
    h("button", {
      class: "link resummarize",
      text: ctx.summarizing ? t.summarizing : t.summarize,
      title: tip,
      attrs: { type: "button", disabled: ctx.summarizing ? "" : undefined },
      on: { click: () => ctx.actions.summarize() },
    }),
    tags.length ? h("span", { class: "tags", attrs: { "data-full": list } }, ...tags.map((tag) => h("span", { class: "tag", text: `#${tag}` }))) : null,
  );
}
