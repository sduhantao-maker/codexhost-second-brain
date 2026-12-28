(() => {
  // src/core/child-wrapper.ts
  var TEXT_MAX = 1e3;
  var AFTER_MAX = 3 * TEXT_MAX;

  // src/core/redact.ts
  var MASK = "***";
  var KEY = String.raw`[A-Za-z0-9_.-]{0,64}?(?:passw(?:or)?d|secret(?:[_-]?key)?|token|api[_-]?key|access[_-]?key|private[_-]?key|credential)s?`;
  var NOT_A_SECRET = /^(?:\d{1,6}|true|false|null|none|nil|undefined|string|number|boolean|bool|str|int|bytes|any|object|optional|required|[$%].*|process\.env\b.*|(?:os\.)?(?:environ|getenv)\b.*)$/iu;
  var assigned = (match, keyQuote = "", key = "", separator = "", valueQuote = "", value = "") => NOT_A_SECRET.test(value) || value.includes(MASK) ? match : `${keyQuote}${key}${keyQuote}${separator}${valueQuote}${MASK}${valueQuote}`;
  var RULES = [
    // PEM private keys, also when the text was cut off before their last line.
    [/-----BEGIN ([A-Z0-9 ]*?)PRIVATE KEY-----[\s\S]*?(?:-----END \1PRIVATE KEY-----|$)/gu, () => "[private key]"],
    // scheme://user:password@host
    [/\b([a-z][a-z0-9+.-]{0,31}:\/\/[^\s:/?#@]+:)[^\s/?#@]+@/giu, (_match, head2 = "") => `${head2}${MASK}@`],
    // Anthropic, OpenAI and similar keys; a real one has a digit early on.
    [/\bsk-(?=[A-Za-z0-9_-]{0,128}\d)[A-Za-z0-9_-]{16,}/gu, () => `sk-${MASK}`],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}/gu, () => `github_pat_${MASK}`],
    [/\b(gh[pousr]_)[A-Za-z0-9]{20,}/gu, (_match, prefix = "") => `${prefix}${MASK}`],
    [/\b(AKIA|ASIA)[0-9A-Z]{16}\b/gu, (_match, prefix = "") => `${prefix}${MASK}`],
    [/\b(xox[a-z])-[A-Za-z0-9-]{10,}/gu, (_match, prefix = "") => `${prefix}-${MASK}`],
    // JSON Web Tokens: base64 of `{"…` twice, then the signature.
    [/\beyJ[A-Za-z0-9_-]{5,512}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/gu, () => `eyJ${MASK}`],
    // A credential after Bearer has a digit; "Bearer authentication" in prose stays.
    [/\b(Bearer)\s+(?=[A-Za-z0-9._~+/-]*\d)[A-Za-z0-9._~+/-]{8,}=*/giu, (_match, word = "") => `${word} ${MASK}`],
    // password="two words", "token": "…"
    [new RegExp(String.raw`(["']?)\b(${KEY})\1(\s*[:=]\s*)(["'])([^"'\n]{3,}?)\4`, "giu"), assigned],
    // PASSWORD=hunter2, api_key: abc123 (the empty group keeps the value where the quoted rule has it)
    [new RegExp(String.raw`(["']?)\b(${KEY})\1(\s*[:=]\s*)()(?!["'])([^\s"'\x60,;&<>()[\]{}]{3,})`, "giu"), assigned],
    [/(密码|口令|密钥|令牌|验证码)(\s*[:：=]\s*)([^\s，。；,;]{3,})/gu, (match, key = "", separator = "", value = "") => value.includes(MASK) ? match : `${key}${separator}${MASK}`]
  ];

  // src/core/model.ts
  var LIMITS = {
    /** Characters kept from any single piece of text. */
    text: 300,
    /** Done items kept per mainline; the oldest go first. */
    done: 100,
    /** Parked items kept per mainline. */
    parked: 50,
    /**
     * The state file may not grow past this: room for a summarized mainline on thousands of
     * conversations. (How many mainlines are kept is MAX_CONVERSATIONS, core/conversation-ops.ts.)
     */
    stateBytes: 8 * 1024 * 1024
  };
  var DEFAULT_SETTINGS = {
    driftPolicy: "ask",
    showCapsule: false,
    prAlerts: true,
    autoSummarize: true,
    summarizeModel: "follow",
    summarizeOthers: "none"
    // accent and glass are left out: missing, they read as cyan and on (src/ui/tokens.ts, applyLook). So is folderBrief: on.
  };
  var ERROR_CODES = [
    /** A request the code does not take; the message says why. */
    "INVALID_ARGUMENT",
    /** A text (a title, a task, a passage) that is empty. */
    "EMPTY_TEXT",
    /** No conversation: none is current (command line), or codexhost does not know it. */
    "NO_THREAD",
    /** The conversation has no mainline, or the user deleted it. */
    "NO_MAINLINE",
    /** Reaching a milestone when there is no current one. */
    "NO_CURRENT_MILESTONE",
    /** A milestone, task, spin-off or saved passage that is not there (any more). */
    "UNKNOWN_ITEM",
    "MILESTONE_EXISTS",
    /** A mainline has at most V2_LIMITS.milestones milestones. */
    "MILESTONE_LIMIT",
    /** Another writer holds the data; trying again in a moment works. */
    "LOCKED",
    /** The state is at its size or at MAX_CONVERSATIONS, and nothing can make room. */
    "STATE_FULL",
    "FAVORITES_FULL",
    /** Another data file of the extension is at its size cap; the message names it. */
    "FILE_FULL",
    /** An answer to a surface would be too large to send. */
    "TOO_LARGE",
    "ATTACHMENT_TOO_LARGE",
    "TOO_MANY_ATTACHMENTS",
    /** Too many uploads, or too many bytes, wait to be sent with a child conversation. */
    "UPLOADS_BUSY",
    "CHILD_FILES_TOO_LARGE",
    /** No model is set for conversations of this agent (`summarizeOthers` is "none"). */
    "NO_SUMMARIZER",
    /** An agent's configuration cannot be read or changed (the agent integration). */
    "UNAVAILABLE",
    /** A data file was written by a newer version of the extension: it is left as it is. */
    "NEWER_VERSION",
    /** codexhost has not answered in time: the child conversation may still open in the background. */
    "PENDING",
    /**
     * Files sent along with a child conversation on another computer (a remote host): it opens there,
     * and that computer cannot read the files kept on this one.
     */
    "REMOTE_ATTACHMENTS"
  ];
  function isErrorCode(value) {
    return typeof value === "string" && ERROR_CODES.includes(value);
  }
  var MainlineError = class extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
      this.name = "MainlineError";
    }
    code;
  };
  function cleanText(input, field = "text") {
    if (typeof input !== "string") throw new MainlineError("EMPTY_TEXT", `${field} is required`);
    const text = input.replace(/\s+/gu, " ").trim();
    if (!text) throw new MainlineError("EMPTY_TEXT", `${field} is empty`);
    const chars = Array.from(text);
    return chars.length > LIMITS.text ? `${chars.slice(0, LIMITS.text - 1).join("")}\u2026` : text;
  }
  var LETTERS = "abcdefghijklmnopqrstuvwxyz";
  var ALPHANUMERIC = `${LETTERS}0123456789`;
  var THREAD_ID = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,255}$/u;
  var DRAFT_ID = /^(?:draft-|client-new-thread:)/u;
  var OBJECT_KEYS = /* @__PURE__ */ new Set(["constructor", "prototype", "toString", "toLocaleString", "valueOf", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable"]);
  function isDraftId(value) {
    return typeof value === "string" && DRAFT_ID.test(value);
  }
  function isThreadId(value) {
    return typeof value === "string" && THREAD_ID.test(value) && !OBJECT_KEYS.has(value) && !isDraftId(value);
  }
  function localeOf(value) {
    return typeof value === "string" && value.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
  }

  // src/core/rpc.ts
  function errorCodeOf(error) {
    const message = error instanceof Error ? error.message : String(error);
    return /^\[([A-Z_]+)\]/u.exec(message)?.[1];
  }
  var SUMMARIZING_LISTED = 8;

  // src/ui/dom.ts
  function builder(doc) {
    return (tag, props, ...children2) => {
      const node = doc.createElement(tag);
      if (props?.class) node.className = props.class;
      if (props?.text !== void 0) node.textContent = props.text;
      if (props?.title) node.title = props.title;
      for (const [name, value] of Object.entries(props?.attrs ?? {}))
        if (value !== void 0) node.setAttribute(name, value);
      for (const [type, listener] of Object.entries(props?.on ?? {}))
        if (listener) node.addEventListener(type, listener);
      for (const child of children2)
        if (child !== null && child !== void 0 && child !== false)
          node.append(typeof child === "string" ? doc.createTextNode(child) : child);
      return node;
    };
  }
  function adoptStyles(root, css2) {
    const view = root.ownerDocument.defaultView;
    const Sheet = view?.CSSStyleSheet;
    if (Sheet && "adoptedStyleSheets" in root) {
      try {
        const sheet = new Sheet();
        sheet.replaceSync(css2);
        root.adoptedStyleSheets = [sheet];
        return;
      } catch {
      }
    }
    const style = root.ownerDocument.createElement("style");
    style.textContent = css2;
    root.append(style);
  }
  function documentStyles(doc, css2) {
    const Sheet = doc.defaultView?.CSSStyleSheet;
    if (Sheet && "adoptedStyleSheets" in doc) {
      try {
        const sheet = new Sheet();
        sheet.replaceSync(css2);
        doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
        return () => {
          doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((item) => item !== sheet);
        };
      } catch {
      }
    }
    const style = doc.createElement("style");
    style.setAttribute("data-codexhost-mainline-styles", "");
    style.textContent = css2;
    (doc.head ?? doc.documentElement).append(style);
    return () => style.remove();
  }

  // src/core/attachments.ts
  var ATTACH_CHUNK_BYTES = 512 * 1024;
  var ATTACH_MAX_FILES = 10;
  var ATTACH_MAX_FILE_BYTES = 500 * 1024 * 1024;
  var ATTACH_MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
  var IMAGE = /\.(png|jpe?g|gif|webp|heic|heif|avif|bmp|tiff?|svg)$/iu;
  var VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|flv|3gp|mpe?g)$/iu;
  function attachmentKind(name, type = "") {
    if (type.startsWith("image/")) return "image";
    if (type.startsWith("video/")) return "video";
    if (IMAGE.test(name)) return "image";
    if (VIDEO.test(name)) return "video";
    return "file";
  }
  function formatSize(bytes) {
    const KB = 1024;
    const MB = KB * 1024;
    const GB = MB * 1024;
    const fixed = (value, digits) => value.toFixed(digits).replace(/\.0$/u, "");
    if (bytes < KB) return `${bytes} B`;
    if (bytes < MB) return `${Math.max(1, Math.round(bytes / KB))} KB`;
    if (bytes < GB) return `${fixed(bytes / MB, bytes < 10 * MB ? 1 : 0)} MB`;
    return `${fixed(bytes / GB, 1)} GB`;
  }

  // src/ui/hover/card.ts
  var MILESTONES_SHOWN = 8;
  var DONE_TASKS_SHOWN = 3;
  var CHILDREN_SHOWN = 6;
  var REFS_SHOWN = 3;
  var NEWS_SHOWN = 2;
  var TAGS_SHOWN = 2;
  var TAGS_MIN_WIDTH = 42;
  var COMPOSE_IDLE = { open: false, text: "", files: [], armed: null, busy: false };
  var shortId = (threadId) => `#${threadId.slice(0, 8)}`;
  function cardState(view, summarizing = false) {
    if (view.threadStatus === "failed") return "failed";
    if (view.threadStatus === "waiting") return "waiting";
    if (view.threadStatus === "running") return "running";
    if (summarizing) return "summarizing";
    if (!view.draft && view.status === "done") return "done";
    if (!view.draft && view.status === "paused") return "paused";
    return "idle";
  }
  var STATE_GLYPH = { failed: "\u2717", waiting: "\u25D0", done: "\u2713", paused: "\u2016", idle: "\u25CB", error: "\u2715" };
  var LIVE_GLYPH = { running: "\u25CF", waiting: "\u25D0", failed: "\u2717", idle: "\u25CB", unknown: "\u25CB" };
  function cardNodes(content, ctx) {
    const { h, t } = ctx;
    if (content.kind === "loading") return skeleton(ctx);
    if (content.kind === "error")
      return [
        h("div", { class: "head" }, h("div", { class: "meta" }, stateNode("error", ctx))),
        h("div", { class: "note error", title: content.cause, attrs: { role: "alert" }, text: content.message || t.unknownError })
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
      footer(view, ctx)
    ].filter((node) => node !== null);
  }
  function skeleton(ctx) {
    const { h, t } = ctx;
    const bone = (width) => {
      const node = h("span", { class: "bone" });
      node.style.width = `${width}%`;
      return node;
    };
    const row = (width) => [h("dt", null, bone(100)), h("dd", null, bone(width))];
    return [
      h("div", { class: "head skeleton", attrs: { "aria-hidden": "true" } }, h("div", { class: "title" }, bone(64)), h("div", { class: "meta" }, bone(40))),
      h("div", { class: "rail", attrs: { "aria-hidden": "true" } }),
      h("dl", { class: "glance skeleton", attrs: { "aria-hidden": "true" } }, ...[52, 38, 46, 72].flatMap(row)),
      h("div", { class: "more-row skeleton", attrs: { "aria-hidden": "true" } }, bone(68)),
      h("div", { class: "foot skeleton", attrs: { "aria-hidden": "true" } }, bone(36)),
      h("div", { class: "sr-only", text: t.loading })
    ];
  }
  function stateNode(state, ctx) {
    const { h, t } = ctx;
    const mark = state === "running" || state === "summarizing" ? h("span", { class: "dots", attrs: { "aria-hidden": "true" } }, ...Array.from({ length: 9 }, (_, index) => h("i", { attrs: { "data-i": String(index) } }))) : h("span", { class: "g", text: STATE_GLYPH[state], attrs: { "aria-hidden": "true" } });
    return h("span", { class: "state", attrs: { "data-state": state } }, mark, h("span", { class: "word", text: t.state[state] }));
  }
  var sep = (ctx) => ctx.h("span", { class: "sep", text: "\xB7", attrs: { "aria-hidden": "true" } });
  function head(view, ctx) {
    const { h, t, now } = ctx;
    const meta = [stateNode(cardState(view, ctx.summarizing), ctx)];
    const { done, total } = view.progress;
    if (total > 0) meta.push(sep(ctx), h("span", { class: "progress", text: `${done}/${total}`, title: t.progress(done, total) }));
    if (view.draft) meta.push(sep(ctx), h("span", { class: "draft", text: t.draft }));
    const at = view.updatedAt ?? (view.draft ? view.lastPrompt?.at : void 0);
    if (at) meta.push(sep(ctx), h("span", { class: "when", text: t.time(at, now), title: t.date(at) }));
    return h(
      "div",
      { class: "head" },
      // Two lines at most; a longer title opens in full in place (fitCard), never in a tooltip over the card.
      h("div", { class: "title" }, clipped(ctx, "title", t.titleLabel, [h("span", { class: "title-text", text: view.title })])),
      h("div", { class: "meta" }, ...meta),
      // The folder it works in, as the sidebar groups it: a row in the Recent list does not say.
      view.workspace ? h("div", { class: "folder", title: t.folder(view.workspace) }, h("span", { class: "folder-label", text: t.folderLabel }), h("span", { class: "folder-text", text: view.workspace })) : null,
      view.host ? h("div", { class: "host", attrs: { "data-state": view.host.state } }, h("span", { class: "host-text", text: t.host(view.host.name, view.host.state) })) : null
    );
  }
  function rail(view, ctx) {
    const { done, total } = view.progress;
    if (!(total > 0)) return null;
    const fill = ctx.h("b");
    fill.style.width = `${Math.round(Math.min(done, total) / total * 100)}%`;
    return ctx.h("div", { class: "rail", attrs: { "aria-hidden": "true" } }, fill);
  }
  function lastReached(milestones) {
    const done = milestones.filter((milestone) => milestone.state === "done");
    return done.reduce((best, item) => !best || (item.doneAt ?? 0) >= (best.doneAt ?? 0) ? item : best, void 0);
  }
  function clipped(ctx, line, label, content) {
    const { h, t } = ctx;
    const text = h("span", { class: "clip-text", attrs: { "data-clamp": line, "data-label": label } }, ...content);
    if (!ctx.opened?.has(line)) return text;
    text.classList.add("open");
    return h(
      "button",
      {
        class: "clip",
        attrs: { type: "button", "aria-expanded": "true", "data-clip": line, "aria-label": t.clipName(label, text.textContent ?? "", true) },
        on: { click: () => ctx.actions.clip(line) }
      },
      text
    );
  }
  function glance(view, ctx) {
    const { h, t, now } = ctx;
    const rows = [];
    const asked = view.lastPrompt?.text.trim();
    if (view.draft) {
      const first = view.firstPrompt?.trim();
      if (first) rows.push(["origin", t.origin, [clipped(ctx, "origin", t.origin, [first])]]);
      if (asked && asked !== first) rows.push(["asked", t.asked, [clipped(ctx, "asked", t.asked, [asked])]]);
    } else {
      const current = view.current ?? view.milestones.find((milestone) => milestone.state === "current");
      const doing = view.now?.text.trim();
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
      ...rows.flatMap(([role, label, value]) => [h("dt", { text: label, attrs: { "data-role": role } }), h("dd", { attrs: { "data-role": role } }, ...value)])
    );
  }
  function relation(other, role, label, ctx) {
    const { h, t } = ctx;
    const open = ctx.opened?.has(role) === true;
    const title = h("span", { class: `rel-title clip-text${open ? " open" : ""}`, text: other.title, attrs: open ? { "data-label": label } : { "data-clamp": role, "data-label": label } });
    return [
      h(
        "button",
        {
          class: "rel",
          attrs: { type: "button", "data-role": role, "data-thread": other.threadId, "aria-label": t.open(other.title) },
          on: { click: () => ctx.actions.open(other.threadId, other.hostId) }
        },
        // The glyph's word on hover: a state is never told by colour alone.
        h("span", { class: "g", text: LIVE_GLYPH[other.threadStatus], title: t.live[other.threadStatus], attrs: { "data-status": other.threadStatus, "aria-hidden": "true" } }),
        title
      ),
      open ? clipMore(ctx, role, label, other.title, true) : null
    ];
  }
  function clipMore(ctx, line, label, text, open) {
    const { h, t } = ctx;
    return h("button", {
      class: "clip-more",
      text: open ? "\u25B4" : "\u2026",
      attrs: { type: "button", "aria-expanded": String(open), "data-clip": line, "aria-label": t.clipName(label, text, open) },
      on: { click: () => ctx.actions.clip(line) }
    });
  }
  function fitCard(card, ctx) {
    const { h, t } = ctx;
    for (const text of [...card.querySelectorAll("[data-clamp]")]) {
      if (!(text.clientHeight > 0) || text.scrollHeight <= text.clientHeight + 1) continue;
      const line = text.dataset.clamp;
      const label = text.dataset.label ?? "";
      text.removeAttribute("data-clamp");
      if (text.classList.contains("rel-title")) {
        text.closest("button.rel")?.after(clipMore(ctx, line, label, text.textContent ?? "", false));
        continue;
      }
      const button = h("button", {
        class: "clip",
        attrs: { type: "button", "aria-expanded": "false", "data-clip": line, "aria-label": t.clipName(label, text.textContent ?? "", false) },
        on: { click: () => ctx.actions.clip(line) }
      });
      text.replaceWith(button);
      button.append(text);
    }
    const tags = card.querySelector(".foot .tags");
    const foot = tags?.parentElement;
    if (!tags || !foot || !(foot.clientWidth > 0)) return;
    tags.hidden = false;
    tags.removeAttribute("title");
    if (tags.scrollWidth <= tags.clientWidth + 1) return;
    if (tags.clientWidth < TAGS_MIN_WIDTH) tags.hidden = true;
    else tags.title = tags.dataset.full ?? tags.textContent ?? "";
  }
  function band(view, ctx) {
    const { h, t } = ctx;
    const fresh = (ctx.news ?? view.refs).filter((ref) => ref.activity?.unseen).sort((a, b) => (b.activity?.at ?? 0) - (a.activity?.at ?? 0));
    if (!fresh.length) return null;
    const shown = ctx.expanded.has("news") ? fresh : fresh.slice(0, NEWS_SHOWN);
    const rest = fresh.length - shown.length;
    return h(
      "div",
      { class: "news", attrs: { "data-section": "news", role: "group", "aria-label": t.news } },
      ...shown.map((ref) => newsRow(ref, view, ctx)),
      rest > 0 ? h("button", {
        class: "more news-more",
        text: `+${rest}`,
        title: t.moreNews(rest),
        attrs: { type: "button", "data-expand": "news", "aria-label": t.moreNews(rest) },
        on: { click: () => ctx.actions.expand("news") }
      }) : null
    );
  }
  function newsRow(ref, view, ctx) {
    const { h, t, now } = ctx;
    const activity = ref.activity;
    const origin = ref.origin;
    const elsewhere = origin && origin.threadId !== view.threadId ? origin : void 0;
    const href = /^https:\/\//iu.test(ref.url) ? ref.url : void 0;
    const about = [`${t.kind[ref.kind] ?? ref.kind} #${ref.number}${ref.title ? ` ${ref.title}` : ""}`, ref.repo, ...elsewhere ? [t.fromConversation(elsewhere.title ?? shortId(elsewhere.threadId), elsewhere.turn)] : []].join("\n");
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
          target: href ? "_blank" : void 0,
          rel: "noopener noreferrer",
          "data-ref": ref.key,
          "aria-label": `${t.kind[ref.kind] ?? ref.kind} #${ref.number}${ref.title ? ` ${ref.title}` : ""}`
        },
        on: {
          click: () => {
            ctx.actions.seen(ref.key);
            ctx.actions.followed();
          }
        }
      }),
      h("span", { class: "news-what", text: t.reason(activity.reason) }),
      h("span", { class: "news-age", text: t.ago(activity.at, now), title: t.date(activity.at) }),
      elsewhere && ctx.actions.openFrom ? h("button", { class: "btn small", text: t.openConversation, attrs: { type: "button", "data-open-from": elsewhere.threadId }, on: { click: () => ctx.actions.openFrom(ref) } }) : null,
      h("button", { class: "btn small seen", text: t.seen, attrs: { type: "button" }, on: { click: () => ctx.actions.seen(ref.key) } })
    );
  }
  function spinoffs(view, ctx) {
    const { h, t } = ctx;
    const open = view.spinoffs.filter((spinoff) => spinoff.state === "open");
    if (!open.length) return null;
    return h(
      "div",
      { class: "spinoffs", attrs: { "data-section": "spinoffs" } },
      ...open.map(
        (spinoff) => h(
          "div",
          { class: "spinoff", attrs: { "data-spinoff": spinoff.id } },
          h(
            "div",
            { class: "spinoff-line" },
            h("span", { class: "g", text: "\u21B3", attrs: { "aria-hidden": "true" } }),
            h("span", { class: "spinoff-label", text: t.spinoffs }),
            h("span", { class: "spinoff-text", text: spinoff.text })
          ),
          h(
            "div",
            { class: "spinoff-actions" },
            spawnButton(ctx, spinoff.id, () => ({ spinoffId: spinoff.id, text: spinoff.text })),
            h("button", { class: "btn small keep", text: t.keepHere, attrs: { type: "button", disabled: ctx.compose.busy ? "" : void 0 }, on: { click: () => ctx.actions.keep(spinoff.id) } }),
            dismissButton(ctx, spinoff.id)
          )
        )
      )
    );
  }
  function spawnButton(ctx, key, target) {
    const { h, t } = ctx;
    const { armed, busy } = ctx.compose;
    const mine = armed === key;
    const uploading = ctx.compose.uploading;
    return h("button", {
      class: `btn small spawn${mine ? " armed" : ""}`,
      text: mine && busy ? uploading !== void 0 ? t.uploading(uploading) : t.spawning : mine ? t.confirm : t.spawnChild,
      attrs: { type: "button", "data-spawn": key, "data-confirm": mine && !busy ? "" : void 0, disabled: busy ? "" : void 0 },
      on: {
        click: () => {
          const what = target();
          if (what) ctx.actions.spawn(what, key);
        }
      }
    });
  }
  function dismissButton(ctx, spinoffId) {
    const { h, t } = ctx;
    const mine = ctx.compose.armed === `dismiss:${spinoffId}`;
    return h("button", {
      class: `btn small dismiss${mine ? " armed" : ""}`,
      text: mine ? t.confirm : t.dismiss,
      attrs: { type: "button", "data-dismiss": spinoffId, "data-confirm": mine ? "" : void 0, disabled: ctx.compose.busy ? "" : void 0 },
      on: { click: () => ctx.actions.dismiss(spinoffId) }
    });
  }
  var unseen = (ref) => ref.activity?.unseen === true;
  function disclosure(view, ctx) {
    const { h, t } = ctx;
    const items = [];
    if (view.milestones.length || !view.draft && view.now) items.push(["milestones", t.milestones, view.progress.total > 0 ? `${view.progress.done}/${view.progress.total}` : "", false]);
    if (view.children.length) items.push(["children", t.childrenShort, String(view.children.length), false]);
    if (view.refs.length) items.push(["refs", t.refsShort, String(view.refs.length), view.refs.some(unseen)]);
    if (!items.length) return null;
    return h(
      "div",
      { class: "more-row" },
      ...items.map(([section2, label, count, news]) => {
        const open = ctx.open === section2;
        return h(
          "button",
          {
            class: "disclose",
            attrs: { type: "button", "data-disclose": section2, "aria-expanded": String(open), "aria-controls": `sb-${section2}`, "data-news": news ? "" : void 0 },
            on: { click: () => ctx.actions.disclose(section2) }
          },
          h("span", { class: "g", text: open ? "\u25BE" : "\u25B8", attrs: { "aria-hidden": "true" } }),
          news ? h("span", { class: "pix", attrs: { "aria-hidden": "true" } }) : null,
          h("span", { class: "label", text: label }),
          count ? h("b", { class: "count", text: count }) : null,
          news ? h("span", { class: "sr-only", text: t.hasNews }) : null
        );
      })
    );
  }
  function section(view, ctx) {
    if (ctx.open === "milestones") return timeline(view, ctx);
    if (ctx.open === "children") return children(view, ctx);
    if (ctx.open === "refs") return refs(view, ctx);
    return null;
  }
  function region(ctx, role, label, ...children2) {
    return ctx.h("section", { class: "section", attrs: { "data-section": role, id: `sb-${role}`, role: "region", "aria-label": label } }, ...children2);
  }
  function moreButton(ctx, text, what) {
    return ctx.h("button", {
      class: "more",
      text,
      attrs: { type: "button", "data-expand": what },
      on: { click: () => ctx.actions.expand(what) }
    });
  }
  function timeline(view, ctx) {
    const { h, t } = ctx;
    const milestones = view.milestones;
    if (!milestones.length) {
      if (view.draft || !view.now) return null;
      return region(ctx, "milestones", t.milestones, h("ul", { class: "tasks" }, taskRow({ id: "now", text: view.now.text, done: false, at: view.now.at }, true, ctx)));
    }
    let leading = 0;
    while (leading < milestones.length && milestones[leading]?.state === "done") leading += 1;
    const over = Math.min(leading, milestones.length - MILESTONES_SHOWN);
    const folded = !ctx.expanded.has("milestones") && over > 1 ? over : 0;
    return region(
      ctx,
      "milestones",
      t.milestones,
      folded ? moreButton(ctx, t.earlierMilestones(folded), "milestones") : null,
      h("ol", { class: "tree" }, ...milestones.slice(folded).map((milestone) => milestoneRow(milestone, view, ctx)))
    );
  }
  function milestoneRow(milestone, view, ctx) {
    const { h, t } = ctx;
    const mark = milestone.state === "done" ? "\u2713" : milestone.state === "current" ? "\u25CF" : "\u25CB";
    const when = milestone.state === "done" && milestone.doneAt ? t.reachedAt(t.date(milestone.doneAt)) : void 0;
    return h(
      "li",
      { class: "ms", title: when, attrs: { "data-state": milestone.state, "data-id": milestone.id } },
      h("span", { class: "mark", text: mark, attrs: { "aria-hidden": "true" } }),
      h("div", { class: "ms-body" }, h("span", { class: "ms-title", text: milestone.title }), milestone.state === "current" ? tasksOf(milestone, view, ctx) : null)
    );
  }
  function tasksOf(milestone, view, ctx) {
    const tasks = Array.isArray(milestone.tasks) ? milestone.tasks : [];
    const nowText = view.now?.text.trim();
    const nowIndex = nowText ? tasks.findIndex((task) => !task.done && task.text.trim() === nowText) : -1;
    const doneCount = tasks.filter((task) => task.done).length;
    const folded = !ctx.expanded.has("tasks") && doneCount > DONE_TASKS_SHOWN + 1 ? doneCount - DONE_TASKS_SHOWN : 0;
    const rows = [];
    let skipped = 0;
    tasks.forEach((task, index) => {
      if (task.done && skipped < folded) {
        skipped += 1;
        return;
      }
      rows.push(taskRow(task, index === nowIndex, ctx));
    });
    if (view.now && nowIndex < 0) rows.push(taskRow({ id: "now", text: view.now.text, done: false, at: view.now.at }, true, ctx));
    if (!rows.length) return null;
    const list = ctx.h("ul", { class: "tasks" }, ...rows);
    return folded ? ctx.h("div", null, moreButton(ctx, ctx.t.earlierTasks(folded), "tasks"), list) : list;
  }
  function taskRow(task, isNow, ctx) {
    const { h, t } = ctx;
    const kind = task.done ? "done" : isNow ? "now" : task.threadId ? "child" : "open";
    const mark = { done: "\u2713", now: "\u25B8", child: "\u21B3", open: "\u25CB" }[kind];
    const childId = task.threadId;
    const childTitle = childId ? task.threadTitle ?? shortId(childId) : void 0;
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
        childId && childTitle ? h("button", {
          class: "task-child",
          text: t.inChild(childTitle),
          title: t.open(childTitle),
          attrs: { type: "button", "data-thread": childId },
          on: { click: () => ctx.actions.open(childId) }
        }) : null
      )
    );
  }
  function children(view, ctx) {
    const { h, t } = ctx;
    if (!view.children.length) return null;
    const shown = ctx.expanded.has("children") ? view.children : view.children.slice(0, CHILDREN_SHOWN);
    const rest = view.children.length - shown.length;
    return region(
      ctx,
      "children",
      t.children(view.children.length),
      ...shown.map((child) => {
        const meta = [child.current, child.progress?.total ? `${child.progress.done}/${child.progress.total}` : null, child.draft ? t.draft : null].filter(Boolean).join(" \xB7 ");
        return h(
          "button",
          {
            class: "child",
            attrs: { type: "button", "data-thread": child.threadId, "aria-label": [t.open(child.title), t.live[child.threadStatus], meta].filter(Boolean).join(" \xB7 ") },
            on: { click: () => ctx.actions.open(child.threadId, child.hostId) }
          },
          h("span", { class: "g", text: LIVE_GLYPH[child.threadStatus], title: t.live[child.threadStatus], attrs: { "data-status": child.threadStatus, "aria-hidden": "true" } }),
          h("span", { class: "child-body" }, h("span", { class: "child-title", text: child.title }), meta ? h("span", { class: "child-meta", text: meta }) : null)
        );
      }),
      rest > 0 ? moreButton(ctx, t.moreChildren(rest), "children") : null
    );
  }
  function refs(view, ctx) {
    const { t } = ctx;
    if (!view.refs.length) return null;
    const ordered = [...view.refs.filter(unseen), ...view.refs.filter((ref) => !unseen(ref))];
    const shown = ctx.expanded.has("refs") ? ordered : ordered.slice(0, Math.max(REFS_SHOWN, ordered.filter(unseen).length));
    const rest = ordered.length - shown.length;
    return region(ctx, "refs", t.refs, ...shown.map((ref) => refRow(ref, ctx)), rest > 0 ? moreButton(ctx, t.moreRefs(rest), "refs") : null);
  }
  function refRow(ref, ctx) {
    const { h, t, now } = ctx;
    const state = ref.state ?? "unknown";
    const href = /^https:\/\//iu.test(ref.url) ? ref.url : void 0;
    const news = unseen(ref) ? ref.activity : void 0;
    return h(
      "div",
      { class: "ref", attrs: { "data-ref": ref.key, "data-news": news ? "" : void 0 } },
      h(
        "a",
        {
          class: "ref-link",
          attrs: { href, target: href ? "_blank" : void 0, rel: "noopener noreferrer", "data-ref": ref.key },
          on: {
            click: () => {
              if (news) ctx.actions.seen(ref.key);
              ctx.actions.followed();
            }
          }
        },
        h("span", { class: "ref-number", text: `${t.kind[ref.kind] ?? ref.kind} #${ref.number}` }),
        h("span", { class: "ref-title", text: ref.title ?? ref.repo }),
        h("span", { class: "ref-state", text: t.refState[state] ?? state, attrs: { "data-state": state } })
      ),
      news ? h(
        "div",
        { class: "ref-news" },
        h("span", { class: "pix", attrs: { "aria-hidden": "true" } }),
        h("span", { class: "ref-what", text: t.reason(news.reason) }),
        h("span", { class: "ref-age", text: t.ago(news.at, now), title: t.date(news.at) }),
        h("button", { class: "btn small seen", text: t.seen, attrs: { type: "button", "data-seen": ref.key }, on: { click: () => ctx.actions.seen(ref.key) } })
      ) : null
    );
  }
  function alert(ctx, className, failure, text = failure.message) {
    return ctx.h("div", { class: `compose-result ${className}`.trim(), title: failure.cause, attrs: { role: "alert" }, text });
  }
  function compose(ctx) {
    const { h, t } = ctx;
    const state = ctx.compose;
    const notes = [];
    const result = state.result;
    if (result?.ok)
      notes.push(
        h(
          "div",
          { class: "compose-result", attrs: { "data-ok": "" } },
          h("span", { text: t.spawned(result.title) }),
          h("button", { class: "btn small", text: t.openIt, attrs: { type: "button" }, on: { click: () => ctx.actions.open(result.childThreadId, result.hostId) } })
        )
      );
    else if (result?.pending) notes.push(h("div", { class: "compose-result", attrs: { "data-pending": "" }, text: result.message }));
    else if (result) notes.push(alert(ctx, "", result, t.spawnFailed(result.message)));
    if (ctx.summaryRefused) notes.push(alert(ctx, "summary-refused", { message: t.noSummarizer }));
    if (ctx.summaryFailed) notes.push(alert(ctx, "summary-refused", ctx.summaryFailed));
    if (ctx.changeFailed) notes.push(alert(ctx, "change-failed", ctx.changeFailed));
    if (!state.open) return notes.length ? h("div", { class: "compose" }, ...notes) : null;
    const input = h("input", {
      class: "compose-input",
      attrs: { type: "text", placeholder: t.newChildHint, "aria-label": t.newChildHint, maxlength: "200", disabled: state.busy ? "" : void 0 }
    });
    input.value = state.text;
    input.addEventListener("input", () => ctx.actions.type(input.value));
    input.addEventListener("keydown", (event) => {
      if (event.isComposing || event.key !== "Enter") return;
      event.preventDefault();
      const text = input.value.trim();
      if (text) ctx.actions.spawn({ text }, "new");
    });
    const attach = ctx.remote ? null : h("button", {
      class: "btn small attach",
      text: t.attachShort,
      attrs: { type: "button", "aria-label": t.attach, disabled: state.busy ? "" : void 0 },
      on: { click: () => ctx.actions.attach() }
    });
    const notice = state.notice ?? (ctx.remote ? t.remoteFiles : void 0);
    return h(
      "div",
      { class: "compose", attrs: { "data-open": "", "data-remote": ctx.remote ? "" : void 0 } },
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
        h("button", { class: "btn small", text: t.cancel, attrs: { type: "button", disabled: state.busy ? "" : void 0 }, on: { click: () => ctx.actions.compose(false) } })
      )
    );
  }
  function attachmentRow(file, ctx) {
    const { h, t } = ctx;
    return h(
      "li",
      { class: "attachment", title: file.name, attrs: { "data-kind": file.kind, "data-file": file.id } },
      h("span", { class: "attachment-icon", text: t.fileKind[file.kind] }),
      h("span", { class: "attachment-name", text: file.name }),
      h("span", { class: "attachment-size", text: formatSize(file.size) }),
      h("button", {
        class: "attachment-remove",
        text: "\xD7",
        title: t.detach(file.name),
        attrs: { type: "button", "aria-label": t.detach(file.name), disabled: ctx.compose.busy ? "" : void 0 },
        on: { click: () => ctx.actions.detach(file.id) }
      })
    );
  }
  function footer(view, ctx) {
    const { h, t, now } = ctx;
    const folder = view.workspace?.toLowerCase();
    const tags = (view.shownTags ?? []).filter((tag) => tag.toLowerCase() !== folder).slice(0, TAGS_SHOWN);
    const last = view.summary ? `${t.summarized(t.time(view.summary.at, now))} \xB7 ${view.summary.model}` : void 0;
    const tip = [view.draft ? t.summarizeNow : t.resummarize, ...last ? [last] : []].join("\n");
    const list = tags.map((tag) => `#${tag}`).join(" ");
    return h(
      "div",
      { class: "foot" },
      h("button", {
        class: "link compose-open",
        text: t.newChild,
        attrs: { type: "button", "aria-expanded": String(ctx.compose.open) },
        on: { click: () => ctx.actions.compose(!ctx.compose.open) }
      }),
      h("button", {
        class: "link resummarize",
        text: ctx.summarizing ? t.summarizing : t.summarize,
        title: tip,
        attrs: { type: "button", disabled: ctx.summarizing ? "" : void 0 },
        on: { click: () => ctx.actions.summarize() }
      }),
      tags.length ? h("span", { class: "tags", attrs: { "data-full": list } }, ...tags.map((tag) => h("span", { class: "tag", text: `#${tag}` }))) : null
    );
  }

  // src/core/conversation.ts
  var V2_LIMITS = {
    title: 120,
    tags: 8,
    tag: 24,
    milestones: 30,
    tasks: 60,
    spinoffs: 30
  };

  // src/ui/i18n.ts
  function errorDetail(message) {
    return message.replace(/^\[[A-Z_]+\]\s*/u, "");
  }
  var MAX_FILE = formatSize(ATTACH_MAX_FILE_BYTES);
  var MAX_TOTAL = formatSize(ATTACH_MAX_TOTAL_BYTES);
  var ZH_ERRORS = {
    INVALID_ARGUMENT: (detail) => `\u6CA1\u6709\u6539\u6210\uFF1A${detail}`,
    EMPTY_TEXT: () => "\u6CA1\u6709\u6539\u6210\uFF1A\u5185\u5BB9\u4E3A\u7A7A",
    NO_THREAD: () => "\u627E\u4E0D\u5230\u8FD9\u4E2A\u5BF9\u8BDD",
    NO_MAINLINE: () => "\u672C\u5BF9\u8BDD\u8FD8\u6CA1\u6709\u4E3B\u7EBF",
    NO_CURRENT_MILESTONE: () => "\u6CA1\u6709\u5F53\u524D\u91CC\u7A0B\u7891\u53EF\u4EE5\u8FBE\u6210",
    UNKNOWN_ITEM: () => "\u8FD9\u4E00\u9879\u5DF2\u7ECF\u4E0D\u5B58\u5728\u4E86",
    MILESTONE_EXISTS: () => "\u6CA1\u6709\u6539\u6210\uFF1A\u8FD9\u4E2A\u91CC\u7A0B\u7891\u5DF2\u7ECF\u6709\u4E86",
    MILESTONE_LIMIT: () => `\u4E00\u6761\u4E3B\u7EBF\u6700\u591A ${V2_LIMITS.milestones} \u4E2A\u91CC\u7A0B\u7891\uFF0C\u8BF7\u5148\u5220\u6389\u4E0D\u7528\u7684\u91CC\u7A0B\u7891`,
    LOCKED: () => "\u4E3B\u7EBF\u6570\u636E\u6B63\u5728\u5199\u5165\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5",
    STATE_FULL: () => "\u4E3B\u7EBF\u6570\u636E\u5DF2\u6EE1\uFF0C\u8BF7\u5728\u603B\u89C8\u9875\u5220\u9664\u4E0D\u7528\u7684\u4E3B\u7EBF",
    FAVORITES_FULL: () => "\u6536\u85CF\u5DF2\u6EE1\uFF0C\u8BF7\u5728\u603B\u89C8\u9875\u300C\u6536\u85CF\u300D\u91CC\u5220\u9664\u4E0D\u7528\u7684\u6536\u85CF",
    FILE_FULL: (detail) => `\u6570\u636E\u6587\u4EF6\u5DF2\u6EE1\uFF0C\u8FD9\u6B21\u6CA1\u6709\u4FDD\u5B58\uFF08${detail}\uFF09`,
    TOO_LARGE: (detail) => `\u8D85\u51FA\u4E0A\u9650\uFF1A${detail}`,
    ATTACHMENT_TOO_LARGE: () => `\u5355\u4E2A\u9644\u4EF6\u4E0D\u80FD\u8D85\u8FC7 ${MAX_FILE}`,
    TOO_MANY_ATTACHMENTS: () => `\u6700\u591A\u9644\u5E26 ${ATTACH_MAX_FILES} \u4E2A\u6587\u4EF6`,
    UPLOADS_BUSY: () => "\u7B49\u7740\u53D1\u9001\u7684\u9644\u4EF6\u592A\u591A\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5",
    CHILD_FILES_TOO_LARGE: () => `\u4E00\u4E2A\u5B50\u5BF9\u8BDD\u7684\u9644\u4EF6\u5408\u8BA1\u4E0D\u80FD\u8D85\u8FC7 ${MAX_TOTAL}`,
    NO_SUMMARIZER: () => "\u6CA1\u6709\u51DD\u7EC3\uFF1A\u8FD9\u4E2A Agent \u7684\u5BF9\u8BDD\u6309\u8BBE\u7F6E\u4E0D\u53D1\u7ED9\u6A21\u578B\uFF1B\u8981\u51DD\u7EC3\uFF0C\u5148\u5728\u603B\u89C8\u9875\u300C\u8BBE\u7F6E\u300D\u91CC\u4E3A\u5176\u4ED6 Agent \u9009\u4E00\u4E2A\u6A21\u578B",
    UNAVAILABLE: (detail) => `\u6539\u4E0D\u4E86 Agent \u534F\u4F5C\uFF1A${detail}`,
    NEWER_VERSION: () => "\u6570\u636E\u6587\u4EF6\u662F\u66F4\u65B0\u7248\u672C\u7684\u7B2C\u4E8C\u5927\u8111\u63D2\u4EF6\u5199\u7684\uFF0C\u8FD9\u91CC\u6CA1\u6709\u6539\u52A8\u5B83\uFF1B\u8BF7\u66F4\u65B0\u63D2\u4EF6",
    PENDING: () => "codexhost \u8FD8\u6CA1\u7B54\u590D\uFF0C\u5B50\u5BF9\u8BDD\u53EF\u80FD\u8FD8\u5728\u6253\u5F00\uFF0C\u5148\u4E0D\u8981\u518D\u70B9",
    REMOTE_ATTACHMENTS: () => "\u8FD9\u4E2A\u5BF9\u8BDD\u5728\u53E6\u4E00\u53F0\u7535\u8111\u4E0A\uFF0C\u5B50\u5BF9\u8BDD\u4E0D\u80FD\u9644\u5E26\u672C\u673A\u7684\u6587\u4EF6"
  };
  var EN_ERRORS = {
    INVALID_ARGUMENT: (detail) => `Not changed: ${detail}`,
    EMPTY_TEXT: () => "Not changed: the text is empty",
    NO_THREAD: () => "That conversation cannot be found",
    NO_MAINLINE: () => "This conversation has no mainline",
    NO_CURRENT_MILESTONE: () => "There is no current milestone to reach",
    UNKNOWN_ITEM: () => "That item no longer exists",
    MILESTONE_EXISTS: () => "Not changed: that milestone exists already",
    MILESTONE_LIMIT: () => `A mainline has at most ${V2_LIMITS.milestones} milestones; delete one you no longer need first`,
    LOCKED: () => "The mainline data is being written; try again in a moment",
    STATE_FULL: () => "The mainline data is full; delete mainlines you no longer need in the overview",
    FAVORITES_FULL: () => "The saved passages are full; delete ones you no longer need in the overview's Favorites tab",
    FILE_FULL: (detail) => `A data file is full; nothing was saved (${detail})`,
    TOO_LARGE: (detail) => `Over the limit: ${detail}`,
    ATTACHMENT_TOO_LARGE: () => `One attachment may be ${MAX_FILE} at most`,
    TOO_MANY_ATTACHMENTS: () => `At most ${ATTACH_MAX_FILES} files`,
    UPLOADS_BUSY: () => "Too many files are waiting to be sent; try again in a moment",
    CHILD_FILES_TOO_LARGE: () => `The files of one child conversation may add up to ${MAX_TOTAL} at most`,
    NO_SUMMARIZER: () => "Not summarized: the settings send this agent's conversations to no model; choose one for other agents in the overview's Settings first",
    UNAVAILABLE: (detail) => `The agent integration cannot be changed: ${detail}`,
    NEWER_VERSION: () => "A data file was written by a newer version of Second Brain and was left as it is; update the extension",
    PENDING: () => "No answer from codexhost yet; the child may still be opening, do not select it again",
    REMOTE_ATTACHMENTS: () => "This conversation is on another computer: no files from this one can go along"
  };
  function errorText(table, fallback, code, message) {
    const detail = errorDetail(message);
    return isErrorCode(code) ? table[code](detail) : fallback(detail);
  }
  var zh = {
    mainline: "\u4E3B\u7EBF",
    doing: "\u6B63\u5728\u505A",
    noMainline: "\u672C\u5BF9\u8BDD\u8FD8\u6CA1\u6709\u4E3B\u7EBF",
    offline: "\u7B2C\u4E8C\u5927\u8111\u7684\u540E\u53F0\u672A\u8FDE\u63A5\uFF0C\u6B63\u5728\u91CD\u8BD5",
    error: (code, message) => errorText(ZH_ERRORS, (detail) => `\u64CD\u4F5C\u6CA1\u6709\u6210\u529F\uFF1A${detail}`, code, message),
    labelled: (label, text) => `${label}\uFF1A${text}`,
    joinParts: (parts) => parts.join("\uFF0C"),
    cardLabel: (title) => `\u4E3B\u7EBF\uFF1A${title}`,
    newsOne: (number) => `#${number} \u6709\u65B0\u52A8\u6001`,
    newsMany: (n) => `${n} \u4E2A PR/Issue \u6709\u65B0\u52A8\u6001`,
    news: "PR \u4E0E Issue \u65B0\u52A8\u6001",
    reason: (reason) => ({
      comment: "\u6709\u65B0\u8BC4\u8BBA",
      review: "\u6709\u65B0\u8BC4\u5BA1",
      approved: "\u8BC4\u5BA1\u901A\u8FC7",
      changes_requested: "\u8981\u6C42\u4FEE\u6539",
      merged: "\u5DF2\u5408\u5E76",
      closed: "\u5DF2\u5173\u95ED",
      reopened: "\u91CD\u65B0\u6253\u5F00",
      review_requested: "\u8BF7\u4F60 review",
      mention: "\u63D0\u5230\u4E86\u4F60",
      author: "\u6709\u65B0\u52A8\u6001",
      state_change: "\u72B6\u6001\u53D8\u4E86",
      assign: "\u6307\u6D3E\u7ED9\u4F60",
      ci_activity: "CI \u6709\u7ED3\u679C",
      manual: "\u6709\u65B0\u52A8\u6001",
      subscribed: "\u6709\u65B0\u52A8\u6001",
      team_mention: "\u63D0\u5230\u4E86\u4F60\u7684\u56E2\u961F"
    })[reason] ?? "\u6709\u65B0\u52A8\u6001",
    draftLabel: "\u672A\u51DD\u7EC3",
    milestones: "\u91CC\u7A0B\u7891",
    progress: (done, total) => `${done}/${total}`
  };
  var en = {
    mainline: "Mainline",
    doing: "Doing",
    noMainline: "This conversation has no mainline",
    offline: "Second Brain's backend is unreachable, retrying",
    error: (code, message) => errorText(EN_ERRORS, (detail) => `That did not work: ${detail}`, code, message),
    labelled: (label, text) => `${label}: ${text}`,
    joinParts: (parts) => parts.join(", "),
    cardLabel: (title) => `Mainline: ${title}`,
    newsOne: (number) => `#${number} has news`,
    newsMany: (n) => `${n} PRs or issues have news`,
    news: "PR and issue news",
    reason: (reason) => ({
      comment: "New comment",
      review: "New review",
      approved: "Approved",
      changes_requested: "Changes requested",
      merged: "Merged",
      closed: "Closed",
      reopened: "Reopened",
      review_requested: "Review requested",
      mention: "You were mentioned",
      author: "New activity",
      state_change: "State changed",
      assign: "Assigned to you",
      ci_activity: "CI finished",
      manual: "New activity",
      subscribed: "New activity",
      team_mention: "Your team was mentioned"
    })[reason] ?? "New activity",
    draftLabel: "Not summarized",
    milestones: "Milestones",
    progress: (done, total) => `${done}/${total}`
  };
  function strings(locale) {
    return locale === "zh-CN" ? zh : en;
  }

  // src/ui/hover/strings.ts
  var HOST_STATES_ZH = { connected: "\u5DF2\u8FDE\u63A5", connecting: "\u8FDE\u63A5\u4E2D", "auth-error": "\u8BA4\u8BC1\u5931\u8D25", offline: "\u79BB\u7EBF", disabled: "\u5DF2\u505C\u7528", unknown: "\u72B6\u6001\u672A\u77E5" };
  var HOST_STATES_EN = { connected: "Connected", connecting: "Connecting", "auth-error": "Auth error", offline: "Offline", disabled: "Disabled", unknown: "State unknown" };
  var REASONS_ZH = {
    comment: "\u6709\u65B0\u8BC4\u8BBA",
    review: "\u6709\u65B0\u8BC4\u5BA1",
    approved: "\u8BC4\u5BA1\u901A\u8FC7",
    changes_requested: "\u8981\u6C42\u4FEE\u6539",
    merged: "\u5DF2\u5408\u5E76",
    closed: "\u5DF2\u5173\u95ED",
    reopened: "\u91CD\u65B0\u6253\u5F00",
    review_requested: "\u8BF7\u4F60 review",
    mention: "\u63D0\u5230\u4E86\u4F60",
    state_change: "\u72B6\u6001\u53D8\u4E86",
    assign: "\u6307\u6D3E\u7ED9\u4F60",
    ci_activity: "CI \u6709\u7ED3\u679C",
    team_mention: "\u63D0\u5230\u4E86\u4F60\u7684\u56E2\u961F"
  };
  var REASONS_EN = {
    comment: "New comment",
    review: "New review",
    approved: "Approved",
    changes_requested: "Changes requested",
    merged: "Merged",
    closed: "Closed",
    reopened: "Reopened",
    review_requested: "Review requested",
    mention: "You were mentioned",
    state_change: "State changed",
    assign: "Assigned to you",
    ci_activity: "CI finished",
    team_mention: "Your team was mentioned"
  };
  function relative(at, now, locale) {
    const zh4 = locale === "zh-CN";
    const minutes = Math.round((now - at) / 6e4);
    if (minutes < 1) return zh4 ? "\u521A\u521A" : "just now";
    if (minutes < 60) return zh4 ? `${minutes} \u5206\u949F\u524D` : `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return zh4 ? `${hours} \u5C0F\u65F6\u524D` : `${hours} h ago`;
    const days = Math.round(hours / 24);
    if (days < 7) return zh4 ? `${days} \u5929\u524D` : `${days} d ago`;
    const date = new Date(at);
    return zh4 ? `${date.getMonth() + 1}\u6708${date.getDate()}\u65E5` : date.toLocaleDateString("en", { month: "short", day: "numeric" });
  }
  function short(at, now, locale) {
    const minutes = Math.round((now - at) / 6e4);
    if (minutes < 1) return locale === "zh-CN" ? "\u521A\u521A" : "now";
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.round(hours / 24);
    if (days < 7) return `${days}d`;
    const date = new Date(at);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }
  var plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  var zh2 = {
    locale: "zh-CN",
    draft: "\u672A\u51DD\u7EC3",
    state: { failed: "\u5931\u8D25", waiting: "\u7B49\u4F60\u5904\u7406", running: "\u8FD0\u884C\u4E2D", summarizing: "\u51DD\u7EC3\u4E2D", done: "\u5DF2\u5B8C\u6210", paused: "\u5DF2\u6682\u505C", idle: "\u7A7A\u95F2", error: "\u8BFB\u53D6\u5931\u8D25" },
    live: { running: "\u8FD0\u884C\u4E2D", waiting: "\u7B49\u4F60\u5904\u7406", failed: "\u4E0A\u4E00\u8F6E\u5931\u8D25", idle: "\u7A7A\u95F2", unknown: "\u72B6\u6001\u672A\u77E5" },
    now: "\u73B0\u5728",
    next: "\u63A5\u7740",
    last: "\u521A\u624D",
    asked: "\u8BF7\u6C42",
    origin: "\u8D77\u56E0",
    from: "\u6765\u81EA",
    related: "\u5173\u8054",
    titleLabel: "\u6807\u9898",
    clipName: (label, text, open) => `${label}\uFF1A${text}\uFF08${open ? "\u6536\u8D77" : "\u663E\u793A\u5168\u90E8"}\uFF09`,
    hasNews: "\u6709\u65B0\u52A8\u6001",
    milestones: "\u91CC\u7A0B\u7891",
    noMilestones: "\u8FD8\u6CA1\u6709\u8BB0\u5F55\u91CC\u7A0B\u7891",
    doing: "\u6B63\u5728\u505A",
    inChild: (title) => `\u5B50\u5BF9\u8BDD\u300C${title}\u300D`,
    earlierMilestones: (count) => `\u8FD8\u6709 ${count} \u4E2A\u66F4\u65E9\u7684\u91CC\u7A0B\u7891`,
    earlierTasks: (count) => `\u8FD8\u6709 ${count} \u9879\u5DF2\u5B8C\u6210`,
    reachedAt: (date) => `\u8FBE\u6210\u4E8E ${date}`,
    progress: (done, total) => `${total} \u4E2A\u91CC\u7A0B\u7891\u5DF2\u8FBE\u6210 ${done} \u4E2A`,
    children: (count) => `\u5B50\u5BF9\u8BDD\uFF08${count}\uFF09`,
    childrenShort: "\u5B50\u5BF9\u8BDD",
    moreChildren: (count) => `\u8FD8\u6709 ${count} \u4E2A\u5B50\u5BF9\u8BDD`,
    refs: "PR \u4E0E Issue",
    refsShort: "PR/Issue",
    moreRefs: (count) => `\u8FD8\u6709 ${count} \u4E2A`,
    kind: { pr: "PR", issue: "Issue" },
    refState: { open: "\u8FDB\u884C\u4E2D", closed: "\u5DF2\u5173\u95ED", merged: "\u5DF2\u5408\u5E76", unknown: "\u72B6\u6001\u5F85\u786E\u8BA4" },
    loading: "\u6B63\u5728\u8BFB\u53D6\u2026",
    failed: (message) => `\u8BFB\u53D6\u5931\u8D25\uFF1A${message}`,
    noThread: "\u627E\u4E0D\u5230\u8FD9\u4E2A\u5BF9\u8BDD",
    badResponse: "\u540E\u53F0\u8FD4\u56DE\u7684\u6570\u636E\u65E0\u6CD5\u8BC6\u522B",
    unknownError: "\u540E\u53F0\u6CA1\u6709\u5B8C\u6210\u8FD9\u6B21\u8BF7\u6C42",
    open: (title) => `\u6253\u5F00\u300C${title}\u300D`,
    spinoffs: "\u5F15\u7533\u95EE\u9898",
    spawnChild: "\u5F00\u5B50\u5BF9\u8BDD",
    keepHere: "\u672C\u5BF9\u8BDD\u5904\u7406",
    dismiss: "\u5FFD\u7565",
    newChild: "+ \u5B50\u5BF9\u8BDD",
    newChildHint: "\u65B0\u95EE\u9898\u4E00\u53E5\u8BDD\uFF0C\u4F8B\u5982\uFF1A\u89C6\u9891\u70B9\u4E0D\u5F00",
    confirm: "\u518D\u70B9\u4E00\u6B21\u786E\u8BA4",
    cancel: "\u53D6\u6D88",
    spawning: "\u6B63\u5728\u5F00\u5B50\u5BF9\u8BDD\u2026",
    spawned: (title) => `\u5DF2\u5F00\u5B50\u5BF9\u8BDD\u300C${title}\u300D`,
    spawnFailed: (message) => `\u6CA1\u6709\u5F00\u6210\uFF1A${message}`,
    spawnPending: "\u6B63\u5728\u6253\u5F00\u5B50\u5BF9\u8BDD\uFF1Acodexhost \u8FD8\u6CA1\u7B54\u590D\uFF0C\u5148\u4E0D\u8981\u518D\u70B9",
    armed: (label) => `${label}\uFF1A3 \u79D2\u5185\u518D\u70B9\u4E00\u6B21\u786E\u8BA4`,
    openIt: "\u6253\u5F00",
    changeFailed: (message) => `\u6CA1\u6709\u6539\u6210\uFF1A${message}`,
    news: "PR \u4E0E Issue \u65B0\u52A8\u6001",
    moreNews: (count) => `\u8FD8\u6709 ${count} \u6761\u65B0\u52A8\u6001`,
    reason: (reason) => REASONS_ZH[reason] ?? "\u6709\u65B0\u52A8\u6001",
    seen: "\u77E5\u9053\u4E86",
    summary: (count) => `${count} \u6761 PR \u4E0E Issue \u65B0\u52A8\u6001`,
    openConversation: "\u6253\u5F00\u5BF9\u8BDD",
    fromConversation: (title, turn) => turn > 0 ? `\u6765\u81EA\u5BF9\u8BDD\u300C${title}\u300D\u7B2C ${turn} \u8F6E` : `\u6765\u81EA\u5BF9\u8BDD\u300C${title}\u300D`,
    summarized: (time) => `\u6A21\u578B\u51DD\u7EC3 \xB7 ${time}`,
    summarize: "\u21BB \u51DD\u7EC3",
    resummarize: "\u91CD\u65B0\u51DD\u7EC3",
    summarizeNow: "\u7ACB\u5373\u51DD\u7EC3",
    summarizing: "\u51DD\u7EC3\u4E2D\u2026",
    noSummarizer: "\u6CA1\u6709\u51DD\u7EC3\uFF1A\u8FD9\u4E2A Agent \u7684\u5BF9\u8BDD\u6309\u8BBE\u7F6E\u4E0D\u53D1\u7ED9\u6A21\u578B\uFF1B\u8981\u51DD\u7EC3\uFF0C\u5148\u5728\u603B\u89C8\u9875\u300C\u8BBE\u7F6E\u300D\u91CC\u4E3A\u5176\u4ED6 Agent \u9009\u4E00\u4E2A\u6A21\u578B\u3002",
    attach: "\u6DFB\u52A0\u7167\u7247\u3001\u6587\u4EF6\u6216\u89C6\u9891",
    attachShort: "+ \u9644\u4EF6",
    fileKind: { image: "\u56FE\u7247", video: "\u89C6\u9891", file: "\u6587\u4EF6" },
    detach: (name) => `\u79FB\u9664\u300C${name}\u300D`,
    uploading: (percent) => `\u6B63\u5728\u4E0A\u4F20\u9644\u4EF6 ${percent}%`,
    dropHere: "\u677E\u5F00\u5373\u53EF\u6DFB\u52A0\u9644\u4EF6",
    tooLarge: (name, limit) => `\u300C${name}\u300D\u8D85\u8FC7 ${limit}\uFF0C\u6CA1\u6709\u52A0\u4E0A`,
    tooMany: (count) => `\u6700\u591A\u9644\u5E26 ${count} \u4E2A\u6587\u4EF6`,
    tooMuch: (limit) => `\u9644\u4EF6\u5408\u8BA1\u4E0D\u80FD\u8D85\u8FC7 ${limit}`,
    host: (name, state) => `${name ?? "\u53E6\u4E00\u53F0\u7535\u8111"} \xB7 ${HOST_STATES_ZH[state]}`,
    folderLabel: "\u6587\u4EF6\u5939",
    folder: (name) => `\u6587\u4EF6\u5939\uFF1A${name}`,
    remoteFiles: "\u8FD9\u4E2A\u5BF9\u8BDD\u5728\u53E6\u4E00\u53F0\u7535\u8111\u4E0A\uFF0C\u5B50\u5BF9\u8BDD\u4E0D\u80FD\u9644\u5E26\u672C\u673A\u7684\u6587\u4EF6",
    time: (at, now) => relative(at, now, "zh-CN"),
    ago: (at, now) => short(at, now, "zh-CN"),
    date: (at) => new Date(at).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" })
  };
  var en2 = {
    locale: "en",
    draft: "Not summarized",
    state: { failed: "Failed", waiting: "Needs you", running: "Running", summarizing: "Summarizing", done: "Done", paused: "Paused", idle: "Idle", error: "Could not load" },
    live: { running: "Running", waiting: "Needs you", failed: "Last turn failed", idle: "Idle", unknown: "Unknown" },
    now: "Now",
    next: "Next",
    last: "Last",
    asked: "Asked",
    origin: "Origin",
    from: "From",
    related: "Linked",
    titleLabel: "Title",
    clipName: (label, text, open) => `${label}: ${text} (${open ? "show less" : "show all"})`,
    hasNews: "has news",
    milestones: "Milestones",
    noMilestones: "No milestones yet",
    doing: "Doing",
    inChild: (title) => `In child "${title}"`,
    earlierMilestones: (count) => plural(count, "earlier milestone"),
    earlierTasks: (count) => `${count} more done`,
    reachedAt: (date) => `Reached ${date}`,
    progress: (done, total) => `${done} of ${plural(total, "milestone")} reached`,
    children: (count) => `Child conversations (${count})`,
    childrenShort: "Children",
    moreChildren: (count) => `${count} more`,
    refs: "PRs and issues",
    refsShort: "PR/Issue",
    moreRefs: (count) => `${count} more`,
    kind: { pr: "PR", issue: "Issue" },
    refState: { open: "Open", closed: "Closed", merged: "Merged", unknown: "Status unknown" },
    loading: "Loading\u2026",
    failed: (message) => `Could not load: ${message}`,
    noThread: "This conversation was not found",
    badResponse: "The backend sent something unexpected",
    unknownError: "The backend did not finish the request",
    open: (title) => `Open "${title}"`,
    spinoffs: "Spin-off",
    spawnChild: "Open child",
    keepHere: "Handle here",
    dismiss: "Dismiss",
    newChild: "+ Child",
    newChildHint: "The new problem in one line",
    confirm: "Click again to confirm",
    cancel: "Cancel",
    spawning: "Opening the child conversation\u2026",
    spawned: (title) => `Opened child conversation "${title}"`,
    spawnFailed: (message) => `Could not open it: ${message}`,
    spawnPending: "Opening the child conversation: no answer from codexhost yet; do not select it again",
    armed: (label) => `${label}: click again within 3 seconds to confirm`,
    openIt: "Open",
    changeFailed: (message) => `Not changed: ${message}`,
    news: "PR and issue news",
    moreNews: (count) => `${count} more`,
    reason: (reason) => REASONS_EN[reason] ?? "New activity",
    seen: "Got it",
    summary: (count) => `${count} new on your PRs and issues`,
    openConversation: "Open conversation",
    fromConversation: (title, turn) => turn > 0 ? `From "${title}", turn ${turn}` : `From "${title}"`,
    summarized: (time) => `Summarized ${time}`,
    summarize: "\u21BB Summarize",
    resummarize: "Summarize again",
    summarizeNow: "Summarize now",
    summarizing: "Summarizing\u2026",
    noSummarizer: "Not summarized: the settings send this agent's conversations to no model; choose one for other agents in the overview's Settings first.",
    attach: "Add photos, files or videos",
    attachShort: "+ Files",
    fileKind: { image: "image", video: "video", file: "file" },
    detach: (name) => `Remove "${name}"`,
    uploading: (percent) => `Uploading ${percent}%`,
    dropHere: "Drop to attach",
    tooLarge: (name, limit) => `"${name}" is over ${limit} and was left out`,
    tooMany: (count) => `At most ${count} files`,
    tooMuch: (limit) => `Attachments may add up to ${limit} at most`,
    host: (name, state) => `${name ?? "Another computer"} \xB7 ${HOST_STATES_EN[state]}`,
    folderLabel: "Folder",
    folder: (name) => `Folder: ${name}`,
    remoteFiles: "This conversation is on another computer: no files from this one can go along",
    time: (at, now) => relative(at, now, "en"),
    ago: (at, now) => short(at, now, "en"),
    date: (at) => new Date(at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })
  };
  function hoverStrings(locale) {
    return locale === "zh-CN" ? zh2 : en2;
  }
  function hoverLocale(doc) {
    return localeOf(doc.documentElement.lang || doc.defaultView?.navigator.language);
  }

  // src/ui/hover/upload.ts
  var UPLOAD_PARALLEL = 3;
  function base64(bytes) {
    let binary = "";
    for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
    return btoa(binary);
  }
  function bytesOf(blob) {
    if (typeof blob.arrayBuffer === "function") return blob.arrayBuffer();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error ?? new Error("could not read the file"));
      reader.readAsArrayBuffer(blob);
    });
  }
  async function uploadFile(invoke, file, name, sent) {
    const begin = { name, size: file.size, ...file.type ? { type: file.type } : {} };
    const begun = await invoke("attach.begin", begin);
    const id = begun?.id;
    if (typeof id !== "string" || !id) throw new Error("the backend did not take the file");
    const offsets = [];
    for (let offset = 0; offset < file.size; offset += ATTACH_CHUNK_BYTES) offsets.push(offset);
    let next = 0;
    let failed = false;
    const worker = async () => {
      while (!failed && next < offsets.length) {
        const offset = offsets[next++];
        try {
          const piece = file.slice(offset, offset + ATTACH_CHUNK_BYTES);
          const chunk = { id, offset, data: base64(new Uint8Array(await bytesOf(piece))) };
          await invoke("attach.chunk", chunk);
          if (!failed) sent(piece.size);
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(UPLOAD_PARALLEL, offsets.length) }, worker));
    return id;
  }

  // src/ui/hover/session.ts
  var CONFIRM_MS = 3e3;
  var PICKER_GRACE_MS = 1e3;
  var SUMMARY_WAIT_MS = 3 * 6e4;
  var CAUSE_LENGTH = 300;
  var Said = class extends Error {
  };
  function describeError(error, t) {
    if (error instanceof Said) return { message: error.message };
    const code = errorCodeOf(error);
    const message = error instanceof Error ? error.message : String(error);
    const line = Array.from(errorDetail(message).split("\n")[0]?.trim() ?? "");
    const cause = line.length > CAUSE_LENGTH ? `${line.slice(0, CAUSE_LENGTH - 1).join("")}\u2026` : line.join("");
    const withCause = cause ? { cause } : {};
    if (code === "NO_THREAD") return { message: t.noThread, ...withCause };
    if (isErrorCode(code)) return { message: strings(t.locale).error(code, message), ...withCause };
    return { message: t.unknownError, ...withCause };
  }
  var Stopped = class extends Error {
  };
  function pastedName(file, next) {
    const pasted = /^image\.(png|jpe?g|gif|webp|bmp|tiff?)$/iu.exec(file.name);
    if (file.name && !pasted) return file.name;
    const extension = pasted?.[1] ?? (file.type.startsWith("image/") ? file.type.slice(6).replace("jpeg", "jpg") : "bin");
    return `pasted-${next()}.${extension}`;
  }
  var CardSession = class {
    card;
    /** The file picker behind the card's attach button; outside the card, which is rebuilt all the time. */
    picker;
    /**
     * Tells screen readers that a button waits for its confirming click, or that a child is still
     * opening; outside the card, so rebuilding the card does not take it away mid-sentence.
     */
    live;
    #host;
    #win;
    #h;
    #actions;
    #cleanup = [];
    /** The conversation on the card; null while it is closed. */
    #threadId = null;
    #expanded = /* @__PURE__ */ new Set();
    /** While the card stays on screen, per conversation: the section open, and the lines cut after two lines shown in full. */
    #sections = /* @__PURE__ */ new Map();
    #opened = /* @__PURE__ */ new Map();
    /** What the card shows now, to skip rebuilding it when nothing changed. */
    #rendered = null;
    /** Opening a child conversation from the card. */
    #compose = COMPOSE_IDLE;
    /** The files listed in #compose, by their id there. */
    #files = /* @__PURE__ */ new Map();
    #fileSeq = 0;
    /** The file picker is open: the window has lost the focus to it, and the card stays. */
    #picking = false;
    #pickTimer;
    /** Bumped when the card closes, which stops an upload under way. */
    #uploadRun = 0;
    #dragTimer;
    #armTimer;
    /**
     * A child conversation codexhost had not answered for in time: what was asked, in which card. What
     * was typed and attached stays until the conversation's view shows the child linked.
     */
    #awaiting = null;
    /** A render put off while the user typed; done once the field loses focus. */
    #renderLater = false;
    /** What gets the focus back after the next render: the button of a line just opened or cut again. */
    #refocus = null;
    /** Summaries asked for from the card, by conversation, and when. */
    #summarizing = /* @__PURE__ */ new Map();
    /** The conversation whose summary was just refused: no model is set for its agent. Shown until the card closes. */
    #summaryRefused = null;
    /** A summary asked for that failed for another reason, and why. Shown until the card closes or the next try. */
    #summaryFailed = null;
    /** A change to a spin-off that did not go through, and why. */
    #changeFailed = null;
    #stopped = false;
    constructor(host, card) {
      this.#host = host;
      this.card = card;
      const doc = host.doc;
      this.#win = doc.defaultView;
      const h = this.#h = builder(doc);
      this.picker = h("input", { class: "picker", attrs: { type: "file", multiple: "", hidden: "", tabindex: "-1", "aria-hidden": "true" } });
      this.live = h("div", { class: "sr-only", attrs: { role: "status", "aria-live": "polite" } });
      this.#actions = {
        open: (threadId, hostId) => this.#host.open(threadId, hostId),
        expand: (what) => {
          this.#expanded.add(what);
          this.#host.redraw(false);
        },
        disclose: (section2) => this.#disclose(section2),
        clip: (line) => {
          const threadId = this.#threadId;
          if (!threadId) return;
          const opened = this.#opened.get(threadId) ?? /* @__PURE__ */ new Set();
          if (!opened.delete(line)) opened.add(line);
          if (opened.size) this.#opened.set(threadId, opened);
          else this.#opened.delete(threadId);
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
          if (this.#remote(threadId)) {
            this.#setCompose({ ...this.#compose, open: true, notice: this.#strings().remoteFiles });
            return;
          }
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
          void Promise.resolve().then(() => this.#host.invoke("refs.seen", { key: refKey })).then(() => this.#host.refresh()).catch(() => void 0);
        },
        ...host.openFrom ? { openFrom: (ref) => this.#host.openFrom(ref) } : {},
        summarize: () => this.#summarize()
      };
      this.#listen(this.picker, "change", () => {
        this.#picking = false;
        const files = [...this.picker.files ?? []];
        this.picker.value = "";
        this.#addFiles(files);
      });
      this.#listen(this.picker, "cancel", () => {
        this.#picking = false;
      });
      if (this.#win)
        this.#listen(this.#win, "focus", () => {
          if (!this.#picking) return;
          clearTimeout(this.#pickTimer);
          this.#pickTimer = setTimeout(() => this.#picking = false, PICKER_GRACE_MS);
        });
      this.#listen(card, "paste", (event) => {
        const files = [...event.clipboardData?.files ?? []];
        if (!files.length || !this.#compose.open) return;
        event.preventDefault();
        this.#addFiles(files);
      });
      const dragging = (event) => {
        const transfer = event.dataTransfer;
        if (!transfer || !Array.from(transfer.types ?? []).includes("Files") || this.#compose.busy) return;
        if (this.#threadId && this.#remote(this.#threadId)) {
          event.preventDefault();
          return;
        }
        event.preventDefault();
        transfer.dropEffect = "copy";
        this.#host.keep();
        card.setAttribute("data-dragging", this.#strings().dropHere);
        clearTimeout(this.#dragTimer);
        this.#dragTimer = setTimeout(() => card.removeAttribute("data-dragging"), 250);
      };
      this.#listen(card, "dragenter", dragging);
      this.#listen(card, "dragover", dragging);
      this.#listen(card, "drop", (event) => {
        clearTimeout(this.#dragTimer);
        card.removeAttribute("data-dragging");
        const files = [...event.dataTransfer?.files ?? []];
        if (!files.length) return;
        event.preventDefault();
        this.#addFiles(files);
      });
    }
    #listen(target, type, listener) {
      target.addEventListener(type, listener);
      this.#cleanup.push(() => target.removeEventListener(type, listener));
    }
    #strings() {
      return hoverStrings(this.#host.locale ?? hoverLocale(this.#host.doc));
    }
    /** The conversation on the card now. */
    get threadId() {
      return this.#threadId;
    }
    /** The card shows this conversation: switching to another starts afresh (its open section stays remembered). */
    show(threadId) {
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
    close() {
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
    stop() {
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
    holding() {
      return this.#compose.busy || this.#picking || this.#compose.files.length > 0 || this.typing();
    }
    typing() {
      const root = this.card.getRootNode();
      const active = root.activeElement;
      return active?.tagName === "INPUT" && this.card.contains(active);
    }
    focusField() {
      const field = this.card.querySelector("input.compose-input");
      if (field && !field.disabled) {
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      }
    }
    /** The focus left the field: catch up on what changed meanwhile. */
    flush() {
      if (this.#stopped || !this.#renderLater || this.typing()) return;
      this.#renderLater = false;
      this.#host.redraw(false);
    }
    /** Says `text` to screen readers once; the same text again is not repeated. */
    #say(text) {
      if (this.live.textContent !== text) this.live.textContent = text;
    }
    /** Whether a conversation runs on another computer. */
    #remote(threadId) {
      return this.#host.onHost(threadId).hostId !== void 0;
    }
    /**
     * Draws the card for `threadId` when what it shows changed. While the user types in it, only
     * `force` does (a rebuild would take the field and the caret away); the rest waits for flush().
     */
    render(threadId, content, options = {}) {
      this.show(threadId);
      const typing = this.typing();
      if (typing && !options.force) {
        this.#renderLater = true;
        return;
      }
      const view = content.kind === "view" ? content.view : void 0;
      const t = this.#strings();
      const compose2 = this.#compose;
      const result = compose2.result;
      const armed = compose2.armed;
      this.#say(armed !== null && !compose2.busy ? t.armed(armed.startsWith("dismiss:") ? t.dismiss : t.spawnChild) : result && !result.ok && result.pending ? result.message : "");
      const asked = this.#summarizing.get(threadId);
      const waiting = asked !== void 0 && (view?.summary?.at ?? 0) < asked && Date.now() - asked < SUMMARY_WAIT_MS;
      if (asked !== void 0 && !waiting) this.#summarizing.delete(threadId);
      const summarizing = waiting || options.summarizing === true;
      const refused = this.#summaryRefused === threadId;
      const failed = this.#summaryFailed?.threadId === threadId ? this.#summaryFailed.failure : void 0;
      const changeFailed = this.#changeFailed?.threadId === threadId ? this.#changeFailed.failure : void 0;
      const remote = this.#remote(threadId);
      const open = this.#sections.get(threadId) ?? null;
      const opened = this.#opened.get(threadId) ?? /* @__PURE__ */ new Set();
      const { text: _typed, ...shown } = compose2;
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
        options.news?.map((ref) => [ref.key, ref.activity, ref.origin?.threadId]) ?? null
      ]);
      if (this.#rendered?.threadId === threadId && this.#rendered.key === key) return;
      const scroll = options.fromTop ? 0 : this.card.scrollTop;
      const base = { h: this.#h, t, now: Date.now(), expanded: this.#expanded, actions: this.#actions, compose: compose2 };
      let nodes;
      try {
        nodes = cardNodes(content, {
          ...base,
          open,
          opened,
          summarizing,
          summaryRefused: refused,
          ...failed ? { summaryFailed: failed } : {},
          ...changeFailed ? { changeFailed } : {},
          remote,
          ...options.news ? { news: options.news } : {}
        });
      } catch (error) {
        const failure = describeError(error, t);
        nodes = cardNodes({ kind: "error", message: failure.message, ...failure.cause ? { cause: failure.cause } : {} }, base);
      }
      this.card.replaceChildren(...nodes);
      fitCard(this.card, base);
      this.card.scrollTop = scroll;
      const refocus = this.#refocus;
      this.#refocus = null;
      if (refocus) this.card.querySelector(refocus)?.focus();
      if (typing) this.focusField();
      this.card.setAttribute("aria-label", view ? options.label?.(view.title) ?? view.title : t.loading);
      this.card.setAttribute("data-thread", threadId);
      if (content.kind === "loading") this.card.setAttribute("aria-busy", "true");
      else this.card.removeAttribute("aria-busy");
      this.#rendered = { threadId, key };
    }
    /** Opens a section of the disclosure row in place, closing the one open, or closes it; and brings it into view. */
    #disclose(section2) {
      const threadId = this.#threadId;
      if (!threadId) return;
      const opening = this.#sections.get(threadId) !== section2;
      if (opening) this.#sections.set(threadId, section2);
      else this.#sections.delete(threadId);
      this.#host.redraw(false);
      if (opening) this.#reveal(section2);
    }
    /** Scrolls the card (not the page) so the section just opened shows, as far as it fits below the row that opened it. */
    #reveal(section2) {
      const node = this.card.querySelector(`[data-section="${section2}"]`);
      if (!node) return;
      const card = this.card.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      const below = box.bottom - card.bottom;
      if (below > 0) this.card.scrollTop += Math.max(0, Math.min(below + 8, box.top - card.top - 8));
    }
    #summarize() {
      const threadId = this.#threadId;
      if (!threadId) return;
      this.#summaryRefused = null;
      this.#summaryFailed = null;
      this.#summarizing.set(threadId, Date.now());
      this.#host.redraw(true);
      void Promise.resolve().then(() => this.#host.invoke("summarize", { threadId, ...this.#host.onHost(threadId) })).catch((error) => {
        this.#summarizing.delete(threadId);
        const code = errorCodeOf(error);
        if (this.#threadId === threadId) {
          if (code === "NO_SUMMARIZER") this.#summaryRefused = threadId;
          else if (isErrorCode(code)) this.#summaryFailed = { threadId, failure: describeError(error, this.#strings()) };
        }
        this.#host.redraw(true);
      });
    }
    /** Handles a spin-off here or drops it; a failure is said on the card. */
    #change(params) {
      const threadId = params.threadId;
      this.#changeFailed = null;
      void Promise.resolve().then(() => this.#host.mutate(params)).catch((error) => {
        if (this.#threadId !== threadId) return;
        const t = this.#strings();
        const failure = describeError(error, t);
        const named = isErrorCode(errorCodeOf(error));
        this.#changeFailed = { threadId, failure: named ? failure : { ...failure, message: t.changeFailed(failure.message) } };
        this.#host.redraw(true);
      });
    }
    /** Arms a button for a few seconds: it waits for its confirming second click. */
    #arm(key) {
      clearTimeout(this.#armTimer);
      const { result: _previous, ...rest } = this.#compose;
      this.#setCompose({ ...rest, armed: key });
      this.#armTimer = setTimeout(() => {
        if (this.#compose.armed === key && !this.#compose.busy) this.#setCompose({ ...this.#compose, armed: null });
      }, CONFIRM_MS);
    }
    /** Dropping a spin-off cannot be undone: the first click arms the button, a second one drops it. */
    #dismiss(spinoffId) {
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
    #setCompose(next) {
      this.#compose = next;
      this.#host.redraw(true);
    }
    /** Adds picked, pasted or dropped files to the new problem, opening its field if need be. */
    #addFiles(list) {
      const threadId = this.#threadId;
      if (!threadId || this.#compose.busy || !list.length) return;
      const t = this.#strings();
      if (this.#remote(threadId)) {
        const { result: _result2, ...rest2 } = this.#compose;
        const opening2 = !rest2.open;
        this.#setCompose({ ...rest2, open: true, notice: t.remoteFiles });
        if (opening2) this.focusField();
        return;
      }
      const files = [...this.#compose.files];
      let total = files.reduce((sum, file) => sum + file.size, 0);
      let pasted = files.filter((file) => /^pasted-\d+\./u.test(file.name)).length;
      let notice;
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
      this.#setCompose({ ...rest, open: true, files, armed: null, ...notice ? { notice } : {} });
      if (opening) this.focusField();
    }
    /** Sends the files of the new problem to the backend, keeping the button's percentage current. */
    async #upload(files, run) {
      const total = files.reduce((sum, file) => sum + file.size, 0);
      let sent = 0;
      let shown = 0;
      const ids = [];
      for (const pending of files) {
        const file = this.#files.get(pending.id);
        if (!file) throw new Stopped();
        const id = await uploadFile(this.#host.invoke.bind(this.#host), file, pending.name, (bytes) => {
          if (run !== this.#uploadRun) throw new Stopped();
          sent += bytes;
          const percent = total ? Math.min(99, Math.floor(sent / total * 100)) : 99;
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
    linked(threadId, view) {
      const awaiting = this.#awaiting;
      if (!awaiting || awaiting.threadId !== threadId) return;
      const { target } = awaiting;
      let text = "";
      try {
        text = cleanText(target.text);
      } catch {
      }
      const spinoff = view.spinoffs.find(
        (item) => item.state === "spawned" && item.childThreadId && ("spinoffId" in target ? item.id === target.spinoffId : item.text === text)
      );
      if (!spinoff?.childThreadId) return;
      this.#awaiting = null;
      if (this.#threadId !== threadId || awaiting.run !== this.#uploadRun) return;
      const childHost = this.#host.onHost(threadId).hostId;
      const opened = { ok: true, childThreadId: spinoff.childThreadId, title: target.text, ...childHost ? { hostId: childHost } : {} };
      if ("spinoffId" in target) {
        const { result: _previous, uploading: _uploading, ...rest } = this.#compose;
        this.#compose = { ...rest, busy: false, armed: null, result: opened };
      } else {
        this.#files.clear();
        this.#compose = { ...COMPOSE_IDLE, result: opened };
      }
    }
    /** The first click arms the button for a few seconds; a second click opens the child conversation. */
    #spawn(target, key) {
      const threadId = this.#threadId;
      if (!threadId || this.#compose.busy) return;
      clearTimeout(this.#armTimer);
      if (this.#compose.armed !== key) {
        this.#arm(key);
        return;
      }
      const host = this.#host.onHost(threadId);
      const files = "spinoffId" in target || host.hostId ? [] : this.#compose.files;
      const run = this.#uploadRun;
      const { notice: _notice, ...composing } = this.#compose;
      this.#setCompose({ ...composing, busy: true, ...files.length ? { uploading: 0 } : {} });
      Promise.resolve().then(() => files.length ? this.#upload(files, run) : []).then((attachments) => {
        if (attachments.length) {
          const { uploading: _done, ...rest } = this.#compose;
          this.#setCompose(rest);
        }
        const params = "spinoffId" in target ? { threadId, spinoffId: target.spinoffId, ...host } : { threadId, text: target.text, ...attachments.length ? { attachments } : {}, ...host };
        return this.#host.invoke("spawn", params);
      }).then((result) => {
        const answer = result;
        const childThreadId = answer?.childThreadId;
        if (typeof childThreadId !== "string" || !childThreadId) throw new Said(this.#strings().badResponse);
        if (this.#threadId !== threadId || run !== this.#uploadRun) return;
        this.#awaiting = null;
        const childHost = typeof answer?.hostId === "string" ? answer.hostId : host.hostId;
        const opened = { ok: true, childThreadId, title: target.text, ...childHost ? { hostId: childHost } : {} };
        if ("spinoffId" in target) {
          const { result: _previous, uploading: _uploading, ...rest } = this.#compose;
          this.#setCompose({ ...rest, busy: false, armed: null, result: opened });
        } else {
          this.#files.clear();
          this.#setCompose({ ...COMPOSE_IDLE, result: opened });
        }
      }).catch((error) => {
        if (error instanceof Stopped || this.#threadId !== threadId || run !== this.#uploadRun) return;
        const { result: _previous, uploading: _uploading, ...rest } = this.#compose;
        if (errorCodeOf(error) === "PENDING") {
          this.#awaiting = { threadId, target, run };
          this.#setCompose({ ...rest, busy: false, armed: null, result: { ok: false, pending: true, message: this.#strings().spawnPending } });
          return;
        }
        this.#setCompose({ ...rest, busy: false, armed: null, result: { ok: false, ...describeError(error, this.#strings()) } });
      }).finally(() => {
        void this.#host.refresh();
        this.#host.settled();
      });
    }
  };

  // src/ui/tokens.ts
  var LIGHT = {
    bg: "#f4f4f1",
    page: "#ebebe7",
    fg: "#1f2328",
    muted: "#5b6673",
    faint: "#97a0ab",
    line: "#dad9d3",
    hover: "#e9e9e4",
    accent: "#0e728e",
    "accent-fill": "#0891b2",
    "accent-soft": "rgba(8,145,178,.10)",
    ok: "#2f7d4f",
    warn: "#8f5f00",
    danger: "#b3403a",
    merged: "#7d56c2",
    shadow: "0 8px 24px rgba(15,23,42,.10)",
    surface: "#f4f4f1",
    canvas: "#f4f4f1",
    field: "#f4f4f1",
    blur: "none"
  };
  var DARK = {
    bg: "#21252b",
    page: "#282c34",
    fg: "#dcdfe4",
    muted: "#9aa2b1",
    faint: "#6b7280",
    line: "#3a3f4b",
    hover: "#2c313a",
    accent: "#5cc8d6",
    "accent-fill": "#3c9fb0",
    "accent-soft": "rgba(60,159,176,.14)",
    ok: "#98c379",
    warn: "#e5c07b",
    danger: "#e06c75",
    merged: "#c678dd",
    shadow: "0 8px 24px rgba(0,0,0,.35)",
    surface: "#21252b",
    canvas: "#21252b",
    field: "#21252b",
    blur: "none"
  };
  var ACCENT_SETS = {
    cyan: {
      light: { accent: "#0e728e", "accent-fill": "#0891b2", "accent-soft": "rgba(8,145,178,.10)" },
      dark: { accent: "#5cc8d6", "accent-fill": "#3c9fb0", "accent-soft": "rgba(60,159,176,.14)" }
    },
    blue: {
      light: { accent: "#2a5db0", "accent-fill": "#3b78d8", "accent-soft": "rgba(59,120,216,.10)" },
      dark: { accent: "#7fb2f5", "accent-fill": "#5a94e0", "accent-soft": "rgba(90,148,224,.14)" }
    },
    ink: {
      light: { accent: "#6a4fb3", "accent-fill": "#2b3037", "accent-soft": "rgba(106,79,179,.10)" },
      dark: { accent: "#b69cf0", "accent-fill": "#c9cdd4", "accent-soft": "rgba(182,156,240,.14)" }
    },
    amber: {
      light: { accent: "#a04a12", "accent-fill": "#c8611b", "accent-soft": "rgba(200,97,27,.10)" },
      dark: { accent: "#f0a56b", "accent-fill": "#d98545", "accent-soft": "rgba(217,133,69,.14)" }
    }
  };
  var GLASS = {
    light: {
      surface: "rgba(244,244,241,.82)",
      canvas: "transparent",
      field: "rgba(31,35,40,.04)",
      blur: "blur(20px) saturate(1.4)",
      hover: "rgba(31,35,40,.05)",
      line: "rgba(31,35,40,.12)",
      page: "rgba(31,35,40,.05)"
    },
    dark: {
      surface: "rgba(33,37,43,.92)",
      canvas: "transparent",
      field: "rgba(220,223,228,.05)",
      blur: "blur(20px) saturate(1.4)",
      hover: "rgba(220,223,228,.06)",
      line: "rgba(220,223,228,.12)",
      page: "rgba(220,223,228,.06)"
    }
  };
  var GLASS_TOKENS = Object.keys(GLASS.light);
  var MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace';
  var SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
  var GLASS_SUPPORTS = "@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))";
  var SOLID_MEDIA = "@media (prefers-reduced-transparency: reduce)";
  var declarations = (values, indent) => Object.entries(values).map(([name, value]) => `${indent}--sb-${name}: ${value};`).join("\n");
  var block = (selector, values, indent = "", extra = "") => `${indent}${selector} {
${declarations(values, `${indent}  `)}${extra}
${indent}}
`;
  var pick = (tokens, names) => Object.fromEntries(names.map((name) => [name, tokens[name]]));
  function tokenCss(root = ".root") {
    const dark = `${root}[data-scheme="dark"]`;
    const on = ':not([data-glass="off"])';
    return [
      block(root, LIGHT, "", `
  --sb-mono: ${MONO};
  --sb-sans: ${SANS};`),
      block(dark, DARK),
      ...Object.keys(ACCENT_SETS).filter((accent) => accent !== "cyan").flatMap((accent) => [block(`${root}[data-accent="${accent}"]`, ACCENT_SETS[accent].light), block(`${dark}[data-accent="${accent}"]`, ACCENT_SETS[accent].dark)]),
      `${GLASS_SUPPORTS} {
${block(`${root}${on}`, GLASS.light, "  ")}${block(`${dark}${on}`, GLASS.dark, "  ")}}
`,
      `${SOLID_MEDIA} {
${block(`${root}${on}`, pick(LIGHT, GLASS_TOKENS), "  ")}${block(`${dark}${on}`, pick(DARK, GLASS_TOKENS), "  ")}}
`
    ].join("");
  }
  function accentOf(value) {
    return value === "blue" || value === "ink" || value === "amber" ? value : "cyan";
  }
  function applyLook(root, settings) {
    const accent = accentOf(settings?.accent);
    if (root.getAttribute("data-accent") !== accent) root.setAttribute("data-accent", accent);
    const glass = settings?.glass === false ? "off" : "on";
    if (root.getAttribute("data-glass") !== glass) root.setAttribute("data-glass", glass);
  }

  // src/ui/hover/styles.ts
  var CARD_CSS = `
.card {
  box-sizing: border-box;
  padding: 14px 14px 0;
  border: 1px solid var(--sb-line);
  border-radius: 6px;
  background: var(--sb-surface);
  -webkit-backdrop-filter: var(--sb-blur);
  backdrop-filter: var(--sb-blur);
  box-shadow: var(--sb-shadow);
  color: var(--sb-fg);
  font-family: var(--sb-sans);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  cursor: default;
}

.card button {
  font: inherit;
  color: inherit;
}

.card :is(button, a, input):focus-visible {
  outline: 2px solid var(--sb-accent);
  outline-offset: 1px;
}

.card .title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
}

/* A line that wraps to two at most (the title, the rows of the glance). */
.card .clip-text {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.card .clip-text.open {
  display: block;
  overflow: visible;
  -webkit-line-clamp: none;
}

/* Still cut after two lines: the line is the button that opens it in full in place, and cuts it again. */
.card button.clip {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.card button.clip:hover .clip-text {
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}

/* Beside a cut title of a row that opens a conversation: shows the title in full. */
.card button.clip-more {
  flex: none;
  margin-left: 4px;
  padding: 0 3px;
  border: 0;
  background: none;
  color: var(--sb-accent);
  font: 11.5px/20px var(--sb-mono);
  cursor: pointer;
}

.card .meta,
.card .folder,
.card .host {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 7px;
  margin-top: 5px;
  color: var(--sb-muted);
  font: 11.5px/1.5 var(--sb-mono);
}

.card .folder,
.card .host {
  margin-top: 1px;
}

.card .sep {
  color: var(--sb-faint);
}

.card .state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.card .state[data-state="running"] {
  color: var(--sb-accent);
}

.card .state[data-state="waiting"] {
  color: var(--sb-warn);
}

.card .state[data-state="done"] {
  color: var(--sb-ok);
}

/* A failed last turn, and a card that could not read its conversation. */
.card .state[data-state="failed"],
.card .state[data-state="error"] {
  color: var(--sb-danger);
}

/* The state's glyph takes its state's colour, not the muted one of the list glyphs (.card .g). */
.card .state .g {
  color: inherit;
}

/* The 3\xD73 dot matrix beside a running or summarizing state: a few squares stepping round the ring. */
.dots {
  display: inline-grid;
  flex: none;
  grid-template-columns: repeat(3, 3px);
  grid-auto-rows: 3px;
  gap: 1.5px;
  --on: var(--sb-accent);
}

.state[data-state="summarizing"] .dots {
  --on: var(--sb-muted);
}

.dots i {
  width: 3px;
  height: 3px;
  background-color: var(--sb-faint);
  opacity: 0.45;
}

.dots i:is([data-i="0"], [data-i="3"], [data-i="4"], [data-i="7"], [data-i="8"]) {
  background-color: var(--on);
  opacity: 1;
}

@media (prefers-reduced-motion: no-preference) {
  .dots i {
    animation: sb-dot 1.2s steps(1, end) infinite;
  }
  .dots i[data-i="4"] {
    animation: none;
  }
  .dots i[data-i="1"] { animation-delay: -1.05s; }
  .dots i[data-i="2"] { animation-delay: -0.9s; }
  .dots i[data-i="5"] { animation-delay: -0.75s; }
  .dots i[data-i="8"] { animation-delay: -0.6s; }
  .dots i[data-i="7"] { animation-delay: -0.45s; }
  .dots i[data-i="6"] { animation-delay: -0.3s; }
  .dots i[data-i="3"] { animation-delay: -0.15s; }
}

@keyframes sb-dot {
  0% {
    background-color: var(--on);
    opacity: 1;
  }
  33% {
    background-color: var(--sb-faint);
    opacity: 0.45;
  }
}

/* The computer a conversation on another computer runs on, and whether it is connected. */
.card .host::before {
  content: "\u25CB";
}

.card .host[data-state="connected"]::before {
  content: "\u25CF";
  color: var(--sb-ok);
}

.card .host[data-state="connecting"]::before {
  content: "\u25D0";
  color: var(--sb-warn);
}

.card .host:is([data-state="auth-error"], [data-state="offline"])::before {
  content: "\u2715";
  color: var(--sb-danger);
}

/* The folder line: its label in the highlight, as the glance labels; the name in the text colour. */
.card .folder-label {
  flex: none;
  color: var(--sb-accent);
}

.card .folder-text {
  color: var(--sb-fg);
}

.card .folder-text,
.card .host-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---------------------------------------------------------------- rail and glance */

.card .rail {
  height: 2px;
  margin: 9px 0 11px;
  background: var(--sb-line);
}

.card .rail > b {
  display: block;
  height: 2px;
  background-color: var(--sb-accent-fill);
}

.card .head + .glance {
  margin-top: 10px;
}

.card .glance {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: 12px;
  row-gap: 4px;
  margin: 0;
}

/* A field label: mono, in the highlight, never the colour and weight of what it labels. */
.card .glance dt {
  color: var(--sb-accent);
  font: 11.5px/20px var(--sb-mono);
}

.card .glance dd {
  display: flex;
  align-items: flex-start;
  min-width: 0;
  margin: 0;
  color: var(--sb-fg);
  line-height: 20px;
}

.card .glance dd > :is(.clip-text, button.clip) {
  flex: 1;
  min-width: 0;
}

/* The current milestone: bold, in the highlight; the task after it in the text colour. */
.card .now-title {
  color: var(--sb-accent);
  font-weight: 600;
}

.card .now-task {
  color: var(--sb-fg);
}

.card .now-task::before {
  content: " \xB7 ";
}

.card .glance .t {
  margin-left: 6px;
  color: var(--sb-muted);
  font: 11px var(--sb-mono);
}

.card button.rel {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
}

.card button.rel:hover .rel-title {
  text-decoration: underline;
}

.card .rel-title {
  min-width: 0;
}

.card .g {
  flex: none;
  color: var(--sb-muted);
  font-family: var(--sb-mono);
}

.card .g[data-status="running"] {
  color: var(--sb-accent);
}

.card .g[data-status="waiting"] {
  color: var(--sb-warn);
}

.card .g[data-status="failed"] {
  color: var(--sb-danger);
}

/* ---------------------------------------------------------------- news band and spin-offs */

.card .news {
  margin: 11px -14px 0;
  padding: 6px 14px;
  background: var(--sb-accent-soft);
}

.card .news-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 26px;
}

.pix {
  flex: none;
  width: 6px;
  height: 6px;
  background-color: var(--sb-accent);
}

.card .news-ref {
  flex: none;
  color: var(--sb-fg);
  font: 600 12px var(--sb-mono);
  text-decoration: none;
}

.card .news-ref:hover {
  text-decoration: underline;
}

.card .news-what {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card .news-age {
  flex: none;
  color: var(--sb-muted);
  font: 11px var(--sb-mono);
}

.card .news-more {
  margin: 0 0 2px 14px;
}

.card .spinoffs {
  margin-top: 10px;
}

.card .spinoff + .spinoff {
  margin-top: 6px;
}

.card .spinoff-line {
  display: grid;
  grid-template-columns: 18px max-content minmax(0, 1fr);
  column-gap: 6px;
  align-items: baseline;
}

.card .spinoff-label {
  color: var(--sb-accent);
  font: 11.5px var(--sb-mono);
}

.card .spinoff-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 4px 0 0 24px;
}

/* ---------------------------------------------------------------- buttons */

.card .btn {
  box-sizing: border-box;
  padding: 4px 7px;
  border: 1px solid var(--sb-line);
  border-radius: 3px;
  background: transparent;
  color: var(--sb-fg);
  font: 11.5px/1 var(--sb-mono);
  white-space: nowrap;
  cursor: pointer;
}

.card .btn:hover:not(:disabled) {
  background: var(--sb-hover);
}

.card .btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.card .btn.spawn {
  border-color: var(--sb-accent);
  color: var(--sb-accent);
}

/* Waiting for the confirming click: the words say so, the border marks it. */
.card .btn[data-confirm] {
  border-color: var(--sb-warn);
  color: var(--sb-fg);
}

.card .btn.dismiss[data-confirm] {
  border-color: var(--sb-danger);
}

.card button.link,
.card button.more {
  padding: 0;
  border: 0;
  background: none;
  color: var(--sb-accent);
  font: 11.5px/1.5 var(--sb-mono);
  cursor: pointer;
}

.card button.link:disabled,
.card button.more:disabled {
  color: var(--sb-muted);
  cursor: default;
}

.card button.link:hover:not(:disabled),
.card button.more:hover {
  text-decoration: underline;
}

/* ---------------------------------------------------------------- disclosure row and its sections */

.card .more-row {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin-top: 11px;
}

.card button.disclose {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--sb-muted);
  font: 11.5px/1.5 var(--sb-mono);
  white-space: nowrap;
  cursor: pointer;
}

.card button.disclose:hover,
.card button.disclose[aria-expanded="true"] {
  color: var(--sb-fg);
}

.card button.disclose .count {
  color: var(--sb-fg);
  font-weight: 400;
}

/* "PR/Issue N" while any of them has news not seen yet: the square before it, all in the highlight. */
.card button.disclose[data-news],
.card button.disclose[data-news] .count {
  color: var(--sb-accent);
}

.card button.disclose .pix {
  align-self: center;
}

.card .section {
  margin-top: 6px;
}

.card .section > button.more {
  margin: 0 0 2px 18px;
}

.card .tree,
.card .tasks {
  margin: 0;
  padding: 0;
  list-style: none;
}

.card .tree {
  font-size: 12.5px;
}

.card .ms,
.card .task {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  padding: 1.5px 0;
}

.card .mark {
  color: var(--sb-muted);
  font: 12px/1.6 var(--sb-mono);
}

.card .ms[data-state="done"] > .mark,
.card .task[data-kind="done"] > .mark {
  color: var(--sb-ok);
}

.card .ms[data-state="current"] > .mark,
.card .task:is([data-kind="now"], [data-kind="child"]) > .mark {
  color: var(--sb-accent);
}

.card .ms-title {
  line-height: 1.6;
}

/* The current milestone, as after \u73B0\u5728: bold, in the highlight. */
.card .ms[data-state="current"] .ms-title {
  color: var(--sb-accent);
  font-weight: 600;
}

.card .ms[data-state="planned"] .ms-title,
.card .task[data-kind="done"],
.card .task[data-kind="open"] {
  color: var(--sb-muted);
}

.card .task-text {
  line-height: 1.6;
}

.card button.task-child {
  display: block;
  max-width: 100%;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: none;
  color: var(--sb-accent);
  font-size: 12px;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.card button.task-child:hover {
  text-decoration: underline;
}

.card button.child,
.card a.ref-link {
  display: flex;
  gap: 8px;
  width: calc(100% + 12px);
  box-sizing: border-box;
  margin: 0 -6px;
  padding: 3px 6px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.card button.child {
  align-items: flex-start;
}

.card a.ref-link {
  align-items: baseline;
  font-size: 12.5px;
}

.card button.child:hover,
.card a.ref-link:hover {
  background: var(--sb-hover);
}

/* A PR or issue with news not seen yet: what happened, how long ago, and "Got it", under it. */
.card .ref-news {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 4px 12px;
  font-size: 12px;
}

.card .ref-what {
  flex: 1;
  min-width: 0;
  color: var(--sb-fg);
}

.card .ref-age {
  flex: none;
  color: var(--sb-muted);
  font: 11px var(--sb-mono);
}

.card button.child .g {
  line-height: 20px;
}

.card .child-body {
  display: grid;
  flex: 1;
  min-width: 0;
}

/* Two lines at most; what is cut is one click away (the child conversation, the PR on GitHub). */
.card .child-title,
.card .ref-title {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.card .child-title {
  font-weight: 500;
}

.card .child-meta {
  overflow: hidden;
  color: var(--sb-muted);
  font: 11px/1.5 var(--sb-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card .ref-number {
  flex: none;
  color: var(--sb-accent);
  font: 12px var(--sb-mono);
}

.card .ref-title {
  flex: 1;
}

/* A state is a word in grey with a glyph in its color: legible on a hovered row in either scheme. */
.card .ref-state {
  flex: none;
  color: var(--sb-muted);
  font: 11px var(--sb-mono);
  white-space: nowrap;
}

.card .ref-state::before {
  content: "\u25CB ";
}

.card .ref-state[data-state="open"]::before {
  content: "\u25CF ";
  color: var(--sb-ok);
}

.card .ref-state[data-state="merged"]::before {
  content: "\u25CF ";
  color: var(--sb-merged);
}

.card .ref-state[data-state="closed"]::before {
  content: "\u2715 ";
  color: var(--sb-danger);
}

/* ---------------------------------------------------------------- a new child conversation */

.card .compose {
  margin-top: 10px;
}

.card .compose-result {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  color: var(--sb-danger);
  font-size: 12px;
}

.card .compose-result[data-ok] {
  color: var(--sb-ok);
}

.card .compose-result[data-pending] {
  color: var(--sb-muted);
}

.card .compose-result .btn {
  margin-left: auto;
}

.card .compose-field {
  display: flex;
  align-items: center;
  gap: 6px;
}

.card .compose-input {
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--sb-line);
  border-radius: 3px;
  outline: none;
  background: var(--sb-field);
  color: var(--sb-fg);
  font: 13px var(--sb-sans);
}

.card .compose-input::placeholder {
  color: var(--sb-muted);
}

.card .compose-input:focus,
.card .compose-input:focus-visible {
  border-color: var(--sb-accent);
  outline: none;
  box-shadow: 0 0 0 1px var(--sb-accent);
}

.card .btn.attach {
  flex: none;
  height: 28px;
}

.card .attachments {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.card .attachment {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 3px 0;
  border-bottom: 1px solid var(--sb-line);
  font-size: 12px;
}

.card .attachment-icon {
  flex: none;
  color: var(--sb-muted);
  font: 11px var(--sb-mono);
}

.card .attachment-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card .attachment-size {
  flex: none;
  color: var(--sb-muted);
  font: 11px var(--sb-mono);
}

.card .attachment-remove {
  flex: none;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: none;
  color: var(--sb-muted);
  font-size: 14px;
  line-height: 18px;
  cursor: pointer;
}

.card .attachment-remove:hover:not(:disabled) {
  background: var(--sb-hover);
  color: var(--sb-fg);
}

.card .attachment-remove:disabled {
  opacity: 0.5;
  cursor: default;
}

.card .compose-notice {
  margin-top: 5px;
  color: var(--sb-muted);
  font-size: 11.5px;
}

.card .compose-buttons {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}

/* Files dragged over the card: they can be dropped anywhere on it. */
.card[data-dragging] {
  outline: 1px dashed var(--sb-accent);
  outline-offset: -4px;
}

.card[data-dragging]::after {
  content: attr(data-dragging);
  position: sticky;
  bottom: 0;
  display: block;
  margin: 8px -14px 0;
  padding: 7px 14px;
  background: linear-gradient(var(--sb-accent-soft), var(--sb-accent-soft)), var(--sb-bg);
  color: var(--sb-fg);
  font: 11.5px var(--sb-mono);
  text-align: center;
}

/* ---------------------------------------------------------------- footer, notes, loading */

/*
 * One line at every width: "+ Child" and "\u21BB Summarize" keep their own; the tags take what is left,
 * cut as a whole with an ellipsis (fitCard leaves them out below about six characters).
 */
.card .foot {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 12px;
  margin: 12px -14px 0;
  padding: 8px 14px;
  border-top: 1px solid var(--sb-line);
  color: var(--sb-muted);
  font: 11.5px/1.5 var(--sb-mono);
}

.card .foot > button {
  flex: none;
  white-space: nowrap;
}

.card .foot .tags {
  flex: 0 1 auto;
  min-width: 0;
  margin-left: auto;
  overflow: hidden;
  color: var(--sb-muted);
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card .foot .tag + .tag {
  margin-left: 6px;
}


.card .note {
  padding: 6px 0 12px;
  color: var(--sb-muted);
  font-size: 12.5px;
}

.card .note.error {
  padding-top: 2px;
}

.card .bone {
  display: block;
  height: 10px;
  margin: 5px 0;
  background: var(--sb-line);
}

.card .skeleton.head .title .bone {
  height: 14px;
  margin: 3px 0;
}

.card .skeleton.glance dt .bone {
  width: 24px;
}

.card .skeleton.foot,
.card .skeleton.more-row {
  display: block;
}

/* Read by screen readers, not shown. */
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
`;
  var HOVER_CSS = `
:host {
  all: initial;
}

${tokenCss(".root")}
.root {
  color: var(--sb-fg);
  font-family: var(--sb-sans);
  font-size: 13px;
  line-height: 1.5;
  text-align: left;
  -webkit-font-smoothing: antialiased;
}

[hidden] {
  display: none !important;
}

button {
  font: inherit;
  color: inherit;
}

/* ---------------------------------------------------------------- the card's place */

/* Above the news squares of the rows it may cover (in a window so narrow it sits over the sidebar). */
.card {
  position: fixed;
  z-index: 2;
  width: 340px;
  max-width: calc(100vw - 16px);
  max-height: 70vh;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}
${CARD_CSS}
/* ---------------------------------------------------------------- news on the rows and at the top */

/* A 6 px square in the strip left of the row's icon: GitHub news about a PR or issue this conversation started. */
.news-marker {
  position: fixed;
  z-index: 1;
  width: 6px;
  height: 6px;
  background-color: var(--sb-accent);
  pointer-events: none;
  transform: translate(-50%, -50%);
}

/* "\u25A0 N" at the top of the sidebar: news whose conversation has no row in sight. */
.summary {
  position: fixed;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  margin: 0;
  padding: 4px 6px;
  border: 1px solid var(--sb-line);
  border-radius: 3px;
  background: var(--sb-surface);
  -webkit-backdrop-filter: var(--sb-blur);
  backdrop-filter: var(--sb-blur);
  color: var(--sb-accent);
  font: 11.5px/1 var(--sb-mono);
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

.summary:hover,
.summary[aria-expanded="true"] {
  border-color: var(--sb-accent);
}

.summary:focus-visible,
.news-list .btn:focus-visible {
  outline: 2px solid var(--sb-accent);
  outline-offset: 1px;
}

/* The list it opens. */
.news-list {
  position: fixed;
  box-sizing: border-box;
  width: 300px;
  max-width: calc(100vw - 16px);
  max-height: min(60vh, 420px);
  padding: 8px 12px 6px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--sb-line);
  border-radius: 6px;
  background: var(--sb-surface);
  -webkit-backdrop-filter: var(--sb-blur);
  backdrop-filter: var(--sb-blur);
  box-shadow: var(--sb-shadow);
  overflow-wrap: anywhere;
  cursor: default;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

.news-list .section-title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 2px;
  color: var(--sb-accent);
  font: 11.5px/1.5 var(--sb-mono);
}

.news-items {
  margin: 0;
  padding: 0;
  list-style: none;
}

.news-item {
  padding: 7px 0;
}

.news-item + .news-item {
  border-top: 1px solid var(--sb-line);
}

.news-item-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12.5px;
}

.news-item-head .ref-number {
  flex: none;
  color: var(--sb-accent);
  font: 12px var(--sb-mono);
}

.news-item-head .ref-title {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.news-item-meta {
  margin-top: 2px;
  color: var(--sb-muted);
  font: 11px/1.5 var(--sb-mono);
}

.news-item-actions {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}

.news-list .btn {
  padding: 4px 7px;
  border: 1px solid var(--sb-line);
  border-radius: 3px;
  background: transparent;
  color: var(--sb-fg);
  font: 11.5px/1 var(--sb-mono);
  cursor: pointer;
}

.news-list .btn:hover {
  background: var(--sb-hover);
}
`;

  // src/ui/theme.ts
  function parseColor(value) {
    const match = /rgba?\(([^)]+)\)/u.exec(value);
    if (!match?.[1]) return void 0;
    const parts = match[1].split(/[\s,/]+/u).filter(Boolean).map(Number);
    const [r = 0, g = 0, b = 0, a = 1] = parts;
    return [r, g, b, a];
  }
  function luminance([r, g, b]) {
    const channel = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }
  function detectScheme(doc, probe) {
    const view = doc.defaultView;
    const candidates = [probe, doc.body, doc.documentElement].filter((node) => Boolean(node));
    for (const node of candidates) {
      const color = parseColor(view?.getComputedStyle(node).backgroundColor ?? "");
      if (color && color[3] > 0.5) return luminance(color) < 0.4 ? "dark" : "light";
    }
    const root = doc.documentElement;
    const hint = `${root.className} ${root.getAttribute("data-theme") ?? ""} ${root.style.colorScheme}`;
    if (/\bdark\b/u.test(hint)) return "dark";
    if (/\blight\b/u.test(hint)) return "light";
    return view?.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function watchScheme(doc, onChange) {
    const view = doc.defaultView;
    const observer = view ? new view.MutationObserver(onChange) : void 0;
    const filter = { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-color-scheme"] };
    observer?.observe(doc.documentElement, filter);
    if (doc.body) observer?.observe(doc.body, filter);
    const media = view?.matchMedia?.("(prefers-color-scheme: dark)");
    media?.addEventListener?.("change", onChange);
    return () => {
      observer?.disconnect();
      media?.removeEventListener?.("change", onChange);
    };
  }

  // src/ui/capsule.ts
  var css = true ? `/*
 * The capsule over the conversation: one line in the same tokens and type as the hover card
 * (src/ui/tokens.ts, prepended with the card's own styles by capsule.ts), and its popover, which
 * holds the hover card's content. Every color is a --sb-* token; both float, so both are frosted
 * glass unless the glass is off or cannot be.
 */

.root {
  position: relative;
  color: var(--sb-fg);
  font-family: var(--sb-sans);
  font-size: 13px;
  line-height: 1.5;
  text-align: left;
  -webkit-font-smoothing: antialiased;
}

.root[hidden] {
  display: none;
}

[hidden] {
  display: none !important;
}

/* ---------------------------------------------------------------- the pill */

.capsule {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  max-width: min(660px, calc(100vw - 24px));
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--sb-line);
  border-radius: 3px;
  background: var(--sb-surface);
  -webkit-backdrop-filter: var(--sb-blur);
  backdrop-filter: var(--sb-blur);
  box-shadow: var(--sb-shadow);
  color: var(--sb-fg);
  font-size: 12.5px;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
  outline: none;
}

.capsule:hover {
  border-color: var(--sb-muted);
}

.capsule:focus-visible {
  outline: 2px solid var(--sb-accent);
  outline-offset: 1px;
}

.root[data-dragging] .capsule {
  cursor: grabbing;
}

.cap-news {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  color: var(--sb-accent);
  font: 11.5px var(--sb-mono);
}

.cap-state {
  display: inline-flex;
  flex: none;
  align-items: center;
  color: var(--sb-muted);
  font: 12px var(--sb-mono);
}

.cap-state[data-state="running"] {
  color: var(--sb-accent);
}

.cap-state[data-state="waiting"] {
  color: var(--sb-warn);
}

.cap-state[data-state="done"] {
  color: var(--sb-ok);
}

.cap-state[data-state="failed"] {
  color: var(--sb-danger);
}

/* The backend is out of reach, or the mainline rests: the state goes grey. */
.cap-state[data-tone="muted"] {
  color: var(--sb-muted);
  --on: var(--sb-muted);
}

.cap-title {
  min-width: 0;
  max-width: 240px;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
}

.cap-now {
  display: inline-flex;
  align-items: baseline;
  min-width: 0;
  max-width: 230px;
  gap: 6px;
}

/* A label in the highlight, mono; the current milestone after it in the highlight too, but bold. */
.cap-label {
  flex: none;
  color: var(--sb-accent);
  font: 11.5px var(--sb-mono);
}

.cap-now-text {
  min-width: 0;
  overflow: hidden;
  color: var(--sb-accent);
  font-weight: 600;
  text-overflow: ellipsis;
}

.cap-count {
  flex: none;
  color: var(--sb-muted);
  font: 11.5px var(--sb-mono);
}

.cap-caret {
  flex: none;
  color: var(--sb-muted);
  font: 10px var(--sb-mono);
}

/* ---------------------------------------------------------------- the popover: the hover card's content */

.root > .card {
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  display: none;
  width: min(340px, calc(100vw - 24px));
  max-height: var(--sb-card-max, 70vh);
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  transform: translateX(-50%);
  white-space: normal;
}

.root[data-open] > .card {
  display: block;
}

.root[data-flip] > .card {
  top: auto;
  bottom: calc(100% + 6px);
}
` : "";
  var CAPSULE_HEIGHT = 28;
  var EDGE = 8;
  var BAND_MARGIN = 10;
  var MIN_BAND_WIDTH = 260;
  var STATE_GLYPH2 = { failed: "\u2717", waiting: "\u25D0", done: "\u2713", paused: "\u2016", idle: "\u25CB", error: "\u2715" };
  var Capsule = class {
    constructor(options) {
      this.options = options;
      const doc = this.#doc = options.doc;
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
      style.setProperty("-webkit-app-region", "no-drag");
      style.setProperty("app-region", "no-drag");
      this.#shadow = this.host.attachShadow({ mode: "open" });
      adoptStyles(this.#shadow, `:host { all: initial; }
${tokenCss(".root")}${CARD_CSS}
${css}`);
      this.#capsule = this.#h("div", {
        class: "capsule",
        attrs: { role: "button", tabindex: "0", "aria-expanded": "false", "aria-haspopup": "dialog" }
      });
      this.#card = this.#h("div", { class: "card", attrs: { role: "dialog", "aria-label": this.#t.mainline } });
      this.#session = new CardSession(
        {
          doc,
          locale: options.locale,
          invoke: (method, params) => this.options.call ? this.options.call(method, params) : Promise.reject(new Error(`No backend for ${method}`)),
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
          keep: () => void 0,
          settled: () => void 0
        },
        this.#card
      );
      this.#root = this.#h("div", { class: "root", attrs: { hidden: "" } }, this.#capsule, this.#card, this.#session.picker, this.#session.live);
      this.#shadow.append(this.#root);
      applyLook(this.#root, void 0);
      this.#readPosition();
      this.#bind();
      this.#applyScheme();
      this.#cleanup.push(watchScheme(doc, () => this.#applyScheme()));
    }
    options;
    host;
    #doc;
    #shadow;
    #root;
    #capsule;
    #card;
    /** The popover's content and what the user does in it, as on the hover card. */
    #session;
    #t;
    #ht;
    #h;
    #cleanup = [];
    #model = null;
    #threadId = null;
    #open = false;
    #flashing = false;
    #hovered = false;
    #manual = null;
    #x = 0;
    #y = 0;
    #flashTimer;
    // -------------------------------------------------------------------------------------------
    // Public surface
    update(model) {
      if (model.threadId !== this.#threadId) {
        this.#threadId = model.threadId;
        this.#session.close();
      }
      this.#model = model;
      applyLook(this.#root, model.settings);
      this.#render();
    }
    /** Opens the card for a moment, unless the user opened it or is pointing at it. */
    flash(ms = 3e3) {
      if (this.#open || !this.#model?.threadId) return;
      this.#setOpen(true, true);
      clearTimeout(this.#flashTimer);
      this.#flashTimer = setTimeout(() => this.#endFlash(), ms);
    }
    get isOpen() {
      return this.#open;
    }
    reposition() {
      const view = this.#doc.defaultView;
      if (!view) return;
      let x;
      let y;
      this.#capsule.style.maxWidth = "";
      if (this.#manual) {
        x = this.#manual.fx * view.innerWidth + (this.#capsule.offsetWidth || 160) / 2;
        y = this.#manual.y;
      } else {
        const anchor = this.options.anchor();
        x = anchor?.x ?? view.innerWidth / 2;
        y = anchor?.top ?? 56;
        const band2 = anchor?.band;
        const room = band2 ? band2.right - band2.left - 2 * BAND_MARGIN : 0;
        if (band2 && room >= MIN_BAND_WIDTH) {
          const width = Math.min(this.#capsule.offsetWidth || 160, room);
          if (width < (this.#capsule.offsetWidth || 0)) this.#capsule.style.maxWidth = `${Math.floor(room)}px`;
          x = Math.min(Math.max(x, band2.left + BAND_MARGIN + width / 2), band2.right - BAND_MARGIN - width / 2);
          y = band2.top + Math.max(0, (band2.height - CAPSULE_HEIGHT) / 2);
        }
      }
      this.#place(x, y);
    }
    destroy() {
      clearTimeout(this.#flashTimer);
      this.#session.stop();
      for (const stop of this.#cleanup.splice(0)) stop();
      this.host.remove();
    }
    // -------------------------------------------------------------------------------------------
    // Placement and interaction
    get #positionKey() {
      return `codexhost-mainline:position-v2:${this.options.surface}`;
    }
    #readPosition() {
      try {
        const raw = this.options.storage?.getItem(this.#positionKey);
        const parsed = raw ? JSON.parse(raw) : void 0;
        if (typeof parsed?.fx === "number" && typeof parsed.y === "number") this.#manual = { fx: parsed.fx, y: parsed.y };
      } catch {
        this.#manual = null;
      }
    }
    #savePosition() {
      const view = this.#doc.defaultView;
      if (!view) return;
      const left = this.#x - (this.#capsule.offsetWidth || 160) / 2;
      this.#manual = { fx: left / Math.max(1, view.innerWidth), y: this.#y };
      try {
        this.options.storage?.setItem(this.#positionKey, JSON.stringify(this.#manual));
      } catch {
      }
    }
    #resetPosition() {
      this.#manual = null;
      try {
        this.options.storage?.removeItem(this.#positionKey);
        this.options.storage?.removeItem(`codexhost-mainline:position:${this.options.surface}`);
      } catch {
      }
      this.reposition();
    }
    #place(x, y) {
      const view = this.#doc.defaultView;
      if (!view) return;
      const width = this.#capsule.offsetWidth || 160;
      const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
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
    #bind() {
      const capsule = this.#capsule;
      const listen = (target, type, listener, options) => {
        target.addEventListener(type, listener, options);
        this.#cleanup.push(() => target.removeEventListener(type, listener, options));
      };
      listen(capsule, "pointerdown", (event) => {
        if (event.button !== 0) return;
        const start = { x: event.clientX, y: event.clientY, left: this.#x, top: this.#y };
        let moved = false;
        try {
          capsule.setPointerCapture?.(event.pointerId);
        } catch {
        }
        const move = (next) => {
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
      listen(capsule, "keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this.#toggle();
        }
      });
      listen(this.#root, "keydown", (event) => {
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
      listen(this.#card, "focusout", () => {
        setTimeout(() => this.#session.flush(), 0);
      });
      listen(
        this.#doc,
        "pointerdown",
        (event) => {
          if (this.#open && !event.composedPath().includes(this.host) && !this.#session.holding()) this.#setOpen(false);
        },
        { capture: true }
      );
      const view = this.#doc.defaultView;
      if (view) listen(view, "resize", () => this.reposition());
    }
    #toggle() {
      this.#setOpen(!this.#open || this.#flashing);
    }
    #setOpen(open, flashing = false) {
      const was = this.#open;
      this.#open = open;
      this.#flashing = open && flashing;
      if (!open) clearTimeout(this.#flashTimer);
      this.#root.toggleAttribute("data-open", open);
      this.#capsule.setAttribute("aria-expanded", String(open));
      const caret = this.#capsule.querySelector(".cap-caret");
      if (caret) caret.textContent = open ? "\u25B4" : "\u25BE";
      if (open) {
        this.#renderCard(false, !was);
        this.reposition();
      } else if (was) this.#session.close();
    }
    #endFlash() {
      if (!this.#flashing || this.#hovered || this.#session.typing()) return;
      this.#setOpen(false);
    }
    #applyScheme() {
      this.#root.setAttribute("data-scheme", detectScheme(this.#doc));
    }
    /** Opens the conversation a piece of news came from, marking it seen. */
    #openFrom(ref) {
      const origin = ref.origin;
      if (!origin) return;
      void Promise.resolve().then(() => this.options.call?.("refs.seen", { key: ref.key })).catch(() => void 0);
      this.#setOpen(false);
      if (origin.hostId) this.options.openThread(origin.threadId, origin.hostId);
      else this.options.openThread(origin.threadId);
    }
    // -------------------------------------------------------------------------------------------
    // Rendering
    #render() {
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
    #renderCapsule(view) {
      const h = this.#h;
      const t = this.#t;
      const ht = this.#ht;
      const model = this.#model;
      const capsule = this.#capsule;
      const offline = model.offline;
      const open = view.spinoffs.filter((spinoff) => spinoff.state === "open");
      capsule.toggleAttribute("data-drift", open.length > 0 && !view.draft);
      capsule.toggleAttribute("data-empty", view.draft);
      const state = cardState(view, model.summarizing === true);
      const tone = offline || !view.draft && view.status !== "active" ? "muted" : open.length && !view.draft ? "drift" : "accent";
      const glyph = state === "running" || state === "summarizing" ? h("span", { class: "dots", attrs: { "aria-hidden": "true" } }, ...Array.from({ length: 9 }, (_, index) => h("i", { attrs: { "data-i": String(index) } }))) : h("span", { class: "g", text: STATE_GLYPH2[state], attrs: { "aria-hidden": "true" } });
      const children2 = [];
      const tooltip = [];
      const news = model.alerts ?? [];
      capsule.toggleAttribute("data-alert", news.length > 0);
      if (news.length) {
        const first = news[0];
        children2.push(h("span", { class: "cap-news" }, h("span", { class: "pix", attrs: { "aria-hidden": "true" } }), h("span", { text: String(news.length) })));
        tooltip.push(news.length === 1 ? t.newsOne(first.number) : t.newsMany(news.length), ...news.map((ref) => `#${ref.number} ${ref.title ?? ""} \xB7 ${t.reason(ref.activity?.reason ?? "")}`));
      }
      children2.push(h("span", { class: "cap-state", attrs: { "data-state": state, "data-tone": tone, title: ht.state[state] } }, glyph), h("span", { class: "cap-title", text: view.title }));
      const tags = (view.shownTags ?? []).slice(0, 2);
      if (view.draft) {
        children2.push(h("span", { class: "cap-label", text: t.draftLabel }));
        tooltip.push(t.labelled(t.draftLabel, view.title), t.noMainline);
      } else {
        const current = view.current?.title ?? view.now?.text;
        if (current) children2.push(h("span", { class: "cap-now" }, h("span", { class: "cap-label", text: ht.now }), h("span", { class: "cap-now-text", text: current })));
        if (view.progress.total) children2.push(h("span", { class: "cap-count", text: t.progress(view.progress.done, view.progress.total) }));
        tooltip.push(view.title, ht.state[state]);
        if (tags.length) tooltip.push(tags.map((tag) => `#${tag}`).join(" "));
        if (view.current) tooltip.push(t.labelled(t.milestones, view.current.title));
        if (view.now) tooltip.push(t.labelled(t.doing, view.now.text));
        if (open.length) tooltip.push(t.labelled(ht.spinoffs, open[0].text));
      }
      if (offline) tooltip.unshift(t.offline);
      children2.push(h("span", { class: "cap-caret", text: this.#open ? "\u25B4" : "\u25BE", attrs: { "aria-hidden": "true" } }));
      capsule.replaceChildren(...children2.filter((child) => child !== null));
      capsule.title = tooltip.join("\n");
      capsule.setAttribute("aria-label", t.joinParts(tooltip));
    }
    /** The popover: the hover card's content for the open conversation, and where the overview is. */
    #renderCard(force = false, fromTop = false) {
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
          ...model.alerts ? { news: model.alerts } : {},
          ...model.summarizing ? { summarizing: true } : {}
        }
      );
    }
  };

  // src/ui/controller.ts
  function summarizingOf(result) {
    const ids = result.summarizer?.summarizing;
    return Array.isArray(ids) && ids.length ? ids.filter((id) => typeof id === "string").slice(0, SUMMARIZING_LISTED) : void 0;
  }
  var POLL_MS = 2e3;
  var MAX_BACKOFF_MS = 3e4;
  var FLASH_MS = 3e3;
  var DIAGNOSE_EVERY_MS = 5e3;
  function safeStorage(view) {
    try {
      return view?.localStorage ?? null;
    } catch {
      return null;
    }
  }
  var DEBUG_KEY = "codexhost-mainline:debug";
  function diagnosticsOn(view) {
    try {
      return safeStorage(view ?? null)?.getItem(DEBUG_KEY) === "1";
    } catch {
      return false;
    }
  }
  function clientId(view) {
    try {
      const uuid = (view?.crypto ?? globalThis.crypto)?.randomUUID?.();
      if (uuid) return uuid;
    } catch {
    }
    return `c${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12).padEnd(10, "0")}`;
  }
  function hostParams(adapter, threadId) {
    const hostId = threadId ? adapter.hostOf?.(threadId) : void 0;
    return hostId ? { hostId } : {};
  }
  function startController(adapter) {
    const doc = adapter.doc;
    const view = doc.defaultView;
    const locale = localeOf(doc.documentElement.lang || view?.navigator.language);
    const client = clientId(view);
    let data = null;
    let current = null;
    let loaded = null;
    let loading = null;
    let flashWanted = false;
    let offline = false;
    let failures = 0;
    let timer;
    let polling;
    let again = false;
    let disposed = false;
    let localeSent = false;
    const listeners = /* @__PURE__ */ new Set();
    let lastDiagnosis = "";
    let lastDiagnosisAt = 0;
    const diagnose = () => {
      if (!adapter.describe || disposed || !diagnosticsOn(view)) return;
      let text;
      try {
        text = JSON.stringify({ ...adapter.describe(), capsule: capsuleBox() });
      } catch {
        return;
      }
      if (text === lastDiagnosis || Date.now() - lastDiagnosisAt < DIAGNOSE_EVERY_MS) return;
      lastDiagnosis = text;
      lastDiagnosisAt = Date.now();
      void adapter.invoke("diagnose", { surface: adapter.surface, report: JSON.parse(text) }).catch(() => void 0);
    };
    const capsuleBox = () => {
      const host = doc.querySelector("[data-codexhost-mainline]");
      const capsuleElement = host?.shadowRoot?.querySelector(".capsule");
      const rect = capsuleElement?.getBoundingClientRect();
      return rect && rect.width > 0 ? [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width)] : null;
    };
    let capsule = null;
    let unmount;
    const capsuleWanted = (want) => {
      if (want && !capsule) {
        capsule = new Capsule({
          doc,
          locale,
          surface: adapter.surface,
          mutate: async (params) => {
            await adapter.invoke("mutate", { ...params, ...hostParams(adapter, params.threadId) });
            await refresh();
          },
          openThread: (threadId, hostId) => hostId ? adapter.openThread(threadId, hostId) : adapter.openThread(threadId),
          call: (method, params) => adapter.invoke(method, params),
          refresh: () => refresh(),
          hostOf: (threadId) => hostParams(adapter, threadId).hostId,
          anchor: () => adapter.anchor(),
          storage: safeStorage(view)
        });
        unmount = adapter.mount(capsule.host);
      } else if (!want && capsule) {
        capsule.destroy();
        unmount?.();
        capsule = null;
        unmount = void 0;
      }
      return capsule;
    };
    const render = () => {
      const shown = capsuleWanted(Boolean(data?.settings.showCapsule));
      if (!shown) return;
      const viewFor = loaded && loaded.threadId === current ? loaded.view : null;
      shown.update({
        // Stay hidden until the first state and the conversation's view arrive, so nothing flickers.
        threadId: data ? current : null,
        view: viewFor,
        settings: data?.settings ?? DEFAULT_SETTINGS,
        offline,
        now: Date.now(),
        alerts: data?.alerts ?? [],
        summarizing: Boolean(current && data?.summarizing?.includes(current))
      });
    };
    const loadView = async () => {
      const threadId = current;
      const version = data?.version;
      if (!threadId || !version) return;
      if (loaded?.threadId === threadId && loaded.version === version) return;
      const key = `${threadId}|${version}`;
      if (loading === key) return;
      loading = key;
      try {
        const next = await adapter.invoke("conversation", { threadId, ...hostParams(adapter, threadId) });
        if (disposed || current !== threadId) return;
        loaded = { threadId, version, view: next };
        render();
        if (flashWanted) {
          flashWanted = false;
          if (!next.draft && next.status === "active") capsule?.flash(FLASH_MS);
        }
      } catch {
      } finally {
        if (loading === key) loading = null;
      }
    };
    const schedule = (ms) => {
      clearTimeout(timer);
      if (!disposed) timer = setTimeout(() => void refresh(), ms);
    };
    const pollOnce = async () => {
      const params = {
        client,
        ...data ? { version: data.version } : {},
        ...current ? { focus: { threadId: current, surface: adapter.surface, ...hostParams(adapter, current) } } : {},
        ...localeSent ? {} : { locale, localeSource: "surface" }
      };
      try {
        const result = await adapter.invoke("snapshot", params);
        localeSent = true;
        failures = 0;
        const wasOffline = offline;
        offline = false;
        if (result.state) {
          const summarizing = summarizingOf(result);
          data = {
            state: result.state,
            info: result.info ?? {},
            settings: result.settings ?? DEFAULT_SETTINGS,
            version: result.version,
            alerts: result.alerts ?? [],
            parents: result.parents ?? {},
            hosts: result.hosts ?? {},
            ...summarizing ? { summarizing } : {},
            ...result.command ? { command: result.command } : {},
            ...result.reveal ? { reveal: result.reveal } : {}
          };
          adapter.onData?.(data, current);
          render();
          for (const listener of [...listeners]) {
            try {
              listener(result.version, data);
            } catch {
            }
          }
        } else if (wasOffline) render();
        else capsule?.reposition();
        await loadView();
        diagnose();
      } catch {
        if (disposed) return;
        failures += 1;
        if (!offline) {
          offline = true;
          render();
        }
      }
    };
    async function refresh() {
      if (disposed) return;
      if (polling) {
        again = true;
        return polling;
      }
      if (doc.visibilityState === "hidden") {
        clearTimeout(timer);
        return;
      }
      polling = pollOnce().finally(() => {
        polling = void 0;
      });
      await polling;
      if (again && !disposed) {
        again = false;
        return refresh();
      }
      schedule(failures ? Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** failures) : POLL_MS);
    }
    const stopWatching = adapter.watchCurrentThread((threadId) => {
      if (threadId === current) return;
      const previous = current;
      current = threadId;
      flashWanted = previous !== null && threadId !== null;
      render();
      void loadView();
      void refresh();
    });
    const onVisibility = () => {
      if (doc.visibilityState === "visible") void refresh();
    };
    doc.addEventListener("visibilitychange", onVisibility);
    void refresh();
    return {
      refresh,
      current: () => current,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      dispose() {
        disposed = true;
        listeners.clear();
        clearTimeout(timer);
        stopWatching();
        doc.removeEventListener("visibilitychange", onVisibility);
        capsuleWanted(false);
        adapter.dispose?.();
      }
    };
  }

  // src/core/favorites.ts
  var ANNOTATION = /:{1,2}codex-annotation\{[^}]*\}[ \t]*/gu;
  function cleanPassage(text) {
    return text.replace(ANNOTATION, "").trim();
  }
  function skeleton2(text) {
    let out = "";
    const source = text.replace(ANNOTATION, "").replace(/^\s*(?:```|~~~)[^\n]*$/gmu, "").replace(/!?\[([^\]]*)\]\([^)]*\)/gu, "$1");
    for (const char of source) if (KEPT.test(char)) out += char.toLowerCase();
    return out;
  }
  var KEPT = /[\p{L}\p{N}]/u;
  var NEEDLE_MIN = 6;
  var NEEDLE_MAX = 40;
  function needlesOf(text, count = 3) {
    const lines = cleanPassage(text).split(/\n+/u).map((line) => skeleton2(line)).filter((line) => line.length >= NEEDLE_MIN).sort((a, b) => b.length - a.length).map((line) => line.slice(0, NEEDLE_MAX));
    const whole = skeleton2(text);
    if (!lines.length && whole.length >= NEEDLE_MIN) lines.push(whole.slice(0, NEEDLE_MAX));
    return [...new Set(lines)].slice(0, count);
  }

  // src/ui/favorites/find.ts
  var MESSAGE_SELECTOR = "[data-chat-flow-kind], [data-turn-key], [data-content-search-turn-key], [data-message-id], [data-message-author-role]";
  var EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"]';
  var elementOf = (node) => !node ? null : node.nodeType === 1 ? node : node.parentElement;
  function messageOf(node) {
    const element = elementOf(node);
    if (!element || element.closest(EDITABLE)) return null;
    return element.closest(MESSAGE_SELECTOR);
  }
  function roleOf(node) {
    const holder = elementOf(node)?.closest("[data-message-author-role], [data-chat-flow-kind]");
    const value = (holder?.getAttribute("data-message-author-role") ?? holder?.getAttribute("data-chat-flow-kind") ?? "").toLowerCase();
    if (value.includes("user")) return "user";
    if (value.includes("assistant") || value.includes("agent")) return "agent";
    return void 0;
  }
  function messageRoots(doc) {
    return [...doc.querySelectorAll(MESSAGE_SELECTOR)].filter((element) => !element.parentElement?.closest(MESSAGE_SELECTOR));
  }
  function textMap(doc) {
    let text = "";
    const spots = [];
    for (const root of messageRoots(doc)) {
      const walker = doc.createTreeWalker(
        root,
        4
        /* NodeFilter.SHOW_TEXT */
      );
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (parent && (parent.closest("style, script, noscript") || parent.closest(EDITABLE))) continue;
        const value = node.data;
        let offset = 0;
        for (const char of value) {
          const end = offset + char.length;
          if (KEPT.test(char))
            for (const unit of char.toLowerCase()) {
              text += unit;
              spots.push({ node, start: offset, end });
            }
          offset = end;
        }
      }
    }
    return { text, spots };
  }
  var FULL_MAX = 4e3;
  var FULL_MIN = 4;
  var EDGE2 = 40;
  function findPassage(doc, passage) {
    const { text, spots } = textMap(doc);
    if (!text) return null;
    const whole = skeleton2(passage);
    let start = -1;
    let end = -1;
    if (whole.length >= FULL_MIN && whole.length <= FULL_MAX) {
      start = text.indexOf(whole);
      if (start >= 0) end = start + whole.length;
    }
    if (start < 0) {
      let anchor = -1;
      let needle = "";
      for (const candidate of needlesOf(passage)) {
        anchor = text.indexOf(candidate);
        if (anchor >= 0) {
          needle = candidate;
          break;
        }
      }
      if (anchor < 0) return null;
      start = anchor;
      end = anchor + needle.length;
      const lines = cleanPassage(passage).split(/\n+/u).map((line) => skeleton2(line)).filter((line) => line.length >= 2);
      const first = lines[0]?.slice(0, EDGE2);
      const last = lines[lines.length - 1]?.slice(-EDGE2);
      if (first) {
        const at = text.indexOf(first, Math.max(0, anchor - whole.length - 200));
        if (at >= 0 && at <= anchor) start = at;
      }
      if (last) {
        const at = text.indexOf(last, anchor);
        if (at >= 0 && at - anchor <= whole.length * 1.5 + 400) end = Math.max(end, at + last.length);
      }
    }
    const from = spots[start];
    const to = spots[end - 1];
    if (!from || !to) return null;
    const range = doc.createRange();
    range.setStart(from.node, from.start);
    range.setEnd(to.node, to.end);
    return range;
  }
  function scrollerOf(element) {
    const view = element?.ownerDocument.defaultView;
    for (let node = element?.parentElement ?? null; node && view; node = node.parentElement) {
      const overflow = view.getComputedStyle(node).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight + 4) return node;
    }
    return null;
  }

  // src/ui/favorites/index.ts
  var HOST_ATTRIBUTE = "data-codexhost-mainline-favorites";
  var HIGHLIGHT_NAME = "codexhost-mainline-favorite";
  var SETTLE_MS = 180;
  var REPLACE_MS = [120, 360];
  var FEEDBACK_MS = 1400;
  var FAILED_MS = 2600;
  var HIGHLIGHT_MS = 12e3;
  var TOAST_MS = 3200;
  var REVEAL_FOR_MS = 16e3;
  var REVEAL_EVERY_MS = 450;
  var REVEAL_SCROLL_AFTER_MS = 1800;
  var REVEAL_SCROLLS = 14;
  var GAP = 6;
  var MARGIN = 8;
  var MIN_CHARS = 2;
  var zh3 = {
    save: "\u6536\u85CF",
    saving: "\u6536\u85CF\u4E2D\u2026",
    saved: "\u5DF2\u6536\u85CF",
    again: "\u5DF2\u6536\u85CF\u8FC7",
    failed: (reason) => `\u6536\u85CF\u5931\u8D25\uFF1A${reason}`,
    full: "\u6536\u85CF\u5DF2\u6EE1\uFF0C\u8BF7\u5728\u603B\u89C8\u9875\u5220\u9664\u4E0D\u7528\u7684\u6536\u85CF",
    busy: "\u6B63\u5728\u5199\u5165\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5",
    cause: (code, message) => strings("zh-CN").error(code, message),
    title: "\u6536\u85CF\u8FD9\u6BB5",
    notFound: "\u6CA1\u5728\u5BF9\u8BDD\u91CC\u627E\u5230\u8FD9\u6BB5\u539F\u6587"
  };
  var en3 = {
    save: "Save",
    saving: "Saving\u2026",
    saved: "Saved",
    again: "Saved before",
    failed: (reason) => `Could not save: ${reason}`,
    full: "the saved passages are full; delete some in the overview",
    busy: "busy; try again in a moment",
    cause: (code, message) => strings("en").error(code, message),
    title: "Save this passage",
    notFound: "The saved passage was not found in this conversation"
  };
  function failureReason(t, error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = errorCodeOf(error);
    const reason = code === "FAVORITES_FULL" ? t.full : code === "LOCKED" ? t.busy : isErrorCode(code) ? t.cause(code, message) : errorDetail(message);
    const chars = Array.from(reason.trim());
    return chars.length > 80 ? `${chars.slice(0, 79).join("")}\u2026` : chars.join("");
  }
  function favoriteStrings(locale) {
    return locale === "zh-CN" ? zh3 : en3;
  }
  var FAVORITES_CSS = `
:host { all: initial; }
${tokenCss(".root")}
.fav, .toast {
  position: fixed;
  box-sizing: border-box;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}
.fav {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--sb-line);
  border-radius: 3px;
  background: var(--sb-surface);
  -webkit-backdrop-filter: var(--sb-blur);
  backdrop-filter: var(--sb-blur);
  box-shadow: var(--sb-shadow);
  color: var(--sb-fg);
  font: 11.5px/1 var(--sb-mono);
  white-space: nowrap;
  cursor: pointer;
}
.fav:hover { background: var(--sb-hover); }
.fav:focus-visible { outline: 2px solid var(--sb-accent); outline-offset: 1px; }
.fav .star { color: var(--sb-accent); font-size: 12px; }
.fav[data-state="saved"] .star, .fav[data-state="again"] .star { color: var(--sb-ok); }
.fav[data-state="failed"] .star { color: var(--sb-danger); }
.fav[data-state="saving"] { color: var(--sb-muted); cursor: progress; }
/* A failure says why on the button; a long reason is cut, and its whole text is the tooltip. */
.fav .label { max-width: min(420px, calc(100vw - 64px)); overflow: hidden; text-overflow: ellipsis; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.toast {
  left: 50%;
  transform: translateX(-50%);
  max-width: min(520px, calc(100vw - 32px));
  padding: 8px 14px;
  border: 1px solid var(--sb-line);
  border-radius: 6px;
  background: var(--sb-surface);
  -webkit-backdrop-filter: var(--sb-blur);
  backdrop-filter: var(--sb-blur);
  box-shadow: var(--sb-shadow);
  color: var(--sb-fg);
  font: 12.5px/1.5 var(--sb-sans);
}
[hidden] { display: none !important; }
`;
  var HIGHLIGHT_CSS = `::highlight(${HIGHLIGHT_NAME}) { background-color: rgba(250, 204, 21, 0.8); color: #1f2328; }`;
  var boxOf = (rect) => ({
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height
  });
  var TOOLBAR_CANDIDATES = '[class*="popover" i], [class*="toolbar" i], [role="toolbar"], [role="menu"], [data-radix-popper-content-wrapper]';
  function hostToolbar(doc, rects, own) {
    const first = rects[0];
    const last = rects[rects.length - 1];
    if (!first || !last) return null;
    const left = Math.min(...rects.map((rect) => rect.left)) - 160;
    const right = Math.max(...rects.map((rect) => rect.right)) + 160;
    let candidates = [];
    try {
      candidates = [...doc.querySelectorAll(TOOLBAR_CANDIDATES), ...doc.querySelectorAll(":popover-open")];
    } catch {
      candidates = [...doc.querySelectorAll(TOOLBAR_CANDIDATES)];
    }
    let best = null;
    for (const element of candidates) {
      if (element === own || own.contains(element) || messageOf(element)) continue;
      if (!element.matches("button, [role=button]") && !element.querySelector("button, [role=button]")) continue;
      const box = boxOf(element.getBoundingClientRect());
      if (box.width <= 0 || box.height <= 0 || box.height > 64 || box.width > 520) continue;
      if (box.right < left || box.left > right) continue;
      const above = first.top - box.bottom;
      const below = box.top - last.bottom;
      const distance = above >= -4 && above <= 72 ? above : below >= -4 && below <= 72 ? below : Number.POSITIVE_INFINITY;
      if (distance === Number.POSITIVE_INFINITY) continue;
      if (!best || distance < best.distance) best = { box, distance };
    }
    return best?.box ?? null;
  }
  function overlayAt(doc, own, x, y) {
    let hits;
    try {
      hits = doc.elementsFromPoint(x, y);
    } catch {
      return null;
    }
    const top = hits.find((element) => element !== own && !own.contains(element) && element !== doc.documentElement && element !== doc.body);
    if (!top || messageOf(top) || top.querySelector(MESSAGE_SELECTOR)) return null;
    const view = doc.defaultView;
    let box = null;
    let positioned = false;
    for (let node = top; node && node !== doc.body; node = node.parentElement) {
      const rect = boxOf(node.getBoundingClientRect());
      if (rect.height > 64 || rect.width > 520 || node.querySelector(MESSAGE_SELECTOR)) break;
      box = rect;
      const position = view?.getComputedStyle(node).position;
      if (position === "fixed" || position === "absolute") positioned = true;
    }
    return positioned && box && box.width > 0 && box.height > 0 ? box : null;
  }
  function buttonSpot(rects, toolbar, size, viewport) {
    const first = rects[0];
    const last = rects[rects.length - 1];
    const height = toolbar ? Math.max(24, Math.min(36, toolbar.height)) : size.height;
    let left;
    let top;
    if (toolbar) {
      left = toolbar.right + GAP;
      if (left + size.width > viewport.width - MARGIN) left = toolbar.left - GAP - size.width;
      top = toolbar.top + (toolbar.height - height) / 2;
    } else {
      left = last.right - size.width / 2;
      top = first.top - height - GAP;
      if (top < MARGIN) top = last.bottom + GAP;
    }
    left = Math.max(MARGIN, Math.min(left, viewport.width - size.width - MARGIN));
    top = Math.max(MARGIN, Math.min(top, viewport.height - height - MARGIN));
    return { left: Math.round(left), top: Math.round(top), height: Math.round(height) };
  }
  function startFavorites(adapter, controller) {
    if (!adapter.doc.defaultView) return () => void 0;
    const favorites = new ConversationFavorites(adapter, controller);
    return () => favorites.stop();
  }
  var ConversationFavorites = class {
    #adapter;
    #controller;
    #doc;
    #win;
    #t;
    #host;
    #button;
    #label;
    /** Says how saving went, for screen readers. */
    #status;
    #toast;
    /** Holds the button and the toast, in the page's light or dark. */
    #root;
    #cleanup = [];
    #timers = /* @__PURE__ */ new Set();
    #unmount = void 0;
    /** What the button would save: the selection when it settled. */
    #pending = null;
    #state = "idle";
    #dragging = false;
    #settleTimer;
    #feedbackTimer;
    #toastTimer;
    #highlightTimer;
    #highlightSheet = null;
    #revealed = /* @__PURE__ */ new Set();
    #revealing = null;
    #lastReport = "";
    #stopped = false;
    constructor(adapter, controller) {
      this.#adapter = adapter;
      this.#controller = controller;
      const doc = this.#doc = adapter.doc;
      this.#win = doc.defaultView;
      this.#t = favoriteStrings(hoverLocale(doc));
      const h = builder(doc);
      this.#host = doc.createElement("div");
      this.#host.setAttribute(HOST_ATTRIBUTE, adapter.surface);
      const style = this.#host.style;
      style.position = "fixed";
      style.left = "0";
      style.top = "0";
      style.width = "0";
      style.height = "0";
      style.zIndex = "2147483002";
      style.pointerEvents = "none";
      const shadow = this.#host.attachShadow({ mode: "open" });
      adoptStyles(shadow, FAVORITES_CSS);
      this.#label = h("span", { class: "label", text: this.#t.save });
      this.#button = h(
        "button",
        { class: "fav", title: this.#t.title, attrs: { type: "button", hidden: "", "data-state": "idle" } },
        h("span", { class: "star", text: "\u2605", attrs: { "aria-hidden": "true" } }),
        this.#label
      );
      this.#status = h("div", { class: "sr-only", attrs: { role: "status", "aria-live": "polite" } });
      this.#toast = h("div", { class: "toast", attrs: { role: "status", hidden: "" } });
      this.#root = h("div", { class: "root" }, this.#button, this.#status, this.#toast);
      applyLook(this.#root, void 0);
      shadow.append(this.#root);
      this.#button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      this.#button.addEventListener("mousedown", (event) => event.preventDefault());
      this.#button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void this.#save();
      });
      this.#unmount = adapter.mount(this.#host);
      this.#listen(doc, "selectionchange", () => this.#selectionChanged());
      this.#listen(doc, "pointerdown", (event) => {
        if (this.#host.contains(event.target)) return;
        this.#dragging = true;
        this.#clearHighlightSoon();
      }, true);
      this.#listen(doc, "pointerup", () => {
        this.#dragging = false;
        this.#settleSoon();
      }, true);
      this.#listen(doc, "keyup", (event) => {
        if (event.shiftKey || event.key.startsWith("Arrow")) this.#settleSoon();
      }, true);
      this.#listen(doc, "keydown", (event) => {
        if (event.key === "Escape") this.#hideButton();
      }, true);
      this.#listen(this.#win, "scroll", () => this.#follow(), true);
      this.#listen(this.#win, "resize", () => this.#follow());
      this.#cleanup.push(controller.subscribe((_version, data) => this.#onData(data)));
      this.#later(() => this.#describeMessages(), 4e3);
    }
    #describeMessages() {
      if (!diagnosticsOn(this.#win)) return;
      const count = (selector) => this.#doc.querySelectorAll(selector).length;
      this.#report({
        messages: {
          flow: count("[data-chat-flow-kind]"),
          turnKey: count("[data-turn-key]"),
          searchKey: count("[data-content-search-turn-key]"),
          messageId: count("[data-message-id]"),
          role: count("[data-message-author-role]"),
          roots: messageRoots(this.#doc).length
        }
      });
    }
    stop() {
      if (this.#stopped) return;
      this.#stopped = true;
      for (const undo of this.#cleanup.splice(0)) undo();
      for (const timer of this.#timers) clearTimeout(timer);
      clearTimeout(this.#settleTimer);
      clearTimeout(this.#feedbackTimer);
      clearTimeout(this.#toastTimer);
      if (this.#revealing) clearTimeout(this.#revealing.timer);
      this.#clearHighlight();
      if (this.#highlightSheet) {
        const sheet = this.#highlightSheet;
        this.#doc.adoptedStyleSheets = this.#doc.adoptedStyleSheets.filter((item) => item !== sheet);
      }
      this.#unmount?.();
      this.#host.remove();
    }
    #listen(target, type, listener, capture = false) {
      target.addEventListener(type, listener, capture);
      this.#cleanup.push(() => target.removeEventListener(type, listener, capture));
    }
    #later(fn, ms) {
      const timer = setTimeout(() => {
        this.#timers.delete(timer);
        if (!this.#stopped) fn();
      }, ms);
      this.#timers.add(timer);
    }
    // -------------------------------------------------------------------------------------------
    // Saving a selection
    #selectionChanged() {
      if (this.#state === "saving") return;
      const selection = this.#win.getSelection();
      if (!selection || selection.isCollapsed) {
        if (this.#state === "idle") this.#hideButton();
        return;
      }
      if (!this.#dragging) this.#settleSoon();
    }
    #settleSoon() {
      clearTimeout(this.#settleTimer);
      this.#settleTimer = setTimeout(() => this.#settle(), SETTLE_MS);
    }
    /** The selection, when it is text in the open conversation's messages. */
    #selected() {
      const selection = this.#win.getSelection();
      const threadId = this.#controller.current();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0 || !threadId) return null;
      if (!messageOf(selection.anchorNode) || !messageOf(selection.focusNode)) return null;
      const text = selection.toString().trim();
      if (Array.from(text).length < MIN_CHARS) return null;
      const range = selection.getRangeAt(0);
      const role = roleOf(range.startContainer);
      return { range, text, threadId, ...role ? { role } : {} };
    }
    #settle() {
      if (this.#stopped || this.#state === "saving") return;
      const found = this.#selected();
      if (!found) {
        if (this.#state === "idle") this.#hideButton();
        return;
      }
      if (this.#state !== "idle" && this.#pending?.text === found.text) return;
      this.#pending = { threadId: found.threadId, ...hostParams(this.#adapter, found.threadId), text: found.text, ...found.role ? { role: found.role } : {} };
      this.#setState("idle");
      this.#place(found.range);
      for (const ms of REPLACE_MS) this.#later(() => this.#follow(), ms);
    }
    /** Places the button again for the current selection (scrolling, the host's toolbar appearing). */
    #follow() {
      if (this.#button.hidden || this.#state === "saving") return;
      const selection = this.#win.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
        if (this.#state === "idle") this.#hideButton();
        return;
      }
      this.#place(selection.getRangeAt(0));
    }
    #place(range) {
      const rects = [...range.getClientRects()].map(boxOf).filter((rect) => rect.width > 0 || rect.height > 0);
      const view = { width: this.#win.innerWidth, height: this.#win.innerHeight };
      if (!rects.length || rects.every((rect) => rect.bottom < 0 || rect.top > view.height)) {
        this.#hideButton();
        return;
      }
      this.#applyScheme();
      this.#button.hidden = false;
      const measured = this.#button.getBoundingClientRect();
      const size = { width: measured.width || 64, height: 28 };
      let toolbar = hostToolbar(this.#doc, rects, this.#host);
      let spot = buttonSpot(rects, toolbar, size, view);
      if (!toolbar) {
        const first = rects[0];
        const last = rects[rects.length - 1];
        toolbar = overlayAt(this.#doc, this.#host, spot.left + size.width / 2, spot.top + spot.height / 2) ?? overlayAt(this.#doc, this.#host, (Math.min(first.left, last.left) + Math.max(first.right, last.right)) / 2, first.top - 18);
        if (toolbar) spot = buttonSpot(rects, toolbar, size, view);
      }
      const style = this.#button.style;
      style.left = `${spot.left}px`;
      style.top = `${spot.top}px`;
      style.height = `${spot.height}px`;
      this.#report({ shown: true, beside: Boolean(toolbar), toolbar: toolbar ? [toolbar.left, toolbar.top, toolbar.width, toolbar.height].map(Math.round) : null, at: [spot.left, spot.top] });
    }
    /** The page's light or dark, read when something is about to show. */
    #applyScheme() {
      let scheme;
      try {
        scheme = detectScheme(this.#doc);
      } catch {
        scheme = "light";
      }
      if (this.#root.getAttribute("data-scheme") !== scheme) this.#root.setAttribute("data-scheme", scheme);
    }
    #hideButton() {
      clearTimeout(this.#feedbackTimer);
      this.#button.hidden = true;
      this.#pending = null;
      this.#setState("idle");
    }
    /** `reason`: why saving failed, shown on the button. */
    #setState(state, reason = "") {
      this.#state = state;
      this.#button.dataset.state = state;
      const label = { idle: this.#t.save, saving: this.#t.saving, saved: this.#t.saved, again: this.#t.again, failed: this.#t.failed(reason) }[state];
      this.#label.textContent = label;
      this.#status.textContent = state === "saved" || state === "again" || state === "failed" ? label : "";
    }
    async #save() {
      const pending = this.#pending;
      if (!pending || this.#state === "saving") return;
      this.#setState("saving");
      try {
        const result = await this.#adapter.invoke("favorites.add", pending);
        if (this.#stopped) return;
        this.#setState(result.added ? "saved" : "again");
        this.#feedbackTimer = setTimeout(() => this.#hideButton(), FEEDBACK_MS);
      } catch (error) {
        if (this.#stopped) return;
        const reason = failureReason(this.#t, error);
        this.#setState("failed", reason);
        this.#button.title = this.#t.failed(reason);
        this.#follow();
        this.#feedbackTimer = setTimeout(() => {
          this.#button.title = this.#t.title;
          this.#hideButton();
        }, FAILED_MS);
      }
    }
    // -------------------------------------------------------------------------------------------
    // Showing a saved passage again
    #onData(data) {
      applyLook(this.#root, data.settings);
      const reveal = data.reveal;
      if (!reveal || this.#revealed.has(reveal.id) || reveal.threadId !== this.#controller.current()) return;
      this.#revealed.add(reveal.id);
      this.#reveal(reveal);
    }
    /** Looks for the passage until it is on screen, loading older turns after a while; then marks it. */
    #reveal(reveal) {
      if (this.#revealing) clearTimeout(this.#revealing.timer);
      const started = Date.now();
      let scrolls = 0;
      let tries = 0;
      let hidden = false;
      const revealing = { id: reveal.id, timer: void 0 };
      this.#revealing = revealing;
      const finish = (found) => {
        if (this.#revealing === revealing) this.#revealing = null;
        void this.#adapter.invoke("favorites.revealed", { id: reveal.id }).catch(() => void 0);
        this.#report({ reveal: found, tries, scrolls, hidden, ms: Date.now() - started });
        if (!found && !hidden) this.#showToast(this.#t.notFound);
      };
      const attempt = () => {
        if (this.#stopped || this.#revealing !== revealing) return;
        if (this.#controller.current() !== reveal.threadId) {
          finish(false);
          return;
        }
        tries += 1;
        const range = findPassage(this.#doc, reveal.text);
        hidden = Boolean(range) && range.getClientRects().length === 0;
        if (range && !hidden) {
          this.#highlight(range);
          finish(true);
          return;
        }
        const elapsed = Date.now() - started;
        if (elapsed >= REVEAL_FOR_MS) {
          finish(false);
          return;
        }
        if (!range && elapsed >= REVEAL_SCROLL_AFTER_MS && scrolls < REVEAL_SCROLLS) {
          const scroller = scrollerOf(messageRoots(this.#doc)[0]);
          if (scroller && scroller.scrollTop > 0) {
            scroller.scrollTop = 0;
            scrolls += 1;
          }
        }
        revealing.timer = setTimeout(attempt, REVEAL_EVERY_MS);
      };
      attempt();
    }
    #highlight(range) {
      this.#clearHighlight();
      const start = range.startContainer;
      const element = start.nodeType === 1 ? start : start.parentElement;
      element?.scrollIntoView({ block: "center", inline: "nearest" });
      const registry = this.#win.CSS?.highlights;
      const HighlightClass = this.#win.Highlight;
      if (registry && HighlightClass) {
        this.#ensureHighlightStyle();
        registry.set(HIGHLIGHT_NAME, new HighlightClass(range));
      } else {
        const selection = this.#win.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      this.#highlightTimer = setTimeout(() => this.#clearHighlight(), HIGHLIGHT_MS);
    }
    #ensureHighlightStyle() {
      if (this.#highlightSheet) return;
      const Sheet = this.#win.CSSStyleSheet;
      try {
        const sheet = new Sheet();
        sheet.replaceSync(HIGHLIGHT_CSS);
        this.#doc.adoptedStyleSheets = [...this.#doc.adoptedStyleSheets, sheet];
        this.#highlightSheet = sheet;
      } catch {
      }
    }
    /** Clicking anywhere a moment after the passage was shown takes the highlight off. */
    #clearHighlightSoon() {
      if (this.#highlightTimer === void 0) return;
      this.#later(() => this.#clearHighlight(), 250);
    }
    #clearHighlight() {
      clearTimeout(this.#highlightTimer);
      this.#highlightTimer = void 0;
      const registry = this.#win.CSS?.highlights;
      registry?.delete(HIGHLIGHT_NAME);
    }
    #showToast(text) {
      clearTimeout(this.#toastTimer);
      this.#applyScheme();
      this.#toast.textContent = text;
      this.#toast.style.top = "64px";
      this.#toast.hidden = false;
      this.#toastTimer = setTimeout(() => {
        this.#toast.hidden = true;
      }, TOAST_MS);
    }
    /**
     * Tells the backend log where the button went and how showing a passage went (rate limited there),
     * only while this surface's diagnostics are on (`diagnosticsOn`).
     */
    #report(report) {
      if (!diagnosticsOn(this.#win)) return;
      const text = JSON.stringify(report);
      if (text === this.#lastReport) return;
      this.#lastReport = text;
      void this.#adapter.invoke("diagnose", { surface: `${this.#adapter.surface}-favorites`, report }).catch(() => void 0);
    }
  };

  // src/ui/hover/layout.ts
  var CARD_WIDTH = 340;
  var GAP2 = 8;
  var EDGE3 = 8;
  var LINE_MAX = 44;
  function boxOf2(element) {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
  }
  var POPUP_MAX_WIDTH = 480;
  var POPUP_EDGE = 32;
  var POPUP_REACH = 160;
  var STACK_MAX_HEIGHT = 120;
  function openPopovers(doc) {
    try {
      return [...doc.querySelectorAll(":popover-open")];
    } catch {
      return [];
    }
  }
  function drawnPart(popover) {
    const own = boxOf2(popover);
    if (own.width > 0 && own.height > 0) return popover;
    const view = popover.ownerDocument.defaultView;
    for (const inner of popover.querySelectorAll("*")) {
      const box = boxOf2(inner);
      if (box.width > 0 && box.height > 0 && view?.getComputedStyle(inner).position === "fixed") return inner;
    }
    return null;
  }
  function hostPopup(doc, row, sidebar, skip) {
    const edges = [row.right, ...sidebar && sidebar.width > 0 ? [sidebar.right] : []];
    const view = doc.defaultView;
    const popovers = openPopovers(doc);
    for (const candidate of [...popovers, ...doc.body?.children ?? []]) {
      if (skip(candidate)) continue;
      const element = popovers.includes(candidate) ? drawnPart(candidate) : candidate;
      if (!element) continue;
      const box = boxOf2(element);
      if (box.width <= 0 || box.height <= 0 || box.width > POPUP_MAX_WIDTH) continue;
      if (!edges.some((edge) => Math.abs(box.left - edge) <= POPUP_EDGE)) continue;
      if (box.bottom < row.top - POPUP_REACH || box.top > row.bottom + POPUP_REACH) continue;
      if (!popovers.includes(candidate) && view?.getComputedStyle(element).position !== "fixed") continue;
      return element;
    }
    return null;
  }
  function cardSpot(row, sidebar, size, viewport, beside = null) {
    const side = sidebar && sidebar.width > 0 && sidebar.height > 0 ? sidebar : row;
    if (beside && beside.height <= STACK_MAX_HEIGHT) {
      const lined = Math.round(Math.max(EDGE3, Math.min(beside.left, viewport.width - EDGE3 - size.width)));
      const below = beside.bottom + GAP2;
      if (below + size.height <= viewport.height - EDGE3) return { left: lined, top: Math.round(below) };
      const above = beside.top - GAP2 - size.height;
      if (above >= EDGE3) return { left: lined, top: Math.round(above) };
    }
    let left = Math.max(side.right, beside?.right ?? Number.NEGATIVE_INFINITY) + GAP2;
    if (left + size.width > viewport.width - EDGE3) {
      const before = side.left - GAP2 - size.width;
      left = before >= EDGE3 ? before : Math.max(EDGE3, viewport.width - EDGE3 - size.width);
    }
    const top = Math.max(EDGE3, Math.min(row.top, viewport.height - EDGE3 - size.height));
    return { left: Math.round(left), top: Math.round(top) };
  }
  function keepInside(top, height, viewport) {
    return Math.round(Math.max(EDGE3, Math.min(top, viewport.height - EDGE3 - height)));
  }
  var ICON_MIN = 8;
  var ICON_MAX = 36;
  var GUTTER_MAX = 40;
  var GUTTER_MIN = 10;
  var GUTTER_PAD = 4;
  function leadingIcon(row, box = boxOf2(row)) {
    const lineBottom = box.top + Math.min(box.height, LINE_MAX);
    const view = row.ownerDocument.defaultView;
    for (const element of row.querySelectorAll("svg, img, [role='img']")) {
      if (element.parentElement?.closest("svg")) continue;
      const rect = boxOf2(element);
      if (rect.width < ICON_MIN || rect.height < ICON_MIN || rect.width > ICON_MAX || rect.height > ICON_MAX) continue;
      if (rect.left > box.left + box.width * 0.3 || rect.bottom <= box.top || rect.top >= lineBottom) continue;
      if (view?.getComputedStyle(element).visibility === "hidden") continue;
      return rect;
    }
    return null;
  }
  function inSight(row, sidebar) {
    let shown = boxOf2(row);
    if (shown.width <= 0 || shown.height <= 0) return null;
    const view = row.ownerDocument.defaultView;
    const own = view?.getComputedStyle(row);
    if (own?.visibility === "hidden" || own?.display === "none") return null;
    if (typeof row.checkVisibility === "function" && !row.checkVisibility()) return null;
    const last = sidebar?.contains(row) ? sidebar : null;
    for (let node = row.parentElement; node && shown; node = node.parentElement) {
      const style = view?.getComputedStyle(node);
      if (style?.display === "none") return null;
      if (node === last || clips(style)) shown = intersection(shown, boxOf2(node));
      if (node === last) break;
    }
    if (shown && sidebar && !last) {
      const area = boxOf2(sidebar);
      if (area.width > 0 && area.height > 0) shown = intersection(shown, area);
    }
    return shown;
  }
  function newsBadgeSpot(row, sidebar) {
    const box = boxOf2(row);
    if (box.width <= 0 || box.height <= 0) return null;
    const middle = box.top + Math.min(box.height, LINE_MAX) / 2;
    const area = sidebar ? boxOf2(sidebar) : null;
    if (area && area.height > 0 && (middle < area.top || middle > area.bottom)) return null;
    const shown = inSight(row, sidebar);
    if (!shown || middle < shown.top || middle > shown.bottom) return null;
    const icon = leadingIcon(row, box);
    const iconLeft = icon?.left ?? box.left + 12;
    const from = Math.max(area && area.width > 0 ? area.left : Number.NEGATIVE_INFINITY, iconLeft - GUTTER_MAX);
    const to = iconLeft - GUTTER_PAD;
    if (to - from >= GUTTER_MIN) return { x: Math.round((from + to) / 2), y: Math.round(middle) };
    if (icon) return { x: Math.round(icon.right - 3), y: Math.round(icon.top + 2) };
    return { x: Math.round(box.left + 12), y: Math.round(middle) };
  }
  var ROW_CONTROLS = "button, a[href], [role='button'], [role='link'], [role='menuitem'], [role='checkbox'], [role='switch']";
  var FIELDS = "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='combobox'], [role='searchbox']";
  function onRowControl(target, row) {
    const width = boxOf2(row).width;
    for (let node = target instanceof Element ? target : null; node && node !== row; node = node.parentElement) {
      if (node.matches(FIELDS)) return true;
      if (node.matches(ROW_CONTROLS) && boxOf2(node).width < width / 2) return true;
    }
    return false;
  }
  var BUTTONS = "button, a[href], [role='button'], [role='link']";
  var CONTROLS = `${BUTTONS}, ${FIELDS}, summary, label, [role='menuitem'], [role='tab'], [role='treeitem'], [role='option'], [role='checkbox'], [role='radio'], [role='switch']`;
  var PICTURES = "svg, img, canvas, video, [role='img']";
  var WIDE_SHARE = 0.6;
  var SUMMARY_PAD = 6;
  var SUMMARY_GAP = 3;
  var SUMMARY_BAND = 160;
  var SUMMARY_SIZE = { width: 44, height: 20 };
  var SUMMARY_STEP = 2;
  var overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  function intersection(a, b) {
    const left = Math.max(a.left, b.left);
    const top = Math.max(a.top, b.top);
    const right = Math.min(a.right, b.right);
    const bottom = Math.min(a.bottom, b.bottom);
    return right > left && bottom > top ? { left, top, right, bottom, width: right - left, height: bottom - top } : null;
  }
  function clips(style) {
    return Boolean(style) && [style.overflow, style.overflowX, style.overflowY].some((value) => Boolean(value) && value !== "visible");
  }
  function textBoxes(element, fallback) {
    const boxes = [];
    for (const node of element.childNodes) {
      if (node.nodeType !== 3 || !node.textContent?.trim()) continue;
      let box = null;
      try {
        const range = element.ownerDocument.createRange();
        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) box = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
      } catch {
      }
      boxes.push(box ?? fallback);
    }
    return boxes;
  }
  function hostContent(doc, area, skip, isRow = () => false) {
    const view = doc.defaultView;
    const content = { hard: [], buttons: [], rows: [], scrolling: [] };
    const wide = area.width * WIDE_SHARE;
    const visit = (parent, clip, parentCursor, depth) => {
      if (depth > 80) return;
      for (const element of parent.children) {
        if (skip(element)) continue;
        const rect = boxOf2(element);
        if (rect.width <= 0 || rect.height <= 0) {
          const style2 = view?.getComputedStyle(element);
          if (style2?.display !== "none") visit(element, clips(style2) ? intersection(clip, rect) ?? clip : clip, style2?.cursor || parentCursor, depth + 1);
          continue;
        }
        const shown = intersection(rect, clip);
        if (!shown || !overlap(shown, area)) continue;
        const style = view?.getComputedStyle(element);
        const cursor = style?.cursor ?? "";
        const clipping = clips(style);
        const inner = clipping ? intersection(clip, rect) ?? clip : clip;
        if (style?.visibility === "hidden") {
          visit(element, inner, cursor, depth + 1);
          continue;
        }
        if (clipping && /auto|scroll|overlay/u.test(style?.overflowY ?? "") && element.scrollHeight - element.clientHeight > 1) content.scrolling.push(shown);
        if (element.matches(PICTURES)) {
          content.hard.push(shown);
          continue;
        }
        const clickable = element.matches(CONTROLS) || isRow(element) || cursor === "pointer" && parentCursor !== "pointer";
        if (clickable && (shown.width < wide || element.matches(FIELDS))) {
          content.hard.push(shown);
          continue;
        }
        if (clickable) (element.matches(BUTTONS) ? content.buttons : content.rows).push(shown);
        for (const text of textBoxes(element, rect)) {
          const seen = intersection(text, clip);
          if (seen) content.hard.push(seen);
        }
        visit(element, inner, cursor, depth + 1);
      }
    };
    const root = doc.body ?? doc.documentElement;
    const width = view?.innerWidth || area.right;
    const height = view?.innerHeight || area.bottom;
    visit(root, { left: 0, top: 0, right: width, bottom: height, width, height }, view?.getComputedStyle(root).cursor ?? "", 0);
    return content;
  }
  function rightmostGap(boxes, top, bottom, from, to, width) {
    const taken = boxes.filter((box) => box.top < bottom && box.bottom > top).map((box) => [box.left - SUMMARY_GAP, box.right + SUMMARY_GAP]).sort((a, b) => b[1] - a[1]);
    let end = to;
    for (const [left, right] of taken) {
      if (right < end && end - Math.max(right, from) >= width) return end - width;
      end = Math.min(end, left);
      if (end - from < width) return null;
    }
    return end - from >= width ? end - width : null;
  }
  function summarySpot(sidebar, size, viewport, content, avoid = []) {
    const left = Math.max(sidebar.left, 0) + SUMMARY_PAD;
    const right = Math.min(sidebar.right, viewport.width) - SUMMARY_PAD;
    const top = Math.max(sidebar.top, 0);
    const bottom = Math.min(top + SUMMARY_BAND, sidebar.bottom, viewport.height - EDGE3);
    const inBand = (y) => y >= top && y + size.height <= bottom;
    const aboveIt = (y) => y >= EDGE3 && y + size.height <= top;
    const level = [...new Set([...content.hard, ...content.buttons, ...content.rows, ...avoid].map((box2) => Math.round(box2.top + box2.height / 2 - size.height / 2)))];
    const lines = [...level.filter(inBand).sort((a, b) => a - b)];
    for (let y = top + SUMMARY_PAD; inBand(y); y += SUMMARY_STEP) lines.push(y);
    lines.push(...level.filter(aboveIt).sort((a, b) => b - a));
    for (let y = top - SUMMARY_PAD - size.height; y >= EDGE3; y -= SUMMARY_STEP) lines.push(y);
    const find = (boxes) => {
      for (const y of lines) {
        const x = rightmostGap(boxes, y - SUMMARY_GAP, y + size.height + SUMMARY_GAP, left, right, size.width);
        if (x !== null) return { left: Math.round(x), top: Math.round(y) };
      }
      return null;
    };
    const hard = [...content.hard, ...avoid];
    const spot = find([...hard, ...content.buttons, ...content.rows, ...content.scrolling]) ?? find([...hard, ...content.buttons, ...content.rows]) ?? find([...hard, ...content.buttons]) ?? find(hard) ?? { left: Math.round(Math.max(left, right - size.width)), top: Math.round(top + SUMMARY_PAD) };
    const box = { ...spot, right: spot.left + size.width, bottom: spot.top + size.height, width: size.width, height: size.height };
    return { ...spot, over: content.scrolling.some((list) => overlap(list, box)) };
  }

  // src/ui/hover/index.ts
  var SHOW_DELAY_MS = 400;
  var HIDE_DELAY_MS = 150;
  var PREFETCH_DELAY_MS = 100;
  var REBIND_MS = 1500;
  var HOST_ATTRIBUTE2 = "data-codexhost-mainline-hover";
  var CACHE_LIMIT = 100;
  var PRESS_MS = 5e3;
  var ACTIVATED_MS = 1500;
  var SEEN_WAIT_MS = 1e3;
  var LIST_ID = "sb-news-list";
  var LIST_WIDTH = 300;
  var LIST_GAP = 6;
  var EDGE4 = 8;
  var MIN_CARD_HEIGHT = 160;
  var WINDOW_BUTTONS = { left: 0, top: 0, right: 84, bottom: 44, width: 84, height: 44 };
  var OVERLAYS = "[data-codexhost-mainline], [data-codexhost-mainline-hover], [data-codexhost-mainline-favorites]";
  var SUPPRESS_ATTRIBUTE = "data-codexhost-mainline-card";
  var PREVIEW_CSS = `:root[${SUPPRESS_ATTRIBUTE}] body > [style*="--dsh-hover-preview-fade"],
:root[${SUPPRESS_ATTRIBUTE}] [popover][id$="-hover-card"] {
  display: none !important;
}`;
  var quoted = (value) => value.replace(/["\\]/gu, "\\$&");
  function startHover(adapter, controller) {
    if (!adapter.doc.defaultView || !adapter.sidebar || !adapter.rowAt) return () => void 0;
    const hover = new SidebarHover(adapter, controller);
    return () => hover.stop();
  }
  function isConversationView(value) {
    if (typeof value !== "object" || value === null) return false;
    const view = value;
    return typeof view.threadId === "string" && typeof view.title === "string" && Array.isArray(view.tags) && Array.isArray(view.milestones) && Array.isArray(view.children) && Array.isArray(view.refs) && typeof view.progress === "object" && view.progress !== null;
  }
  var SidebarHover = class {
    #adapter;
    #doc;
    #win;
    #h;
    #host;
    #root;
    #card;
    /** What the card shows and what the user does on it. */
    #session;
    #cleanup = [];
    #sidebar = null;
    #unbindSidebar;
    /** The row under the pointer. */
    #row = null;
    /** The row whose card is showing; null while the card is hidden. */
    #shown = null;
    #overCard = false;
    #showTimer;
    #hideTimer;
    #prefetchTimer;
    #framePending = false;
    #version;
    /** Bumped with every new snapshot version; answers to older requests are dropped. */
    #generation = 0;
    #cache = /* @__PURE__ */ new Map();
    /** Views of the previous version, shown until fresh ones arrive. */
    #stale = /* @__PURE__ */ new Map();
    #errors = /* @__PURE__ */ new Map();
    #pending = /* @__PURE__ */ new Map();
    /**
     * What the card was placed for: its conversation, the row's top, the host preview beside it and
     * the window's height. While these stay the same, the card stays where it is.
     */
    #placed = null;
    /** The host's own preview of the row that the card sits beside, if any (only where hiding it did not work). */
    #beside = null;
    #overBeside = false;
    /** A conversation id over its row, null over the card or outside the sidebar, undefined over an unhandled sidebar row. */
    #pointerThread = null;
    /** Whether the host's previews are hidden now (SUPPRESS_ATTRIBUTE on the document root). */
    #suppressing = false;
    /** Takes PREVIEW_CSS off the page again. */
    #removeStyles;
    #controller;
    /** Conversations with unseen GitHub news about PRs and issues they started, and how many. */
    #news = /* @__PURE__ */ new Map();
    /** That news, from the latest snapshot. */
    #alerts = [];
    /** Conversations being summarized right now, whoever asked, from the latest snapshot. */
    #summarizingNow = /* @__PURE__ */ new Set();
    /** The square on each such conversation's row in the sidebar. */
    #markers = /* @__PURE__ */ new Map();
    /** The row pressed last, until its click. */
    #press = null;
    /** The conversation whose news was last marked seen from its row, and when. */
    #activated = null;
    /** "■ N" at the top of the sidebar: news whose conversation has no row in sight here. */
    #summary;
    /** The list the summary opens. */
    #list;
    /** The news the summary counts, newest first. */
    #unplaced = [];
    /** What the summary's place was worked out for (sidebar, window and text), and whether it sits over a list that scrolls. */
    #summaryFor = "";
    #summaryOverList = false;
    /** What the list shows now, to skip rebuilding it when nothing changed. */
    #listShows = "";
    #stopped = false;
    constructor(adapter, controller) {
      this.#adapter = adapter;
      this.#controller = controller;
      const doc = this.#doc = adapter.doc;
      this.#win = doc.defaultView;
      const h = this.#h = builder(doc);
      this.#host = doc.createElement("div");
      this.#host.setAttribute(HOST_ATTRIBUTE2, adapter.surface);
      const style = this.#host.style;
      style.position = "fixed";
      style.left = "0";
      style.top = "0";
      style.width = "0";
      style.height = "0";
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
          mutate: async (params) => {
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
          }
        },
        this.#card
      );
      this.#summary = h("button", {
        class: "summary",
        attrs: { type: "button", hidden: "", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": LIST_ID },
        on: { click: () => this.#toggleList() }
      });
      this.#list = h("div", { class: "news-list", attrs: { id: LIST_ID, role: "dialog", hidden: "" } });
      this.#root = h("div", { class: "root" }, this.#card, this.#summary, this.#list, this.#session.picker, this.#session.live);
      applyLook(this.#root, void 0);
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
      this.#listen(this.#card, "focusout", () => {
        setTimeout(() => {
          if (this.#stopped || this.#session.typing()) return;
          this.#session.flush();
          if (this.#shown && !this.#row && !this.#overCard && !this.#overBeside) this.#scheduleHide();
        }, 0);
      });
      this.#listen(doc, "keydown", (event) => {
        if (event.key !== "Escape") return;
        if (this.#shown || this.#showTimer) this.#hide();
        if (!this.#list.hidden) this.#closeList(this.#focusIn(this.#list) || this.#focusIn(this.#summary));
      }, true);
      this.#listen(doc, "pointerdown", (event) => {
        if (this.#list.hidden) return;
        const path = event.composedPath();
        if (!path.includes(this.#list) && !path.includes(this.#summary)) this.#closeList(false);
      }, true);
      this.#listen(doc, "visibilitychange", () => {
        if (doc.visibilityState === "hidden" && !this.#session.holding()) this.#reset();
      });
      this.#listen(this.#win, "blur", () => {
        if (!this.#session.holding()) this.#reset();
      });
      this.#listen(doc, "scroll", (event) => this.#onScroll(event), { capture: true, passive: true });
      this.#listen(this.#win, "resize", () => this.#onScroll(null));
      this.#removeStyles = documentStyles(doc, PREVIEW_CSS);
      const popups = new this.#win.MutationObserver(() => this.#makeRoom());
      popups.observe(doc.body ?? doc.documentElement, { childList: true });
      this.#cleanup.push(() => popups.disconnect());
      this.#listen(doc, "toggle", () => this.#makeRoom(), true);
      this.#cleanup.push(
        controller.subscribe((version, data) => {
          applyLook(this.#root, data.settings);
          this.#summarizingNow = new Set(data.summarizing ?? []);
          this.#onVersion(version);
          this.#onNews(data);
        })
      );
      this.#bindSidebar();
      const rebind = setInterval(() => {
        this.#bindSidebar();
        this.#placeMarkers(true);
      }, REBIND_MS);
      this.#cleanup.push(() => clearInterval(rebind));
    }
    stop() {
      if (this.#stopped) return;
      this.#stopped = true;
      this.#session.stop();
      clearTimeout(this.#showTimer);
      this.#cancelHide();
      clearTimeout(this.#prefetchTimer);
      this.#unbindSidebar?.();
      this.#unbindSidebar = void 0;
      this.#bridge(null);
      this.#shown = null;
      this.#row = null;
      this.#pointerThread = null;
      this.#suppress();
      this.#removeStyles?.();
      this.#removeStyles = void 0;
      for (const stop of this.#cleanup.splice(0)) {
        try {
          stop();
        } catch {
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
    #listen(target, type, listener, options) {
      target.addEventListener(type, listener, options);
      this.#cleanup.push(() => target.removeEventListener(type, listener, options));
    }
    /** Listens on the sidebar the adapter reports, moving over when the host draws a new one. */
    #bindSidebar() {
      if (this.#stopped) return;
      let next;
      try {
        next = this.#adapter.sidebar?.() ?? null;
      } catch {
        next = null;
      }
      if (next === this.#sidebar) return;
      this.#unbindSidebar?.();
      this.#unbindSidebar = void 0;
      this.#sidebar = next;
      if (this.#row && !next?.contains(this.#row.element)) this.#leaveRow();
      if (!next) return;
      const over = (event) => this.#onOver(event);
      const out = (event) => this.#onOut(event);
      const leave = () => this.#leaveRow();
      const down = (event) => {
        this.#notePress(event);
        this.#hide();
      };
      const click = (event) => this.#onRowClick(event);
      const key = (event) => this.#onRowKey(event);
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
    #rowAt(target) {
      try {
        return this.#adapter.rowAt?.(target) ?? null;
      } catch {
        return null;
      }
    }
    /** Whether this conversation's square is on screen in the sidebar now. */
    #bellInSight(threadId) {
      const marker = this.#markers.get(threadId);
      return Boolean(marker?.isConnected && !marker.hidden);
    }
    /**
     * Whether the user can see that this conversation has news: its square in the sidebar, or the
     * news band of its hover card. The square hides while its row is hovered, so the row under the
     * pointer counts when the square was in sight as the pointer came onto it.
     */
    #newsShowing(threadId) {
      if (this.#bellInSight(threadId)) return true;
      if (this.#row?.threadId === threadId && this.#row.bell) return true;
      return this.#shown?.threadId === threadId && !this.#card.hidden && this.#card.querySelector('[data-section="news"]') !== null;
    }
    #notePress(event) {
      const hit = this.#rowAt(event.target);
      this.#press = hit && !onRowControl(event.target, hit.element) ? { threadId: hit.threadId, box: boxOf2(hit.element), at: Date.now(), showing: this.#newsShowing(hit.threadId) } : null;
    }
    /**
     * A click that opens a conversation from its row while its square or its card's news showed (as
     * it was when the row was pressed) marks the news of the PRs and issues it started as seen. Clicks
     * on the row's own small buttons (pin, archive, a menu) do not open it, and do not count. Nor does
     * a click on a row of no size, which nobody can point at: another extension passing on a click on
     * its copy of the row (the Sidebar Thread Tree in codexhost Web, judged on the copy already), or a
     * script opening the conversation. Such a row's buttons cannot be told from the row itself.
     */
    #onRowClick(event) {
      const press = this.#press;
      this.#press = null;
      const recent = press && Date.now() - press.at < PRESS_MS ? press : null;
      const found = this.#rowAt(event.target);
      if (found) {
        const own = boxOf2(found.element);
        if (own.width <= 0 || own.height <= 0) return;
      }
      let hit = found;
      if (!hit && recent && event.clientX >= recent.box.left && event.clientX <= recent.box.right && event.clientY >= recent.box.top && event.clientY <= recent.box.bottom)
        hit = { element: null, threadId: recent.threadId };
      if (!hit || hit.element && onRowControl(event.target, hit.element)) return;
      const showing = recent?.threadId === hit.threadId ? recent.showing : this.#newsShowing(hit.threadId);
      if (showing) this.#seenFromRow(hit.threadId);
    }
    /** Enter on a row opens it too (a row that is a button or link also gets a click, which counts once with it). */
    #onRowKey(event) {
      if (event.key !== "Enter" || event.isComposing || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const hit = this.#rowAt(event.target);
      if (!hit || onRowControl(event.target, hit.element)) return;
      if (this.#newsShowing(hit.threadId)) this.#seenFromRow(hit.threadId);
    }
    /** Marks seen the news of every PR and issue this conversation started, as opening it from its row while the news showed. */
    #seenFromRow(threadId) {
      const last = this.#activated;
      if (last?.threadId === threadId && Date.now() - last.at < ACTIVATED_MS) return;
      this.#activated = { threadId, at: Date.now() };
      void Promise.resolve().then(() => this.#adapter.invoke("refs.seenForThread", { threadId, ...this.#onHost(threadId) })).then(() => this.#controller.refresh()).catch(() => void 0);
    }
    /**
     * The `hostId` a call names this conversation's remote host by, when it is on another computer:
     * its row's, else what the surface knows; nothing for a local conversation.
     */
    #onHost(threadId) {
      const row = this.#shown?.threadId === threadId ? this.#shown : this.#row?.threadId === threadId ? this.#row : null;
      return row?.hostId ? { hostId: row.hostId } : hostParams(this.#adapter, threadId);
    }
    #onOver(event) {
      if (event.pointerType === "touch") return;
      const hit = this.#rowAt(event.target);
      if (hit) this.#enterRow(hit);
      else this.#leaveRow(true);
    }
    #onOut(event) {
      if (event.pointerType === "touch") return;
      const to = event.relatedTarget;
      if (to instanceof Node && this.#sidebar?.contains(to)) return;
      this.#leaveRow();
    }
    #enterRow(found) {
      this.#cancelHide();
      this.#pointerThread = found.threadId;
      if (this.#shown && this.#session.holding() && found.threadId !== this.#shown.threadId) {
        this.#suppress();
        return;
      }
      const row = this.#row;
      if (row && row.element === found.element && row.threadId === found.threadId) {
        this.#suppress();
        return;
      }
      const bell = this.#bellInSight(found.threadId) || row?.threadId === found.threadId && row.bell;
      const hit = { element: found.element, threadId: found.threadId, box: boxOf2(found.element), bell, ...found.hostId ? { hostId: found.hostId } : {} };
      this.#row = hit;
      clearTimeout(this.#prefetchTimer);
      this.#placeMarkers();
      if (!this.#cache.has(hit.threadId)) this.#prefetchTimer = setTimeout(() => this.#load(hit.threadId), PREFETCH_DELAY_MS);
      if (this.#shown) {
        this.#show(hit);
        return;
      }
      clearTimeout(this.#showTimer);
      this.#showTimer = setTimeout(() => {
        this.#showTimer = void 0;
        if (this.#row === hit) this.#show(hit);
      }, SHOW_DELAY_MS);
      this.#suppress();
    }
    #leaveRow(overOtherSidebarItem = false) {
      clearTimeout(this.#showTimer);
      this.#showTimer = void 0;
      clearTimeout(this.#prefetchTimer);
      this.#row = null;
      this.#pointerThread = overOtherSidebarItem ? void 0 : null;
      this.#placeMarkers();
      if (this.#shown && !this.#overCard) this.#scheduleHide();
      this.#suppress();
    }
    /** Hides the card soon, unless the pointer comes back to a row or onto the card (or the host's preview beside it) first. */
    #scheduleHide() {
      if (this.#hideTimer !== void 0) return;
      this.#hideTimer = setTimeout(() => {
        this.#hideTimer = void 0;
        if (!this.#row && !this.#overCard && !this.#overBeside && !this.#session.holding()) this.#hide();
      }, HIDE_DELAY_MS);
    }
    /**
     * Follows the host's own preview that the card sits beside: the pointer crosses it on the way
     * from the row to the card, so being on it keeps the card.
     */
    #bridge(element) {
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
        }
      };
    }
    #cancelHide() {
      clearTimeout(this.#hideTimer);
      this.#hideTimer = void 0;
    }
    /** Keeps the card and the squares on their rows while the sidebar scrolls; other scrolling is ignored. */
    #onScroll(event) {
      const element = this.#shown?.element ?? this.#row?.element ?? (this.#news.size ? this.#sidebar : null);
      if (!element || this.#framePending) return;
      const target = event?.target;
      if (target instanceof Node && target !== this.#doc && !target.contains(element) && !(this.#news.size && this.#sidebar?.contains(target))) return;
      this.#framePending = true;
      const run = () => {
        this.#framePending = false;
        if (this.#stopped) return;
        this.#reposition();
        this.#placeMarkers(this.#summaryOverList);
      };
      if (typeof this.#win.requestAnimationFrame === "function") this.#win.requestAnimationFrame(run);
      else setTimeout(run, 16);
    }
    #reposition() {
      const shown = this.#shown;
      if (shown?.element.isConnected && this.#sidebar) {
        const row = boxOf2(shown.element);
        const area = boxOf2(this.#sidebar);
        if (area.height > 0 && (row.bottom <= area.top || row.top >= area.bottom)) this.#hide();
        else this.#placeCard();
      }
    }
    /** Hides everything at once, as when the page goes to the background. */
    #reset() {
      this.#hide();
      clearTimeout(this.#prefetchTimer);
      this.#row = null;
      this.#pointerThread = null;
      if (!this.#list.hidden) this.#closeList(false);
      this.#suppress();
    }
    // -------------------------------------------------------------------------------------------
    // Data
    #onVersion(version) {
      if (this.#stopped || version === this.#version) return;
      this.#version = version;
      this.#generation += 1;
      this.#stale = this.#cache;
      this.#cache = /* @__PURE__ */ new Map();
      this.#errors.clear();
      this.#pending.clear();
      if (this.#shown) this.#load(this.#shown.threadId);
      if (this.#row) this.#load(this.#row.threadId);
    }
    #viewOf(threadId) {
      return this.#cache.get(threadId) ?? this.#stale.get(threadId);
    }
    #load(threadId) {
      if (this.#stopped || this.#cache.has(threadId) || this.#pending.has(threadId)) return;
      const generation = this.#generation;
      const token = {};
      this.#pending.set(threadId, token);
      let request;
      try {
        request = Promise.resolve(this.#adapter.invoke("conversation", { threadId, ...this.#onHost(threadId) }));
      } catch (error) {
        request = Promise.reject(error);
      }
      request.then(
        (result) => this.#settle(threadId, generation, token, isConversationView(result) ? result : new Said(this.#strings().badResponse)),
        (error) => this.#settle(threadId, generation, token, error instanceof Error ? error : new Error(String(error)))
      ).catch((error) => console.warn("[mainline] hover card", error));
    }
    #settle(threadId, generation, token, outcome) {
      if (this.#pending.get(threadId) === token) this.#pending.delete(threadId);
      if (this.#stopped) return;
      if (generation !== this.#generation) {
        if (outcome instanceof Error || this.#cache.has(threadId)) return;
        this.#stale.set(threadId, outcome);
      } else if (outcome instanceof Error) this.#errors.set(threadId, describeError(outcome, this.#strings()));
      else {
        this.#session.linked(threadId, outcome);
        this.#cache.delete(threadId);
        this.#cache.set(threadId, outcome);
        if (this.#cache.size > CACHE_LIMIT) {
          const oldest = this.#cache.keys().next().value;
          if (oldest !== void 0) this.#cache.delete(oldest);
        }
        this.#stale.delete(threadId);
        this.#errors.delete(threadId);
      }
      if (this.#shown?.threadId === threadId) this.#renderCard();
    }
    // -------------------------------------------------------------------------------------------
    // Drawing
    #strings() {
      return hoverStrings(hoverLocale(this.#doc));
    }
    /** Puts the overlay under body (again, if the host replaced body's children) in the sidebar's light or dark. */
    #mount() {
      if (!this.#host.isConnected) (this.#doc.body ?? this.#doc.documentElement).append(this.#host);
      let scheme;
      try {
        scheme = detectScheme(this.#doc, this.#sidebar);
      } catch {
        scheme = "light";
      }
      if (this.#root.getAttribute("data-scheme") !== scheme) this.#root.setAttribute("data-scheme", scheme);
    }
    #show(hit) {
      clearTimeout(this.#showTimer);
      this.#showTimer = void 0;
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
    #hide() {
      clearTimeout(this.#showTimer);
      this.#showTimer = void 0;
      this.#cancelHide();
      this.#overCard = false;
      this.#bridge(null);
      const shown = this.#shown;
      this.#session.close();
      this.#placed = null;
      if (!shown) {
        this.#suppress();
        return;
      }
      this.#shown = null;
      this.#card.hidden = true;
      this.#suppress();
    }
    /** Draws the card for the conversation it shows; `force` also while the user types in it. */
    #renderCard(fromTop = false, force = false) {
      const shown = this.#shown;
      if (!shown) return;
      const threadId = shown.threadId;
      const view = this.#viewOf(threadId);
      const error = this.#errors.get(threadId);
      const content = view ? { kind: "view", view } : error !== void 0 ? { kind: "error", message: error.message, ...error.cause ? { cause: error.cause } : {} } : { kind: "loading" };
      this.#session.render(threadId, content, { fromTop, force, summarizing: this.#summarizingNow.has(threadId) });
      this.#placeCard();
    }
    /**
     * A host preview opened or closed: hidden while the card shows (or is about to) for its row, else
     * the card makes room for it; but the card never moves from under the pointer: a preview closing
     * while the user reads the card leaves the card where it is.
     */
    #makeRoom() {
      if (this.#shown && !this.#overCard) this.#placeCard();
    }
    /**
     * Whether the host's own previews are hidden now: while the card shows, unless the pointer is on
     * another conversation's row (the card stays with its own while the user types), and while it is
     * about to show for the row under the pointer. Sets or clears SUPPRESS_ATTRIBUTE on the document
     * root, and restores the host rule once it is off. Never on when the card is not
     * going to show.
     */
    #suppress() {
      const shown = this.#shown;
      const on = !this.#stopped && (shown ? this.#pointerThread === shown.threadId || this.#pointerThread === null && (this.#overCard || !this.#session.holding()) : this.#showTimer !== void 0 && this.#row !== null && this.#pointerThread === this.#row.threadId);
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
    #placeCard() {
      const shown = this.#shown;
      if (!shown) return;
      if (shown.element.isConnected) shown.box = boxOf2(shown.element);
      const viewport = { width: this.#win.innerWidth, height: this.#win.innerHeight };
      if ((this.#overCard || this.#session.holding()) && this.#card.style.left) {
        this.#fit(viewport);
        return;
      }
      const sidebar = this.#sidebar?.isConnected ? boxOf2(this.#sidebar) : null;
      const popup = hostPopup(this.#doc, shown.box, sidebar, (element) => element === this.#host || element.hasAttribute("data-codexhost-mainline"));
      this.#bridge(popup);
      const beside = popup ? boxOf2(popup) : null;
      const placing = [shown.threadId, Math.round(shown.box.top), Math.round(shown.box.left), beside ? [beside.left, beside.top, beside.width, beside.height].map(Math.round).join(",") : "", viewport.width, viewport.height].join("|");
      if (placing === this.#placed && this.#card.style.left) {
        this.#fit(viewport);
        return;
      }
      this.#card.style.maxHeight = "";
      const size = { width: this.#card.offsetWidth || CARD_WIDTH, height: this.#card.offsetHeight || 0 };
      const spot = cardSpot(shown.box, sidebar, size, viewport, beside);
      this.#card.toggleAttribute("data-beside", popup !== null);
      if (popup) this.#card.setAttribute("data-beside", popup.closest("[popover]") ? "popover" : "fixed");
      this.#card.style.left = `${spot.left}px`;
      this.#card.style.top = `${spot.top}px`;
      this.#placed = placing;
      this.#fit(viewport);
    }
    /** Keeps the card inside the window where it is: as tall as the room below it, scrolling inside when it needs more. */
    #fit(viewport) {
      const top = parseFloat(this.#card.style.top) || 0;
      const room = Math.max(MIN_CARD_HEIGHT, Math.floor(viewport.height - EDGE4 - top));
      const value = `${room}px`;
      if (this.#card.style.maxHeight !== value) this.#card.style.maxHeight = value;
      if (top + Math.min(room, this.#card.offsetHeight || 0) > viewport.height - EDGE4) this.#card.style.top = `${keepInside(top, Math.min(room, this.#card.offsetHeight || 0), viewport)}px`;
    }
    /** Which conversations have unseen GitHub news, from the latest snapshot. */
    #onNews(data) {
      if (this.#stopped || !data) return;
      const news = /* @__PURE__ */ new Map();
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
    #placeMarkers(relayout = false) {
      if (this.#stopped) return;
      for (const [threadId, marker] of this.#markers)
        if (!this.#news.has(threadId)) {
          marker.remove();
          this.#markers.delete(threadId);
        }
      const t = this.#strings();
      const unplaced = /* @__PURE__ */ new Set();
      for (const [threadId, count] of this.#news) {
        let spot = null;
        for (const row of this.#adapter.rowsFor?.(threadId) ?? []) {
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
    #placeSummary(relayout) {
      const count = this.#unplaced.length;
      const sidebar = this.#sidebar?.isConnected ? boxOf2(this.#sidebar) : null;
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
        const bottom = Math.min(sidebar.top + SUMMARY_BAND, sidebar.bottom, viewport.height);
        const area = { left: sidebar.left, right: sidebar.right, top: 0, bottom, width: sidebar.width, height: Math.max(0, bottom) };
        const content = hostContent(
          this.#doc,
          area,
          (element) => element === this.#host || element.matches(OVERLAYS),
          (element) => this.#rowAt(element)?.element === element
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
    #focusIn(element) {
      const active = this.#host.shadowRoot?.activeElement;
      return Boolean(active && (active === element || element.contains(active)));
    }
    #toggleList() {
      if (this.#list.hidden) this.#openList();
      else this.#closeList(true);
    }
    #openList() {
      if (!this.#unplaced.length || this.#summary.hidden) return;
      this.#listShows = "";
      this.#renderList();
      this.#list.hidden = false;
      this.#summary.setAttribute("aria-expanded", "true");
      this.#placeList();
      this.#list.querySelector("button")?.focus();
    }
    /** Closes the list; `focusSummary`: the focus goes back to the summary (it was in the list). */
    #closeList(focusSummary) {
      this.#list.hidden = true;
      this.#list.replaceChildren();
      this.#listShows = "";
      this.#summary.setAttribute("aria-expanded", "false");
      if (focusSummary && !this.#summary.hidden) this.#summary.focus();
    }
    /** Under the summary, or over it where there is no room below; inside the window either way. */
    #placeList() {
      const summary = boxOf2(this.#summary);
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
    #renderList() {
      const t = this.#strings();
      const now = Date.now();
      const shows = JSON.stringify([t.locale, Math.floor(now / 6e4), this.#unplaced.map((ref) => [ref.key, ref.title, ref.activity, ref.origin])]);
      if (shows === this.#listShows) return;
      this.#listShows = shows;
      const active = this.#host.shadowRoot?.activeElement;
      const focused = active && this.#list.contains(active) ? active.getAttribute("data-key") : null;
      const index = focused ? this.#unplacedIndex(focused) : -1;
      const h = this.#h;
      this.#list.setAttribute("aria-label", t.news);
      this.#list.replaceChildren(
        h("div", { class: "section-title" }, h("span", { class: "pix", attrs: { "aria-hidden": "true" } }), h("span", { text: t.news })),
        h("ul", { class: "news-items" }, ...this.#unplaced.map((ref) => this.#listItem(ref, t, now)))
      );
      if (!focused) return;
      const kind = focused.split(":")[0];
      const again = this.#list.querySelector(`[data-key="${quoted(focused)}"]`) ?? [...this.#list.querySelectorAll(`[data-key^="${kind}:"]`)][Math.min(Math.max(index, 0), this.#unplaced.length - 1)] ?? this.#list.querySelector("button");
      if (again) again.focus();
      else this.#summary.focus();
    }
    /** Where a button's piece of news was in the list last drawn. */
    #unplacedIndex(key) {
      const items = [...this.#list.querySelectorAll(".news-item")];
      return items.findIndex((item) => item.querySelector(`[data-key="${quoted(key)}"]`) !== null);
    }
    #listItem(ref, t, now) {
      const h = this.#h;
      const origin = ref.origin;
      const conversation = origin ? origin.title ?? `#${origin.threadId.slice(0, 8)}` : "";
      return h(
        "li",
        { class: "news-item", attrs: { "data-ref": ref.key } },
        h(
          "div",
          { class: "news-item-head" },
          h("span", { class: "ref-number", text: `${ref.repo}#${ref.number}` }),
          ref.title ? h("span", { class: "ref-title", text: ref.title, title: ref.title }) : null
        ),
        ref.activity ? h("div", { class: "news-item-meta", text: `${t.reason(ref.activity.reason)} \xB7 ${t.time(ref.activity.at, now)}`, title: t.date(ref.activity.at) }) : null,
        origin ? h("div", { class: "news-item-meta", text: t.fromConversation(conversation, origin.turn) }) : null,
        h(
          "div",
          { class: "news-item-actions" },
          origin ? h("button", { class: "btn small", text: t.openConversation, attrs: { type: "button", "data-key": `open:${ref.key}` }, on: { click: () => this.#openFromList(ref) } }) : null,
          h("button", { class: "btn small", text: t.seen, attrs: { type: "button", "data-key": `seen:${ref.key}` }, on: { click: () => this.#seenFromList(ref) } })
        )
      );
    }
    /** Opens the conversation a piece of news came from, once its news is marked seen (opening may reload the page). */
    #openFromList(ref) {
      const threadId = ref.origin?.threadId;
      if (!threadId) return;
      const hostId = ref.origin?.hostId ?? this.#onHost(threadId).hostId;
      this.#closeList(false);
      const seen = Promise.resolve().then(() => this.#adapter.invoke("refs.seen", { key: ref.key })).catch(() => void 0);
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
    #seenFromList(ref) {
      void Promise.resolve().then(() => this.#adapter.invoke("refs.seen", { key: ref.key })).then(() => this.#controller.refresh()).catch(() => void 0);
    }
  };

  // src/ui/band.ts
  var CONTROLS2 = "button, a, input, select, textarea, svg, img, canvas, video, [role='button'], [role='tab']";
  function freeBand(container) {
    if (!container) return null;
    const bar = container.getBoundingClientRect();
    if (bar.width <= 0 || bar.height < 28) return null;
    const doc = container.ownerDocument;
    const spans = [];
    const add = (rect) => {
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      if (rect.bottom <= bar.top || rect.top >= bar.bottom) return;
      spans.push([Math.max(bar.left, rect.left), Math.min(bar.right, rect.right)]);
    };
    const view = doc.defaultView;
    const filter = view?.NodeFilter?.SHOW_TEXT ?? 4;
    const walker = doc.createTreeWalker(container, filter);
    const range = doc.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim() || typeof range.getBoundingClientRect !== "function") continue;
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      const clip = node.parentElement?.getBoundingClientRect();
      if (!clip) add(text);
      else {
        const left = Math.max(text.left, clip.left);
        const right = Math.min(text.right, clip.right);
        if (right > left) add({ ...text.toJSON?.(), left, right, width: right - left, top: text.top, bottom: text.bottom, height: text.height });
      }
    }
    for (const element of container.querySelectorAll(CONTROLS2)) add(element.getBoundingClientRect());
    spans.sort((a, b) => a[0] - b[0]);
    let best = null;
    let cursor = bar.left;
    const consider = (left, right) => {
      if (right - left > (best ? best[1] - best[0] : 0)) best = [left, right];
    };
    for (const [left, right] of spans) {
      if (left > cursor) consider(cursor, left);
      cursor = Math.max(cursor, right);
    }
    consider(cursor, bar.right);
    const found = best;
    return found ? { left: found[0], right: found[1], top: bar.top, height: bar.height } : null;
  }

  // src/desktop/adapter.ts
  var COMPOSER_ATTRIBUTE = "data-above-composer-conversation-id";
  var ACTIVE_ROW_ATTRIBUTE = "data-app-action-sidebar-thread-active";
  var HEADER_SELECTOR = "[data-app-shell-header-toolbar]";
  var SIDEBAR_SELECTOR = "[data-app-action-sidebar-scroll]";
  var NATIVE_ROW_SELECTOR = "[data-app-action-sidebar-thread-row]";
  var TREE_ROW_ATTRIBUTE = "data-codexhost-sidebar-tree-node";
  var OPEN_EVENT = "codexhost-mainline:open-thread";
  var CHECK_DELAY_MS = 200;
  var SAFETY_CHECK_MS = 1500;
  var REPORT_EVERY_MS = 2e3;
  var REPORT_AGAIN_MS = 1e4;
  var HEARTBEAT_MS = 5e3;
  var laidOut = (element) => (element?.getClientRects().length ?? 0) > 0;
  function closeSettings(view) {
    const shell = view?.__codexhostSettingsShellV1;
    if (!shell?.open || typeof shell.close !== "function") return false;
    shell.close();
    return true;
  }
  function openComposer(doc) {
    const shown = [];
    const all = [];
    let draftShown = false;
    for (const element of doc.querySelectorAll(`[${COMPOSER_ATTRIBUTE}]`)) {
      const threadId = element.getAttribute(COMPOSER_ATTRIBUTE);
      const visible = laidOut(element) || laidOut(element.parentElement);
      if (isDraftId(threadId) && visible) draftShown = true;
      if (!isThreadId(threadId)) continue;
      all.push({ threadId, element });
      if (visible) shown.push({ threadId, element });
    }
    if (draftShown && !shown.length) return null;
    const candidates = shown.length ? shown : all;
    const ids = new Set(candidates.map(({ threadId }) => threadId));
    return ids.size === 1 ? candidates[0] : void 0;
  }
  function currentDesktopThread(doc, rows) {
    const composer = openComposer(doc);
    if (composer !== void 0) return composer?.threadId ?? null;
    for (const row of rows)
      if (row.isLocal && isThreadId(row.threadId) && row.element.getAttribute(ACTIVE_ROW_ATTRIBUTE) === "true") return row.threadId;
    return null;
  }
  function desktopHeader(doc) {
    const toolbar = doc.querySelector(HEADER_SELECTOR);
    for (let node = toolbar; node && node !== doc.body; node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if (rect.height > 80) break;
      if (rect.width >= 480 && rect.height >= 28) return node;
    }
    return null;
  }
  function desktopBand(doc) {
    return freeBand(desktopHeader(doc));
  }
  function desktopAnchor(doc) {
    const view = doc.defaultView;
    if (!view) return null;
    const header = doc.querySelector(HEADER_SELECTOR);
    const headerBottom = header?.getBoundingClientRect().bottom ?? 0;
    const top = headerBottom > 0 ? headerBottom + 8 : 56;
    const composer = openComposer(doc)?.element;
    const column = composer?.parentElement ?? composer;
    const rect = column?.getBoundingClientRect();
    const band2 = desktopBand(doc);
    if (rect && rect.width > 0) return { x: rect.left + rect.width / 2, top, band: band2 };
    return { x: view.innerWidth / 2, top, band: band2 };
  }
  function treeReport(tree, data, current) {
    const parents = {};
    const ids = new Set(Object.keys(data?.state.conversations ?? {}));
    if (current) ids.add(current);
    for (const [child, parent] of Object.entries(tree.parents)) {
      if (tree.nodes[child]?.archived) continue;
      parents[child] = parent;
      ids.add(child);
      ids.add(parent);
    }
    const nodes = {};
    for (const id of ids) {
      const node = tree.nodes[id];
      if (!node) continue;
      const status = node.status;
      nodes[id] = { status, harnessId: node.harnessId, ...node.title ? { title: node.title } : {} };
    }
    return { nodes, parents };
  }
  function createDesktopAdapter(api, doc = document) {
    const view = doc.defaultView;
    let rows = [];
    let rowIds = /* @__PURE__ */ new WeakMap();
    const rememberRows = (next) => {
      rowIds = /* @__PURE__ */ new WeakMap();
      for (const row of next) if (row.isLocal && isThreadId(row.threadId)) rowIds.set(row.element, row.threadId);
    };
    let tree;
    let latest;
    let current = null;
    let reportTimer;
    let lastReport = "";
    let lastReportAt = 0;
    const invoke = (method, params) => api.backend.invoke(method, params);
    const report = () => {
      reportTimer = void 0;
      if (!tree || api.signal.aborted) return;
      const payload = treeReport(tree, latest, current);
      const key = JSON.stringify(payload);
      if (key === lastReport && Date.now() - lastReportAt < REPORT_AGAIN_MS) return;
      lastReport = key;
      lastReportAt = Date.now();
      void invoke("reportTree", payload).catch(() => {
        lastReport = "";
      });
    };
    const scheduleReport = () => {
      reportTimer ??= setTimeout(report, REPORT_EVERY_MS);
    };
    const heartbeat = setInterval(() => {
      if (doc.visibilityState !== "hidden" && !reportTimer) report();
    }, HEARTBEAT_MS);
    const open = async (threadId) => {
      await api.navigate.openThread(threadId);
      closeSettings(view);
    };
    const openThread = (threadId) => {
      void open(threadId).catch((error) => {
        if (!api.signal.aborted) console.warn("[mainline] could not open the window", error);
      });
    };
    const onOpenRequest = (event) => {
      const detail = event.detail;
      if (!detail || typeof detail.threadId !== "string") return;
      detail.handled = true;
      detail.result = open(detail.threadId);
    };
    view?.addEventListener(OPEN_EVENT, onOpenRequest);
    const stopTree = api.threads.watchTree((next) => {
      tree = next;
      scheduleReport();
    });
    return {
      surface: "desktop",
      doc,
      invoke,
      openThread,
      anchor: () => desktopAnchor(doc),
      mount: (host) => api.dom.mount(host, doc.body),
      onData(data, threadId) {
        latest = data;
        current = threadId;
        scheduleReport();
      },
      watchCurrentThread(onChange) {
        let pending;
        const check = () => {
          pending = void 0;
          current = currentDesktopThread(doc, rows);
          onChange(current);
        };
        const schedule = () => {
          pending ??= setTimeout(check, CHECK_DELAY_MS);
        };
        const stopRows = api.sidebar.observeRows((next) => {
          rows = next;
          rememberRows(next);
          schedule();
        });
        const observer = view ? new view.MutationObserver(schedule) : void 0;
        observer?.observe(doc.documentElement, {
          attributes: true,
          attributeFilter: [COMPOSER_ATTRIBUTE, ACTIVE_ROW_ATTRIBUTE],
          childList: true,
          subtree: true
        });
        const safety = setInterval(schedule, SAFETY_CHECK_MS);
        check();
        return () => {
          stopRows();
          observer?.disconnect();
          clearInterval(safety);
          clearTimeout(pending);
        };
      },
      sidebar: () => doc.querySelector(SIDEBAR_SELECTOR),
      rowsFor(threadId) {
        const found = [];
        for (const tree2 of doc.querySelectorAll(`[${TREE_ROW_ATTRIBUTE}]`))
          if (tree2.getAttribute(TREE_ROW_ATTRIBUTE) === threadId) found.push(tree2);
        for (const row of rows) if (row.threadId === threadId && row.isConnected()) found.push(row.element);
        return found;
      },
      rowAt(target) {
        const element = target instanceof Element ? target : null;
        const tree2 = element?.closest(`[${TREE_ROW_ATTRIBUTE}]`);
        const treeId = tree2?.getAttribute(TREE_ROW_ATTRIBUTE);
        if (tree2 && isThreadId(treeId)) return { element: tree2, threadId: treeId };
        for (let node = element; node && node !== doc.body; node = node.parentElement) {
          const threadId = rowIds.get(node);
          if (threadId) return { element: node, threadId };
          if (node.matches(NATIVE_ROW_SELECTOR)) break;
        }
        const native = element?.closest(NATIVE_ROW_SELECTOR);
        const nativeId = native ? rowIds.get(native) : void 0;
        return native && nativeId ? { element: native, threadId: nativeId } : null;
      },
      // Measures much of the page: called only while this surface's diagnostics are on (`diagnosticsOn`).
      describe() {
        const box = (element) => {
          const rect = element?.getBoundingClientRect();
          return rect ? [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)] : null;
        };
        const composer = openComposer(doc);
        const toolbar = doc.querySelector(HEADER_SELECTOR);
        const header = desktopHeader(doc);
        const band2 = desktopBand(doc);
        return {
          thread: current?.slice(0, 8) ?? null,
          via: composer ? "composer" : current ? "row" : "none",
          composers: doc.querySelectorAll(`[${COMPOSER_ATTRIBUTE}]`).length,
          rows: rows.length,
          toolbar: box(toolbar),
          header: header ? { tag: header.tagName.toLowerCase(), box: box(header) } : null,
          band: band2 ? [Math.round(band2.left), Math.round(band2.right)] : null,
          viewport: view ? [view.innerWidth, view.innerHeight] : null,
          anchor: (() => {
            const anchor = desktopAnchor(doc);
            return anchor ? [Math.round(anchor.x), Math.round(anchor.top)] : null;
          })(),
          composer: box(composer?.element),
          column: box(composer?.element.parentElement),
          zoom: view ? [view.getComputedStyle(doc.documentElement).zoom, doc.body ? view.getComputedStyle(doc.body).zoom : null, view.devicePixelRatio] : null,
          host: (() => {
            const host = doc.querySelector("[data-codexhost-mainline]");
            return host ? [host.style.left, host.style.top, host.parentElement?.tagName.toLowerCase() ?? null] : null;
          })(),
          // Whether the sidebar hover card can find conversation rows.
          sidebar: (() => {
            const sidebar = doc.querySelector(SIDEBAR_SELECTOR);
            if (!sidebar) return null;
            return {
              box: box(sidebar),
              rows: rows.filter((row) => sidebar.contains(row.element)).length,
              treeRows: sidebar.querySelectorAll(`[${TREE_ROW_ATTRIBUTE}]`).length,
              hover: (() => {
                const card = doc.querySelector("[data-codexhost-mainline-hover]")?.shadowRoot?.querySelector(".card");
                if (!card) return "idle";
                if (card.hidden) return "mounted";
                return { card: box(card), beside: card.getAttribute("data-beside") };
              })(),
              // GitHub news badges, and the icon of the row each one belongs to.
              news: [...doc.querySelector("[data-codexhost-mainline-hover]")?.shadowRoot?.querySelectorAll(".news-marker:not([hidden])") ?? []].map((marker) => {
                const threadId = marker.getAttribute("data-thread") ?? "";
                const row = rows.find((item) => item.threadId === threadId)?.element ?? doc.querySelector(`[${TREE_ROW_ATTRIBUTE}="${threadId}"]`);
                const icon = row ? leadingIcon(row) : null;
                return { at: [marker.style.left, marker.style.top], row: box(row), icon: icon ? [Math.round(icon.left), Math.round(icon.top), Math.round(icon.width)] : null };
              }),
              // "■ N": news whose conversation has no row in sight, and where it sits.
              summary: (() => {
                const summary = doc.querySelector("[data-codexhost-mainline-hover]")?.shadowRoot?.querySelector(".summary:not([hidden])");
                return summary ? { count: summary.getAttribute("data-count"), at: [summary.style.left, summary.style.top] } : null;
              })()
            };
          })()
        };
      },
      dispose() {
        clearTimeout(reportTimer);
        clearInterval(heartbeat);
        stopTree();
        view?.removeEventListener(OPEN_EVENT, onOpenRequest);
      }
    };
  }

  // src/desktop/entry.ts
  define({
    activate(api) {
      const adapter = createDesktopAdapter(api);
      const controller = startController(adapter);
      const stopHover = startHover(adapter, controller);
      const stopFavorites = startFavorites(adapter, controller);
      return () => {
        stopFavorites();
        stopHover();
        controller.dispose();
      };
    }
  });
})();
