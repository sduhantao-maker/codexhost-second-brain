/**
 * One card's state and what the user does on it, for the sidebar hover card and the capsule's
 * popover alike: the section the disclosure row has open (remembered per conversation while the
 * card stays on screen), folded lists, the latest request in full, opening a child conversation
 * (with files sent along, after a confirming click), summarizing, marking news seen and handling
 * spin-offs. It draws the card's content with cardNodes; where the card goes, and when it shows or
 * closes, is up to its host.
 */
import { ATTACH_MAX_FILE_BYTES, ATTACH_MAX_FILES, ATTACH_MAX_TOTAL_BYTES, attachmentKind, formatSize } from "../../core/attachments.js";
import type { ConversationView } from "../../core/conversation-view.js";
import { cleanText, isErrorCode, type Locale } from "../../core/model.js";
import type { RefView } from "../../core/refs.js";
import { errorCodeOf, type MutateV2Params } from "../../core/rpc.js";
import { builder, type Builder } from "../dom.js";
import { errorDetail, strings } from "../i18n.js";
import { cardNodes, COMPOSE_IDLE, fitCard, type CardActions, type CardContent, type Clip, type ComposeState, type Expandable, type Failure, type PendingFile, type Section, type SpawnTarget } from "./card.js";
import { hoverLocale, hoverStrings, type HoverStrings } from "./strings.js";
import { uploadFile } from "./upload.js";

/** How long a button that asks for a confirming second click waits for it. */
export const CONFIRM_MS = 3000;
/** After the window has the focus back from the file picker, this long for its answer. */
const PICKER_GRACE_MS = 1000;
/** A summary asked for counts as under way this long at most. */
const SUMMARY_WAIT_MS = 3 * 60_000;
/** The raw cause in a tooltip: its first line, cut at this many characters. */
const CAUSE_LENGTH = 300;

/** An error whose message is in the card's language already (the card's own words). */
export class Said extends Error {}

/**
 * What went wrong, in the card's language: an error the backend names by its code in the capsule's
 * words (a missing conversation in the card's own), any other in plain words; and the raw cause,
 * the first line of the message, for a tooltip.
 */
export function describeError(error: unknown, t: HoverStrings): Failure {
  if (error instanceof Said) return { message: error.message };
  const code = errorCodeOf(error);
  const message = error instanceof Error ? error.message : String(error);
  const line = Array.from(errorDetail(message).split("\n")[0]?.trim() ?? "");
  const cause = line.length > CAUSE_LENGTH ? `${line.slice(0, CAUSE_LENGTH - 1).join("")}…` : line.join("");
  const withCause = cause ? { cause } : {};
  if (code === "NO_THREAD") return { message: t.noThread, ...withCause };
  if (isErrorCode(code)) return { message: strings(t.locale).error(code, message), ...withCause };
  return { message: t.unknownError, ...withCause };
}

/** The upload stopped because the card closed. */
class Stopped extends Error {}

/** A pasted picture is called "image.png"; several in one go need names apart. */
function pastedName(file: File, next: () => number): string {
  const pasted = /^image\.(png|jpe?g|gif|webp|bmp|tiff?)$/iu.exec(file.name);
  if (file.name && !pasted) return file.name;
  const extension = pasted?.[1] ?? (file.type.startsWith("image/") ? file.type.slice(6).replace("jpeg", "jpg") : "bin");
  return `pasted-${next()}.${extension}`;
}

/** What the card asks of the surface it is on. */
export interface SessionHost {
  readonly doc: Document;
  /** The card's language; the page's when none is given. */
  readonly locale?: Locale;
  invoke(method: string, params?: unknown): Promise<unknown>;
  refresh(): unknown;
  /** Applies an edit (it names the conversation's host) and refreshes. */
  mutate(params: MutateV2Params): Promise<unknown>;
  /** The `hostId` a call names this conversation's remote host by; nothing for a local conversation. */
  onHost(threadId: string): { hostId?: string };
  /** Opens another conversation; the host closes the card. */
  open(threadId: string, hostId?: string): void;
  /** Opens the conversation a piece of news came from (the capsule, which shows all news). */
  openFrom?(ref: RefView): void;
  /** A link out of the card was followed. */
  followed(): void;
  /** Draws the card again (`force`: also while the user types in it). */
  redraw(force: boolean): void;
  /** Files are dragged over the card: it stays. */
  keep(): void;
  /** Opening a child conversation ended (opened, failed or still pending): the host may let the card go. */
  settled(): void;
}

export interface RenderOptions {
  /** Start at the top of the card's content, not where it was scrolled to. */
  fromTop?: boolean;
  /** Draw even while the user types in the card. */
  force?: boolean;
  /** The card's accessible name for a conversation of this title. */
  label?: (title: string) => string;
  /** The news the band shows instead of the conversation's own. */
  news?: readonly RefView[];
  /** The backend is summarizing this conversation now, whoever asked (a reply, the backfill): the snapshot says so. */
  summarizing?: boolean;
}

export class CardSession {
  readonly card: HTMLElement;
  /** The file picker behind the card's attach button; outside the card, which is rebuilt all the time. */
  readonly picker: HTMLInputElement;
  /**
   * Tells screen readers that a button waits for its confirming click, or that a child is still
   * opening; outside the card, so rebuilding the card does not take it away mid-sentence.
   */
  readonly live: HTMLElement;
  readonly #host: SessionHost;
  readonly #win: Window & typeof globalThis;
  readonly #h: Builder;
  readonly #actions: CardActions;
  readonly #cleanup: Array<() => void> = [];
  /** The conversation on the card; null while it is closed. */
  #threadId: string | null = null;
  readonly #expanded = new Set<Expandable>();
  /** While the card stays on screen, per conversation: the section open, and the lines cut after two lines shown in full. */
  readonly #sections = new Map<string, Section>();
  readonly #opened = new Map<string, Set<Clip>>();
  /** What the card shows now, to skip rebuilding it when nothing changed. */
  #rendered: { threadId: string; key: string } | null = null;
  /** Opening a child conversation from the card. */
  #compose: ComposeState = COMPOSE_IDLE;
  /** The files listed in #compose, by their id there. */
  readonly #files = new Map<string, File>();
  #fileSeq = 0;
  /** The file picker is open: the window has lost the focus to it, and the card stays. */
  #picking = false;
  #pickTimer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped when the card closes, which stops an upload under way. */
  #uploadRun = 0;
  #dragTimer: ReturnType<typeof setTimeout> | undefined;
  #armTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * A child conversation codexhost had not answered for in time: what was asked, in which card. What
   * was typed and attached stays until the conversation's view shows the child linked.
   */
  #awaiting: { threadId: string; target: SpawnTarget; run: number } | null = null;
  /** A render put off while the user typed; done once the field loses focus. */
  #renderLater = false;
  /** What gets the focus back after the next render: the button of a line just opened or cut again. */
  #refocus: string | null = null;
  /** Summaries asked for from the card, by conversation, and when. */
  readonly #summarizing = new Map<string, number>();
  /** The conversation whose summary was just refused: no model is set for its agent. Shown until the card closes. */
  #summaryRefused: string | null = null;
  /** A summary asked for that failed for another reason, and why. Shown until the card closes or the next try. */
  #summaryFailed: { threadId: string; failure: Failure } | null = null;
  /** A change to a spin-off that did not go through, and why. */
  #changeFailed: { threadId: string; failure: Failure } | null = null;
  #stopped = false;

  constructor(host: SessionHost, card: HTMLElement) {
    this.#host = host;
    this.card = card;
    const doc = host.doc;
    this.#win = doc.defaultView as Window & typeof globalThis;
    const h = (this.#h = builder(doc));
    this.picker = h("input", { class: "picker", attrs: { type: "file", multiple: "", hidden: "", tabindex: "-1", "aria-hidden": "true" } });
    this.live = h("div", { class: "sr-only", attrs: { role: "status", "aria-live": "polite" } });
    this.#actions = {
      open: (threadId, hostId) => this.#host.open(threadId, hostId),
      expand: (what) => {
        this.#expanded.add(what);
        this.#host.redraw(false);
      },
      disclose: (section) => this.#disclose(section),
      clip: (line) => {
        const threadId = this.#threadId;
        if (!threadId) return;
        const opened = this.#opened.get(threadId) ?? new Set<Clip>();
        if (!opened.delete(line)) opened.add(line);
        if (opened.size) this.#opened.set(threadId, opened);
        else this.#opened.delete(threadId);
        // The focus stays on the line's button, which the redraw builds anew.
        this.#refocus = `[data-clip="${line}"]`;
        this.#host.redraw(false);
      },
      // Let the link open first; the card has done its job.
      followed: () => this.#host.followed(),
      compose: (open) => {
        clearTimeout(this.#armTimer);
        this.#files.clear();
        this.#setCompose({ ...COMPOSE_IDLE, open });
        if (open) this.focusField();
      },
      // Typing changes nothing on screen; the text is kept for the next render.
      type: (text) => {
        this.#compose = { ...this.#compose, text };
      },
      attach: () => {
        const threadId = this.#threadId;
        if (!threadId || this.#compose.busy) return;
        // A child of a conversation on another computer opens there, where files kept here cannot be read.
        if (this.#remote(threadId)) {
          this.#setCompose({ ...this.#compose, open: true, notice: this.#strings().remoteFiles });
          return;
        }
        // The window loses the focus to the picker: the card must not take that for leaving.
        this.#picking = true;
        clearTimeout(this.#pickTimer);
        try {
          this.picker.click();
        } catch {
          this.#picking = false;
        }
      },
      detach: (fileId) => {
        if (this.#compose.busy) return;
        this.#files.delete(fileId);
        const { notice: _notice, ...rest } = this.#compose;
        this.#setCompose({ ...rest, files: rest.files.filter((file) => file.id !== fileId) });
      },
      spawn: (target, key) => this.#spawn(target, key),
      keep: (spinoffId) => {
        const threadId = this.#threadId;
        if (threadId && !this.#compose.busy) this.#change({ op: "spinoffKeep", threadId, spinoffId });
      },
      dismiss: (spinoffId) => this.#dismiss(spinoffId),
      seen: (refKey) => {
        void Promise.resolve()
          .then(() => this.#host.invoke("refs.seen", { key: refKey }))
          .then(() => this.#host.refresh())
          .catch(() => undefined);
      },
      ...(host.openFrom ? { openFrom: (ref: RefView) => this.#host.openFrom!(ref) } : {}),
      summarize: () => this.#summarize(),
    };

    this.#listen(this.picker, "change", () => {
      this.#picking = false;
      const files = [...(this.picker.files ?? [])];
      this.picker.value = "";
      this.#addFiles(files);
    });
    this.#listen(this.picker, "cancel", () => {
      this.#picking = false;
    });
    // Engines without the picker's "cancel" event: the focus coming back ends the picking soon after.
    if (this.#win)
      this.#listen(this.#win, "focus", () => {
        if (!this.#picking) return;
        clearTimeout(this.#pickTimer);
        this.#pickTimer = setTimeout(() => (this.#picking = false), PICKER_GRACE_MS);
      });
    // A screenshot pasted into the field, or files dropped on the card, go with the new problem.
    this.#listen(card, "paste", (event) => {
      const files = [...((event as ClipboardEvent).clipboardData?.files ?? [])];
      if (!files.length || !this.#compose.open) return;
      event.preventDefault();
      this.#addFiles(files);
    });
    const dragging = (event: Event) => {
      const transfer = (event as DragEvent).dataTransfer;
      if (!transfer || !Array.from(transfer.types ?? []).includes("Files") || this.#compose.busy) return;
      // Not offered for a conversation on another computer: dropping them says why (#addFiles).
      if (this.#threadId && this.#remote(this.#threadId)) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      transfer.dropEffect = "copy";
      this.#host.keep();
      card.setAttribute("data-dragging", this.#strings().dropHere);
      // "dragover" keeps coming while the files are over the card; when it stops, they have left.
      clearTimeout(this.#dragTimer);
      this.#dragTimer = setTimeout(() => card.removeAttribute("data-dragging"), 250);
    };
    this.#listen(card, "dragenter", dragging);
    this.#listen(card, "dragover", dragging);
    this.#listen(card, "drop", (event) => {
      clearTimeout(this.#dragTimer);
      card.removeAttribute("data-dragging");
      const files = [...((event as DragEvent).dataTransfer?.files ?? [])];
      if (!files.length) return;
      event.preventDefault();
      this.#addFiles(files);
    });
  }

  #listen(target: EventTarget, type: string, listener: (event: Event) => void): void {
    target.addEventListener(type, listener);
    this.#cleanup.push(() => target.removeEventListener(type, listener));
  }

  #strings(): HoverStrings {
    return hoverStrings(this.#host.locale ?? hoverLocale(this.#host.doc));
  }

  /** The conversation on the card now. */
  get threadId(): string | null {
    return this.#threadId;
  }

  /** The card shows this conversation: switching to another starts afresh (its open section stays remembered). */
  show(threadId: string): void {
    if (this.#threadId === threadId) return;
    this.#threadId = threadId;
    this.#expanded.clear();
    this.#rendered = null;
    clearTimeout(this.#armTimer);
    this.#uploadRun += 1;
    this.#files.clear();
    this.#compose = COMPOSE_IDLE;
    this.#awaiting = null;
  }

  /** The card is gone: what it held goes with it, and an upload under way stops. */
  close(): void {
    clearTimeout(this.#armTimer);
    clearTimeout(this.#dragTimer);
    this.card.removeAttribute("data-dragging");
    this.#uploadRun += 1;
    this.#files.clear();
    this.#picking = false;
    this.#compose = COMPOSE_IDLE;
    this.#awaiting = null;
    this.#say("");
    this.#renderLater = false;
    this.#summaryRefused = null;
    this.#summaryFailed = null;
    this.#changeFailed = null;
    this.#sections.clear();
    this.#opened.clear();
    this.#expanded.clear();
    this.#threadId = null;
    this.#rendered = null;
    this.card.replaceChildren();
  }

  stop(): void {
    if (this.#stopped) return;
    this.#stopped = true;
    this.#uploadRun += 1;
    clearTimeout(this.#pickTimer);
    clearTimeout(this.#dragTimer);
    clearTimeout(this.#armTimer);
    this.#files.clear();
    for (const undo of this.#cleanup.splice(0)) undo();
  }

  /**
   * The user is in the middle of a new problem: typing it, picking files for it or having added
   * some, or opening the child conversation. The card stays with its conversation meanwhile.
   */
  holding(): boolean {
    return this.#compose.busy || this.#picking || this.#compose.files.length > 0 || this.typing();
  }

  typing(): boolean {
    const root = this.card.getRootNode() as Document | ShadowRoot;
    const active = root.activeElement;
    return active?.tagName === "INPUT" && this.card.contains(active);
  }

  focusField(): void {
    const field = this.card.querySelector<HTMLInputElement>("input.compose-input");
    if (field && !field.disabled) {
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    }
  }

  /** The focus left the field: catch up on what changed meanwhile. */
  flush(): void {
    if (this.#stopped || !this.#renderLater || this.typing()) return;
    this.#renderLater = false;
    this.#host.redraw(false);
  }

  /** Says `text` to screen readers once; the same text again is not repeated. */
  #say(text: string): void {
    if (this.live.textContent !== text) this.live.textContent = text;
  }

  /** Whether a conversation runs on another computer. */
  #remote(threadId: string): boolean {
    return this.#host.onHost(threadId).hostId !== undefined;
  }

  /**
   * Draws the card for `threadId` when what it shows changed. While the user types in it, only
   * `force` does (a rebuild would take the field and the caret away); the rest waits for flush().
   */
  render(threadId: string, content: CardContent, options: RenderOptions = {}): void {
    this.show(threadId);
    const typing = this.typing();
    if (typing && !options.force) {
      this.#renderLater = true;
      return;
    }
    const view = content.kind === "view" ? content.view : undefined;
    const t = this.#strings();
    const compose = this.#compose;
    const result = compose.result;
    const armed = compose.armed;
    this.#say(armed !== null && !compose.busy ? t.armed(armed.startsWith("dismiss:") ? t.dismiss : t.spawnChild) : result && !result.ok && result.pending ? result.message : "");
    // Asked for a summary: "summarizing" until a newer one arrives (or a few minutes pass).
    const asked = this.#summarizing.get(threadId);
    const waiting = asked !== undefined && (view?.summary?.at ?? 0) < asked && Date.now() - asked < SUMMARY_WAIT_MS;
    if (asked !== undefined && !waiting) this.#summarizing.delete(threadId);
    // One the backend started itself (after a reply, the backfill) says so the same way.
    const summarizing = waiting || options.summarizing === true;
    const refused = this.#summaryRefused === threadId;
    const failed = this.#summaryFailed?.threadId === threadId ? this.#summaryFailed.failure : undefined;
    const changeFailed = this.#changeFailed?.threadId === threadId ? this.#changeFailed.failure : undefined;
    const remote = this.#remote(threadId);
    const open = this.#sections.get(threadId) ?? null;
    const opened = this.#opened.get(threadId) ?? new Set<Clip>();
    const { text: _typed, ...shown } = compose;
    const key = JSON.stringify([
      t.locale,
      [...this.#expanded].sort(),
      open,
      [...opened].sort(),
      shown,
      summarizing,
      refused,
      failed ?? null,
      changeFailed ?? null,
      remote,
      content,
      options.news?.map((ref) => [ref.key, ref.activity, ref.origin?.threadId]) ?? null,
    ]);
    if (this.#rendered?.threadId === threadId && this.#rendered.key === key) return;
    const scroll = options.fromTop ? 0 : this.card.scrollTop;
    const base = { h: this.#h, t, now: Date.now(), expanded: this.#expanded, actions: this.#actions, compose };
    let nodes: Node[];
    try {
      nodes = cardNodes(content, {
        ...base,
        open,
        opened,
        summarizing,
        summaryRefused: refused,
        ...(failed ? { summaryFailed: failed } : {}),
        ...(changeFailed ? { changeFailed } : {}),
        remote,
        ...(options.news ? { news: options.news } : {}),
      });
    } catch (error) {
      const failure = describeError(error, t);
      nodes = cardNodes({ kind: "error", message: failure.message, ...(failure.cause ? { cause: failure.cause } : {}) }, base);
    }
    this.card.replaceChildren(...nodes);
    // Laid out now: lines still cut after two lines become buttons, the footer's tags fit their room.
    fitCard(this.card, base);
    this.card.scrollTop = scroll;
    const refocus = this.#refocus;
    this.#refocus = null;
    if (refocus) this.card.querySelector<HTMLElement>(refocus)?.focus();
    // The field was rebuilt under the user's hands: give it the focus and the caret back.
    if (typing) this.focusField();
    this.card.setAttribute("aria-label", view ? (options.label?.(view.title) ?? view.title) : t.loading);
    this.card.setAttribute("data-thread", threadId);
    if (content.kind === "loading") this.card.setAttribute("aria-busy", "true");
    else this.card.removeAttribute("aria-busy");
    this.#rendered = { threadId, key };
  }

  /** Opens a section of the disclosure row in place, closing the one open, or closes it; and brings it into view. */
  #disclose(section: Section): void {
    const threadId = this.#threadId;
    if (!threadId) return;
    const opening = this.#sections.get(threadId) !== section;
    if (opening) this.#sections.set(threadId, section);
    else this.#sections.delete(threadId);
    this.#host.redraw(false);
    if (opening) this.#reveal(section);
  }

  /** Scrolls the card (not the page) so the section just opened shows, as far as it fits below the row that opened it. */
  #reveal(section: Section): void {
    const node = this.card.querySelector<HTMLElement>(`[data-section="${section}"]`);
    if (!node) return;
    const card = this.card.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const below = box.bottom - card.bottom;
    if (below > 0) this.card.scrollTop += Math.max(0, Math.min(below + 8, box.top - card.top - 8));
  }

  #summarize(): void {
    const threadId = this.#threadId;
    if (!threadId) return;
    this.#summaryRefused = null;
    this.#summaryFailed = null;
    this.#summarizing.set(threadId, Date.now());
    this.#host.redraw(true);
    void Promise.resolve()
      .then(() => this.#host.invoke("summarize", { threadId, ...this.#host.onHost(threadId) }))
      .catch((error: unknown) => {
        this.#summarizing.delete(threadId);
        // Another agent's conversation with no model set for those: say so, and which setting decides.
        // Any other cause the backend names (the mainlines are full, the data is busy) is said too.
        const code = errorCodeOf(error);
        if (this.#threadId === threadId) {
          if (code === "NO_SUMMARIZER") this.#summaryRefused = threadId;
          else if (isErrorCode(code)) this.#summaryFailed = { threadId, failure: describeError(error, this.#strings()) };
        }
        this.#host.redraw(true);
      });
  }

  /** Handles a spin-off here or drops it; a failure is said on the card. */
  #change(params: MutateV2Params): void {
    const threadId = params.threadId;
    this.#changeFailed = null;
    void Promise.resolve()
      .then(() => this.#host.mutate(params))
      .catch((error: unknown) => {
        if (this.#threadId !== threadId) return;
        // The backend's own words for a cause it names say what did not happen; any other cause is said here.
        const t = this.#strings();
        const failure = describeError(error, t);
        const named = isErrorCode(errorCodeOf(error));
        this.#changeFailed = { threadId, failure: named ? failure : { ...failure, message: t.changeFailed(failure.message) } };
        this.#host.redraw(true);
      });
  }

  /** Arms a button for a few seconds: it waits for its confirming second click. */
  #arm(key: string): void {
    clearTimeout(this.#armTimer);
    const { result: _previous, ...rest } = this.#compose;
    this.#setCompose({ ...rest, armed: key });
    this.#armTimer = setTimeout(() => {
      if (this.#compose.armed === key && !this.#compose.busy) this.#setCompose({ ...this.#compose, armed: null });
    }, CONFIRM_MS);
  }

  /** Dropping a spin-off cannot be undone: the first click arms the button, a second one drops it. */
  #dismiss(spinoffId: string): void {
    const threadId = this.#threadId;
    if (!threadId || this.#compose.busy) return;
    const key = `dismiss:${spinoffId}`;
    if (this.#compose.armed !== key) {
      this.#arm(key);
      return;
    }
    clearTimeout(this.#armTimer);
    this.#setCompose({ ...this.#compose, armed: null });
    this.#change({ op: "spinoffDismiss", threadId, spinoffId });
  }

  #setCompose(next: ComposeState): void {
    this.#compose = next;
    this.#host.redraw(true);
  }

  /** Adds picked, pasted or dropped files to the new problem, opening its field if need be. */
  #addFiles(list: readonly File[]): void {
    const threadId = this.#threadId;
    if (!threadId || this.#compose.busy || !list.length) return;
    const t = this.#strings();
    // A child of a conversation on another computer opens there, where files kept here cannot be read.
    if (this.#remote(threadId)) {
      const { result: _result, ...rest } = this.#compose;
      const opening = !rest.open;
      this.#setCompose({ ...rest, open: true, notice: t.remoteFiles });
      if (opening) this.focusField();
      return;
    }
    const files = [...this.#compose.files];
    let total = files.reduce((sum, file) => sum + file.size, 0);
    let pasted = files.filter((file) => /^pasted-\d+\./u.test(file.name)).length;
    let notice: string | undefined;
    for (const file of list) {
      if (files.length >= ATTACH_MAX_FILES) {
        notice = t.tooMany(ATTACH_MAX_FILES);
        break;
      }
      const name = pastedName(file, () => ++pasted);
      if (file.size > ATTACH_MAX_FILE_BYTES) notice = t.tooLarge(name, formatSize(ATTACH_MAX_FILE_BYTES));
      else if (total + file.size > ATTACH_MAX_TOTAL_BYTES) notice = t.tooMuch(formatSize(ATTACH_MAX_TOTAL_BYTES));
      else {
        const id = `f${++this.#fileSeq}`;
        this.#files.set(id, file);
        files.push({ id, name, size: file.size, kind: attachmentKind(name, file.type) });
        total += file.size;
      }
    }
    const { result: _result, notice: _notice, ...rest } = this.#compose;
    const opening = !rest.open;
    this.#setCompose({ ...rest, open: true, files, armed: null, ...(notice ? { notice } : {}) });
    if (opening) this.focusField();
  }

  /** Sends the files of the new problem to the backend, keeping the button's percentage current. */
  async #upload(files: readonly PendingFile[], run: number): Promise<string[]> {
    const total = files.reduce((sum, file) => sum + file.size, 0);
    let sent = 0;
    let shown = 0;
    const ids: string[] = [];
    for (const pending of files) {
      const file = this.#files.get(pending.id);
      if (!file) throw new Stopped();
      const id = await uploadFile(this.#host.invoke.bind(this.#host), file, pending.name, (bytes) => {
        if (run !== this.#uploadRun) throw new Stopped();
        sent += bytes;
        const percent = total ? Math.min(99, Math.floor((sent / total) * 100)) : 99;
        if (percent !== shown) {
          shown = percent;
          this.#setCompose({ ...this.#compose, uploading: percent });
        }
      });
      if (run !== this.#uploadRun) throw new Stopped();
      ids.push(id);
    }
    return ids;
  }

  /**
   * A child codexhost had not answered for in time shows up in its parent's view, linked: the card
   * says it opened, and what was typed and attached for it goes, as when codexhost answers at once.
   */
  linked(threadId: string, view: ConversationView): void {
    const awaiting = this.#awaiting;
    if (!awaiting || awaiting.threadId !== threadId) return;
    const { target } = awaiting;
    let text = "";
    try {
      text = cleanText(target.text);
    } catch {
      // Nothing to match by text: only a spin-off's id can tell.
    }
    const spinoff = view.spinoffs.find(
      (item) => item.state === "spawned" && item.childThreadId && ("spinoffId" in target ? item.id === target.spinoffId : item.text === text),
    );
    if (!spinoff?.childThreadId) return;
    this.#awaiting = null;
    if (this.#threadId !== threadId || awaiting.run !== this.#uploadRun) return;
    const childHost = this.#host.onHost(threadId).hostId;
    const opened = { ok: true as const, childThreadId: spinoff.childThreadId, title: target.text, ...(childHost ? { hostId: childHost } : {}) };
    if ("spinoffId" in target) {
      const { result: _previous, uploading: _uploading, ...rest } = this.#compose;
      this.#compose = { ...rest, busy: false, armed: null, result: opened };
    } else {
      this.#files.clear();
      this.#compose = { ...COMPOSE_IDLE, result: opened };
    }
  }

  /** The first click arms the button for a few seconds; a second click opens the child conversation. */
  #spawn(target: SpawnTarget, key: string): void {
    const threadId = this.#threadId;
    if (!threadId || this.#compose.busy) return;
    clearTimeout(this.#armTimer);
    if (this.#compose.armed !== key) {
      this.#arm(key);
      return;
    }
    // On another computer the child opens there too: the call names the host, and no files go along.
    const host = this.#host.onHost(threadId);
    // The files go with a new problem only; a spin-off noted earlier is opened as it is.
    const files = "spinoffId" in target || host.hostId ? [] : this.#compose.files;
    const run = this.#uploadRun;
    const { notice: _notice, ...composing } = this.#compose;
    this.#setCompose({ ...composing, busy: true, ...(files.length ? { uploading: 0 } : {}) });
    Promise.resolve()
      .then(() => (files.length ? this.#upload(files, run) : []))
      .then((attachments) => {
        if (attachments.length) {
          const { uploading: _done, ...rest } = this.#compose;
          this.#setCompose(rest);
        }
        const params =
          "spinoffId" in target
            ? { threadId, spinoffId: target.spinoffId, ...host }
            : { threadId, text: target.text, ...(attachments.length ? { attachments } : {}), ...host };
        return this.#host.invoke("spawn", params);
      })
      .then((result) => {
        const answer = result as { childThreadId?: unknown; hostId?: unknown } | null;
        const childThreadId = answer?.childThreadId;
        if (typeof childThreadId !== "string" || !childThreadId) throw new Said(this.#strings().badResponse);
        if (this.#threadId !== threadId || run !== this.#uploadRun) return;
        this.#awaiting = null;
        // Opened on the parent's computer: "Open" names that host.
        const childHost = typeof answer?.hostId === "string" ? answer.hostId : host.hostId;
        const opened = { ok: true as const, childThreadId, title: target.text, ...(childHost ? { hostId: childHost } : {}) };
        if ("spinoffId" in target) {
          // A spin-off was opened: what is typed and attached for a new problem stays.
          const { result: _previous, uploading: _uploading, ...rest } = this.#compose;
          this.#setCompose({ ...rest, busy: false, armed: null, result: opened });
        } else {
          this.#files.clear();
          this.#setCompose({ ...COMPOSE_IDLE, result: opened });
        }
      })
      .catch((error: unknown) => {
        // Closed meanwhile: nothing is left to tell.
        if (error instanceof Stopped || this.#threadId !== threadId || run !== this.#uploadRun) return;
        const { result: _previous, uploading: _uploading, ...rest } = this.#compose;
        if (errorCodeOf(error) === "PENDING") {
          // No answer from codexhost in time: the child goes on opening in the background. Nothing
          // failed, so nothing is cleared yet: the text and files stay until the child shows up.
          this.#awaiting = { threadId, target, run };
          this.#setCompose({ ...rest, busy: false, armed: null, result: { ok: false, pending: true, message: this.#strings().spawnPending } });
          return;
        }
        this.#setCompose({ ...rest, busy: false, armed: null, result: { ok: false, ...describeError(error, this.#strings()) } });
      })
      .finally(() => {
        void this.#host.refresh();
        this.#host.settled();
      });
  }
}
