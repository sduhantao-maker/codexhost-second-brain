/**
 * Styles of the hover card's content (CARD_CSS, which the capsule's popover uses too) and of the
 * sidebar overlay around it: the card's place, the 6 px news squares on the rows, and the summary
 * of news ("■ N") with its list. Every color is a `--sb-*` token (src/ui/tokens.ts);
 * `data-scheme="dark"` on `.root` comes from detectScheme(), `data-accent` and `data-glass` from the
 * settings (applyLook). Mono for structure (labels, counts, times, states, keys), the system sans
 * for titles and sentences; hairlines, one soft shadow for what floats, which is frosted glass
 * (`--sb-surface` behind `--sb-blur`) unless the glass is off or cannot be. One highlight,
 * `--sb-accent`, for everything highlighted: labels, the current milestone, the running state, links
 * and actions, news. Nothing moves but the dot matrix of a running or summarizing state, and not
 * under prefers-reduced-motion.
 */
import { tokenCss } from "../tokens.js";

/** The card's content: shared by the sidebar hover card and the capsule's popover. */
export const CARD_CSS = `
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

/* The 3×3 dot matrix beside a running or summarizing state: a few squares stepping round the ring. */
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
  content: "○";
}

.card .host[data-state="connected"]::before {
  content: "●";
  color: var(--sb-ok);
}

.card .host[data-state="connecting"]::before {
  content: "◐";
  color: var(--sb-warn);
}

.card .host:is([data-state="auth-error"], [data-state="offline"])::before {
  content: "✕";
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
  content: " · ";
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

/* The current milestone, as after 现在: bold, in the highlight. */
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
  content: "○ ";
}

.card .ref-state[data-state="open"]::before {
  content: "● ";
  color: var(--sb-ok);
}

.card .ref-state[data-state="merged"]::before {
  content: "● ";
  color: var(--sb-merged);
}

.card .ref-state[data-state="closed"]::before {
  content: "✕ ";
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
 * One line at every width: "+ Child" and "↻ Summarize" keep their own; the tags take what is left,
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

export const HOVER_CSS = `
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

/* "■ N" at the top of the sidebar: news whose conversation has no row in sight. */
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
