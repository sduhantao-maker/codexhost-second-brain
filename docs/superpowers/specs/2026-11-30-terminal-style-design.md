# Second Brain 0.11: the glance card, the terminal look, fewer and better tags

Status: built in 0.11.0. The direction was set by the author on 2026-11-30 (plain, calm,
coder-like); three branches built it (`feat/facet-tags`, `feat/overview-terminal`,
`feat/glance-card`) and one integration put them together; after the author tried it, a polish
(`feat/0.11-polish-ui`, still 0.11.0) calmed the background, made the page take the host's own
background and the floating layers frosted glass, let the user choose the highlight color, made
labels read as labels, and took every introduction off the screen. This text describes what is
built; where a branch decided otherwise than the first draft, it says so and why. Pictures of the first
target, with made-up data: [the card and the sidebar](2026-11-30-terminal-style-mock-cards.png)
(panels A to D) and [the overview](2026-11-30-terminal-style-mock-overview.png) (panel E). Where this
text and the mock disagree, this text wins: the mock still shows the page's name in its header, a
`PR/Issue` tab, and `#修复` on a title that says 修复 (by the rule below a tag the title already says
is not shown).

## Why

The extension's promise is "your attention is limited; get it back fast". Before 0.11, three
things worked against it:

1. **The hover card is a report, not a glance.** A conversation with 30 milestones and 3 children
   gives a card about 650 px tall with seven kinds of information of equal weight. The three facts
   that bring attention back (what is this, where is it now, what comes next) are not on top.
2. **Tags do not group anything.** The summarizing prompt asks for 3 to 6 tags that *tell this
   conversation apart*. On a real data set of about 400 conversations: about 1,500 distinct tags,
   87% of them used by exactly one conversation, and 41% of all tag uses repeat words already in
   that conversation's title or milestones. They are also printed into the agent's context every turn.
3. **The look is generic.** Blue accent, grey pills, emoji bell, shadows: nothing says "tool for
   people who live in a terminal". The author wants it plain, calm and coder-like, in the spirit of
   Alma (monospace UI type, one muted teal, flat surfaces) and Omarchy (monospace, square, pixel
   accents, keyboard first).

## Principles

1. **Glance first.** Each surface answers one question in two seconds; the rest is one click away.
2. **Mono for structure, sans for prose.** Labels, counts, ids, times, states and keys are set in
   the monospace stack; titles and sentences (often Chinese) stay in the system sans.
3. **One highlight.** One color, chosen by the user (cyan by default), marks everything that is
   highlighted: field labels, the current milestone, the running state, what is new, links and
   actions, the active tab and the cursor. Green, amber, red and purple only say a state (done,
   waiting, failed, merged), never decorate.
4. **Flat, and see-through.** Hairlines instead of fills, no pill backgrounds, one soft shadow for
   layers that float, which are frosted glass. The overview paints no background of its own: the
   host's page, and a wallpaper behind it, show through. Radius 6 px for a floating layer, 3 px for
   controls, 0 for rails, dots and bars.
5. **Glyphs, not emoji or icons.** `✗ ✓ ● ○ ◐ ■ ▸ ▾ ↳ + ↻ /` and a 6 px accent square for "new".
6. **Quiet.** Nothing moves except the small dot matrix beside a running or summarizing state, and
   not under `prefers-reduced-motion`.
7. **Keyboard welcome.** The overview can be driven without a mouse.
8. **Data, not explanations.** The screen shows data, state and controls; it does not explain
   itself. What a feature is and how it works is in the README. On screen stay labels and
   placeholders, empty states (what is empty, and the one action that fills it), notices that hold
   now and need the user (errors, a limit, the old folder that can go), what a choice depends on at
   the point of choosing (where a summary's text goes, that PR alerts read GitHub through `gh`,
   read only, the agent integration's exact change, two-click deletions), tooltips of glyph-only
   controls, and accessible names.

Out of scope on purpose: liquid-metal or glowing borders, particle art, distortion effects. They
were looked at as references and do not fit a tool that should stay out of the way.

## Tokens

One set of custom properties, the same names on every surface (`--sb-*`), written once in
`src/ui/tokens.ts` (`tokenCss`): the card, the markers, the capsule and the ★ button put it in their
shadow roots, and the overview carries the very same blocks at the top of `src/page/style.css`
(`test/tokens-shared.test.ts` keeps them equal). Nothing else colors anything. Three attributes on
a surface's root choose: `data-scheme` (light or dark, following the host as before,
`src/ui/theme.ts`), `data-accent` (the setting `accent`) and `data-glass` (the setting `glass`).
Every surface takes the two settings from the settings the snapshot carries (the page from its
storage) and follows a change at once.

The solid look (the glass off, or not possible):

| Token | Light | Dark | Use |
|---|---|---|---|
| `--sb-bg` | `#f4f4f1` | `#21252b` | card, popover, solid page; the tint of the glass |
| `--sb-page` | `#ebebe7` | `#282c34` | code blocks |
| `--sb-fg` | `#1f2328` | `#dcdfe4` | text |
| `--sb-muted` | `#5b6673` | `#9aa2b1` | meta only: ages, counts, ids, repository names, hints |
| `--sb-faint` | `#97a0ab` | `#6b7280` | separators and the resting cells of the dot matrix only; never text |
| `--sb-line` | `#dad9d3` | `#3a3f4b` | hairlines, borders, empty bars |
| `--sb-hover` | `#e9e9e4` | `#2c313a` | hovered or keyboard-selected row |
| `--sb-ok` | `#2f7d4f` | `#98c379` | reached, done |
| `--sb-warn` | `#8f5f00` | `#e5c07b` | waiting for the user (light: 4.5:1 on `--sb-hover`, which `#996600` missed once the background calmed) |
| `--sb-danger` | `#b3403a` | `#e06c75` | failed, irreversible actions |
| `--sb-merged` | `#7d56c2` | `#c678dd` | merged PR |
| `--sb-shadow` | `0 8px 24px rgba(15,23,42,.10)` | `0 8px 24px rgba(0,0,0,.35)` | floating layers only |
| `--sb-surface`, `--sb-canvas`, `--sb-field` | `--sb-bg` | `--sb-bg` | floating layers, the page's own background, fields |
| `--sb-blur` | `none` | `none` | what floats blurs behind it |

The highlight, three tokens per choice (`data-accent`; cyan when missing or unknown). Lightness,
never hue, was moved where a contrast test asked (cyan light from `#0e7490`):

| `accent` | Light `--sb-accent` / `--sb-accent-fill` | Dark `--sb-accent` / `--sb-accent-fill` |
|---|---|---|
| `cyan` (default) | `#0e728e` / `#0891b2` | `#5cc8d6` / `#3c9fb0` |
| `blue` | `#2a5db0` / `#3b78d8` | `#7fb2f5` / `#5a94e0` |
| `ink` | `#6a4fb3` / `#2b3037` | `#b69cf0` / `#c9cdd4` |
| `amber` | `#a04a12` / `#c8611b` | `#f0a56b` / `#d98545` |

`--sb-accent` is everything highlighted; `--sb-accent-fill` the progress bars and other fills;
`--sb-accent-soft` is the fill at 10% (light) and 14% (dark), the news band. With `ink` the
highlight is violet and the fill ink on purpose: an ink highlight would be the text color, and
nothing would stand out.

The glass (`data-glass` not `off`, inside `@supports (backdrop-filter: …)`, and undone under
`prefers-reduced-transparency: reduce`): `--sb-surface` is `--sb-bg` at 82% (light) or 92% (dark),
`--sb-blur` is `blur(20px) saturate(1.4)`, `--sb-canvas` is transparent, and `--sb-hover`,
`--sb-line`, `--sb-page` and `--sb-field` become the text color at 4–12%. The opacities are the
lowest, in steps of 2%, at which every text color reads at 4.5:1 over the glass on a host-like
surface (white in light, `#1b1b1f` in dark) and, with black behind light glass or white behind dark
glass, `--sb-fg` still reads at 7:1 and every other text color at 3:1, on the card, a hovered row
and the news band, for every accent (`test/ui-tokens.test.ts`). Dark needs more than light: `ink`'s
violet band over white decides it. The transparent page cannot be computed (the host's surface
carries it, as it carries the host's own text); its solid look is tested
(`test/page-contrast.test.ts`), and the screenshots check it on a made-up wallpaper.

Type: `--sb-mono: ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace`
and the existing system sans stack. No font files are shipped. Sizes: 14/600 for a card title, 13
for text, 11.5 mono for meta and labels, 11 mono for times; line height 1.5. Spacing on a 4 px grid.
Every text color must reach 4.5:1 on its background (3:1 for glyphs that repeat a word beside them).
So `--sb-faint` never draws text, and dark `--sb-danger` (4.09:1 on `--sb-hover`) colours the ✗ of
a failed row on the overview but not its words, which take the row's own colour.

A field label (现在 / 接着 / 刚才 / 请求 / 来自 / 关联 / 起因 on the card; 最近请求 / 当时的问题 / 说明 /
来源对话 on the page; the headings of groups and sections) is mono, in `--sb-accent`, and never the
color and weight of what it labels; that is `--sb-fg`, the current thing bold. Every highlighted
thing computes to the chosen `--sb-accent` in each of the four choices
(`test/ui-accent.test.ts`, `test/page-accent.test.ts`).

## The hover card

Width 340 px. From the top (see panel A of the mock):

1. **Title**, two lines at most.
2. **Meta line** (mono): state · progress · age. The state is one word with one glyph; it merges
   the two states (mainline status and thread run state) into the one that matters most, in this
   order: failed (`✗ 失败 / Failed`, danger: codexhost says the last turn failed; a turn the user
   interrupted is no failure), waiting for you (`◐`, warn), running (dot matrix, accent),
   summarizing (dot matrix, muted: a summary the user asked for, or one the backend started itself
   after a reply or in the backfill, which the snapshot names in `summarizer.summarizing`), done
   (`✓`, ok), paused (`‖`), idle (`○`). A card that could not read its conversation says
   `✕ 读取失败 / Could not load` instead (state `error`). Progress is `reached/total`; age is the
   last change. "Summarized by a model N minutes ago" moves into the tooltip of the summarize action.
   A remote conversation adds its host and connection state here.
   Under it, the folder the conversation works in, as the sidebar groups it: the label `文件夹 /
   Folder` in the highlight like the glance labels, then the name in the text colour (mono; the
   tooltip says `文件夹：shop-web / Folder: shop-web`). The user chose this among six mockups (own
   line with a trailing slash, label, end of the meta line, breadcrumb above the title, a glance
   row, the footer). A row in the Recent or Pinned list does
   not say which folder it belongs to (0.11.1). None when the folder is unknown or is one codexhost
   made for that conversation alone (`thread-…`); a footer tag that only repeats it is left out.
3. **Progress rail**, 2 px, accent fill; hidden when there are no milestones.
4. **The glance**, a two-column list with fixed mono labels in the highlight:
   - 现在 / Now: the current milestone (bold, in the highlight); when it has a task in progress,
     that task after it, in the text color.
   - 接着 / Next: the first planned milestone.
   - 刚才 / Last: the latest reached milestone, with its age.
   - 请求 / Asked: the latest request.
   Each row (and the title) wraps to two lines at most; a row still cut becomes the button that opens
   it in full in place and closes it again (`fitCard` measures it once the card is laid out), its
   accessible name saying so. For 来自 / 关联, whose row opens the conversation, a small `…` button
   beside the title does it. No tooltip repeats a text the card shows. Rows without content are left
   out. A draft (no mainline yet) shows only 请求 and what it shows today.
5. **News band**, only with unseen PR or issue news: accent square, `#number`, what happened, age,
   and **知道了 / Got it**. More than two pieces of news: the two newest and "+N".
6. **Disclosure row** (mono): `▸ 里程碑 2/4   ▸ 子对话 1   ▸ PR/Issue 2`. Each opens in place, one at a
   time, and the card remembers per conversation what was open while it stays on screen. While any
   PR or issue the card lists has unseen news, `PR/Issue N` is in the highlight with the 6 px square
   before it; opened, the one with news comes first and carries the square, what happened (closed
   and reopened included), its age and **知道了 / Got it**. Open
   milestones show the tree of panel B: reached (`✓`), current (`●`, bold) with its tasks, planned
   (`○`, muted); with more than 8, the oldest reached ones fold into "还有 N 个更早的" as today.
   Timestamps appear only on hover (title attribute), not in the list.
7. **Footer** (mono), one line at every width: `+ 子对话` and `↻ 凝练` keep theirs, and the tags (at
   most two, `#tag`, muted) take what room is left, cut as a whole with an ellipsis (their list in a
   tooltip then, below the card) and left out when less than about six characters fit. No tags, no
   gap. While a summary is under way `↻ 凝练` reads `凝练中…` and waits.

Everything the card can do today stays reachable: opening a child conversation with attachments,
spin-offs (shown under the news band as `↳ 引申问题 …` with their actions), the "summary refused /
failed" messages, remote-host notes, the list the news summary opens. Errors are said
in the user's language, with the raw cause in a tooltip (never a bare "Extension backend could not
complete the call").

Height, as built (measured in the `npm run screenshots -- card-` checks): a typical card (one-line
title, meta, rail, four glance rows, disclosure row, footer) is about 246 px, and about 266 px when
the 现在 / Now row wraps to a second line; one piece of news adds about 49 px (about 295 and 315 px). The
first draft had estimated 230 and 270 px.

## Markers in the sidebar

- The news marker on a row is a 6 px accent square where the 🔔 used to sit, with the same tooltip
  and the same rules for when it goes.
- The summary at the top becomes a small mono chip: accent square and count (`■ 2`), same placement
  logic, same list, same accessible name.
- The progress badge on the hovered row (the pill `◆ 2/4` drawn over the row) is removed: it covered
  the title, clashed with the host's own row buttons, and repeated the card's meta line. The only
  thing drawn on a host row is the news square; nothing of ours sits over a title or a button.

## The capsule

Same tokens and type; one line: state glyph, title, `现在` text, `2/4` (and `■ N` in front while
there is unseen news). Selecting it opens the hover card's content in a popover, with the news of
other conversations too. It edits nothing: titles, tags, milestones and tasks are edited on the
overview (where that is, the README says; the popover no longer does). It stays off by default.

## The overview page

- **Header**: the search field alone, with `/` as its prompt and its shortcut. The page's name
  shows nowhere on it (the host already shows it on the page's tab); an `h1` with the name stays for
  assistive technology, visually hidden.
- **Tabs** in mono with counts (对话 · 收藏 · PR 与 Issue · 设置 / Conversations · Favorites · PRs
  and issues · Settings); the active one has a 1 px accent underline.
- **Conversations tab**:
  - A section **需要你 / Needs you** on top, shown only when it has rows: conversations whose last
    turn failed (`✗`, "上一轮失败 / Last turn failed"; the row goes when the conversation runs
    again), conversations waiting for the user's answer (`◐`), conversations with unseen PR or
    issue news (`■`, opening or "Got it" follows the usual rules), and open spin-offs (`↳`), in this
    order, the newest first within each. One row each, with the reason and its age; eight at first,
    the rest on asking.
  - Then the list as dense rows (about 32 px): state glyph, title, what it is doing now, `reached/total`,
    a 2 px bar, age. The glyph is the card's merged state (`✗ ◐` dot matrix `✓ ○ ·`), its word the
    glyph's name and tooltip; while summarizing, or after a failed turn, the "now" column says so in
    words. The status filter and the time/project grouping stay, restyled as mono text toggles. A
    row expands in place; the expanded view uses the card's milestone tree and plain text buttons.
  - Tags: none on the dense row itself (it keeps to one line); its expanded view and search
    results show the same at-most-two `#tag` text as the card. The tag editor edits the full list.
  - **Keys**: `j`/`k` or arrows move the cursor (2 px accent bar at the left of the row), `Enter`
    expands, `o` opens the conversation, `/` focuses search, `Esc` leaves the field or collapses.
    Keys do nothing while a field has the focus. No legend on screen: the rows name their keys
    (`aria-keyshortcuts`), and the README lists them.
  - A title or "doing now" that is cut gets its whole text as a tooltip, measured when the pointer
    arrives; nothing shown in full gets one.
- **Favorites, PRs and issues, Settings**: same tokens, hairline lists instead of cards, mono meta.
  Destructive actions keep their two clicks. No heading repeats a tab's name and no introduction
  sits on top of a tab.
- **PRs and issues**: the tab's count takes the news square while anything in it has unseen news.
  Mono toggles with counts: `新动态 n` (only with news) · `进行中` · `已合并` · `已关闭` · `待确认` (only
  while some item has no state) · `全部`; it opens on news when there is any, else on the group kept,
  else on open, and `全部` has a heading per state. Orders as mono toggles: 最近提到 (default), 最近动态,
  编号, 仓库; the active one again turns its direction (↓ ↑). Group and order are kept on this device
  (`localStorage`). A search looks in every group and says each hit's state. Each item: `#1429` in
  mono and the highlight, the title (two lines, a tooltip only while cut), the kind, the state word in
  its color and **跳转** at the right; then the repository and 来源对话「…」第 N 轮, which jumps; then
  当时的问题 and 说明, two lines each, a cut one opening in place. A line under the tabs only while
  it holds: the scan under way, conversations it could not read, GitHub not reachable through `gh`.
  A hundred items at a time, **显示更多** adds a hundred (500 stay quick, `test/page-refs.test.ts`).
- **Settings**: under 外观 / Look, four swatches for the highlight color (a radio group, applied at
  once) and the glass on or off; the same two settings are in `manifest.json`'s `settingsSchema`, so
  codexhost's own settings dialog offers them. Labels say what a setting does in a few words; where
  a summary's text goes stays at the choice.
- Works at 2,000 conversations as today (`test/page-large.test.ts`).

## Tags become facets

- A conversation carries **0 to 2** tags. A tag names something *several* conversations share: the
  project or repository, or the kind of work. It never repeats a word of the title, never is a PR
  or issue number (those are listed under PR/Issue), a version, a state word, or a one-off topic.
- The summarizing prompt changes accordingly and is given the tags other conversations already
  use, so that it reuses a tag instead of inventing a near-duplicate: the most shared first, at
  most 30, never a PR or issue number or a version, and only of conversations the settings send to
  the same model anyway (no tag reaches a provider that does not get its conversation), with
  secrets masked first. No tag is better than a tag nobody shares.
- **What is shown** (`ConversationView.shownTags`): of a conversation's tags, those that at least
  one other conversation also has, that are not contained in its title and are not a PR or issue
  number or a version, the most shared first, two at most; tags the user set by hand always count. Existing data is not rewritten and no model
  is called to clean it up: old one-off tags simply stop showing, and still work as search clues.
- The agent's context line (`【主线】… #tag`) prints the shown tags only.
- The agent rules and the `mainline` help ask for 0–2 shared facets (`--tags "a,b"`), not 3–6 tags.

## Milestone wording

The prompt asks for milestone titles of at most 16 Chinese characters or 8 English words, saying
the outcome ("窄屏断点修正" rather than "0.10.3 修好作者回复后…（已装到本机，未发布）"), without
version numbers unless the milestone is a release, and without bracketed status notes. Existing
milestones are not rewritten.

## Motion and access

- The dot matrix: a 3×3 grid of 3 px squares stepping through a short loop, CSS only, at most
  one per card and one per visible row; static under `prefers-reduced-motion`.
- Every action is a real button or link with an accessible name; glyph-only controls have one.
  Focus is visible (2 px accent outline). State is never told by color alone: a glyph or a word
  carries it too.
- Under `prefers-reduced-transparency: reduce` (and where `backdrop-filter` is not supported)
  everything is solid, as with the glass turned off.
- No layout shift when the card's data arrives: keep the skeleton's row heights.

## Work split (done: three child conversations, one branch each, then one integration)

| Branch | Owns | Does not touch |
|---|---|---|
| `feat/glance-card` | `src/ui/**` (hover card, markers, capsule, theme), `test/hover*.test.ts`, `test/ui*.test.ts`, `test/news-surfaces.test.ts`, the hover and summary scenes of `scripts/screenshots/` | `src/page/**`, `src/core/**`, `src/backend/**` |
| `feat/overview-terminal` | `src/page/**`, `test/page*.test.ts`, `test/markdown*.test.ts`, the page scenes of `scripts/screenshots/` | `src/ui/**`, `src/core/**`, `src/backend/**` |
| `feat/facet-tags` | `src/core/**`, `src/backend/**`, `src/node/**`, `src/cli/**`, their tests | `src/ui/**`, `src/page/**` |

Shared contract, already on `main`: `ConversationView.shownTags?: string[]`. The UI branches render
`view.shownTags ?? []`; `feat/facet-tags` fills it in.

None of the three changed `manifest.json`'s version, `CHANGELOG.md`, `README.md` or `docs/images/`,
nor committed the built files (`desktop.js`, `web/`, `page/`, `backend/`, `bin/`): the integration
(`feat/0.11-integration`) did that once, as 0.11.0, and added what none of the three could show
alone: the failed state, summaries the backend started itself, one set of token values, the
header without the name, and demo data with shared facets.
