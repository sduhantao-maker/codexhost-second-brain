# 更新记录 / Changelog

## 0.12.0

**新对话知道从哪接着做。** 装好 Agent 协作后，在一个文件夹里开新对话时，Agent 一开头就会知道：这个文件夹最上层有哪些接续文件（文件名以「接续」「交接」或 `handoff` 开头），以及比它们更新的最多 4 个没完成的对话做到了哪。只给文件名、标题、日期、里程碑和编号，不含对话内容，先遮掉密钥；你没提到时 Agent 不会去管它们。第一轮完全相同的分叉副本只算最近动过的那个，同名的另一个文件夹不算。更新后第一次启动时，后台给没完成的旧对话各读一次第一轮，好认出副本。主文件夹和 codexhost 给单个对话建的文件夹里不带。设置里可以关掉「新对话开始时，告诉 Agent 同一文件夹里的接续文件和最近的对话」。

**A new conversation knows where to pick up.** With the agent integration installed, an agent that starts in a folder is told at once which hand-off notes lie at its top (file names starting with `handoff`, 接续 or 交接), and where the latest unfinished conversations there stand, 4 at most and only those newer than the notes. It gets file names, titles, dates, milestones and ids, secrets masked first and no conversation text, and leaves them alone unless you bring them up. Of forks whose first turn is the same only the one that moved last counts, and another folder of the same name does not. After the update the backend reads the first turn of each unfinished older conversation once, to know such forks. Nothing is said in your home folder or in a folder codexhost made for a single conversation. Turn it off with "Tell the agent of a new conversation about hand-off notes and the latest conversations in the same folder" in the settings.

## 0.11.3

修了 codexhost Web 侧栏里转接链上的对话不出悬停卡片的问题：现在鼠标停在转接前和转接后的这些对话行上也会照常显示悬停卡片，PR 与 Issue 新动态的小方块也画在这些行上；点这些行上的置顶、归档按钮不会把新动态标成已读。

Fixed conversations in a handoff chain in the codexhost Web sidebar showing no hover card: resting the pointer on the rows before and after a handoff now shows the hover card as usual, and the small square for news on PRs and issues is drawn on those rows as well; selecting Pin or Archive on those rows does not mark the news as read.

## 0.11.2

修了 Windows 上找不到 Codex 的问题（[issue #1](https://github.com/sduhantao-maker/codexhost-second-brain/issues/1)）：用 OpenAI 的 Windows 独立安装脚本装的 Codex CLI，`codex.exe` 在 `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin`，插件以前只查 `~/.local/bin` 和 npm 的位置，凝练 Codex 对话时说找不到 codex。现在也查这个目录（排在 npm 版之前；`LOCALAPPDATA` 为空或缺失时按主目录下的 `AppData\Local` 查），并且在常见位置都没有时，再到 PATH 上的各个文件夹里找，所以装在自定义目录里的 Codex 和 Claude Code 也能找到。感谢 [@paiwoo](https://github.com/paiwoo) 报告这个问题（[issue #1：Windows 下已安装独立版 Codex CLI，第二大脑仍提示找不到 codex](https://github.com/sduhantao-maker/codexhost-second-brain/issues/1)），并提交修复和更严格的测试（[PR #2](https://github.com/sduhantao-maker/codexhost-second-brain/pull/2)）。

Fixed Codex not being found on Windows ([issue #1](https://github.com/sduhantao-maker/codexhost-second-brain/issues/1)): with the Codex CLI from OpenAI's standalone Windows installer, `codex.exe` is in `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin`, but the extension looked only in `~/.local/bin` and npm's folder, so summarizing a Codex conversation said codex was not found. Now it looks there too (before the npm one; with `LOCALAPPDATA` empty or missing, under `AppData\Local` in the home folder), and when none of the usual places has it, in each folder on PATH, so Codex and Claude Code installed in a folder of their own are found as well. Thanks to [@paiwoo](https://github.com/paiwoo) for reporting this ([issue #1: Second Brain could not find the standalone Codex CLI on Windows](https://github.com/sduhantao-maker/codexhost-second-brain/issues/1)) and contributing a fix and a stricter test ([PR #2](https://github.com/sduhantao-maker/codexhost-second-brain/pull/2)).

## 0.11.1

悬停卡片在状态行下面写出这个对话所在的文件夹，例如「文件夹 shop-web」，和侧栏的分组一致；「文件夹」和「现在」「接着」等标签一样用强调色，名字用正文颜色。以前在侧栏的「最近」或「置顶」里看不出一个对话属于哪个文件夹，现在卡片上直接写着。codexhost 只为这一个对话建的文件夹（`thread-…`）不算项目，不显示；远程主机上的对话也写出它在那台电脑上的文件夹。页脚的标签和文件夹同名时不再重复显示。另外修了一处：页脚只有一个很短的标签（例如 `#修复`）时，以前会被当成「放不下」而隐藏，现在放得下就照常显示。

The hover card names the folder the conversation works in, under the state line, such as “Folder shop-web”, as the sidebar groups it; the label takes the highlight like Now and Next, the name the text colour. A conversation in the sidebar's Recent or Pinned list did not say which folder it belongs to; now the card does. A folder codexhost made for that one conversation (`thread-…`) is no project and is not shown; a conversation on a remote host shows its folder on that computer. A footer tag that only repeats the folder is left out. Also fixed: a footer with a single short tag (such as `#修复`) used to hide it as if it did not fit; now a tag that fits shows.

## 0.11.0

悬停卡片改成一眼就能看清的样子。最上面是标题和一行状态：一个词说明这个对话现在怎样（失败、等你处理、运行中、凝练中、已完成、已暂停、空闲，几种同时成立时只说最要紧的一个），后面是已达成/总数和多久以前；下面是一条 2 像素的进度条，再下面四行：现在（当前里程碑和正在做的支线任务）、接着（下一个计划的里程碑）、刚才（最近达成的里程碑和时间）、请求（你最近一次的请求）。PR 或 Issue 有未看的新动态时，显示最新的两条和「知道了」。里程碑、子对话、PR 与 Issue 收在一行里，点哪个就在卡片里原地展开哪个，一次一个。卡片底部是「+ 子对话」「↻ 凝练」和最多两个标签。数据还没到时先画同样高度的空行，到了也不跳动；读取失败时用你的语言说明，原始错误放在提示里。

整体换成终端风格：结构用等宽字（标签、计数、编号、时间、状态、按键），标题和句子仍用系统字体；只用一种强调色，绿、黄、红、紫只表示状态；细线代替卡片和胶囊底色，字形代替图标和表情符号。浅色和深色各一套颜色，每种文字在它所在的背景上都达到 4.5:1。设置了减少动态效果时，运行中旁边的点阵也静止不动。

侧栏行上的 🔔 换成行图标左侧一个 6 像素的强调色小方块，侧栏顶部的「🔔 N」换成「■ N」，什么时候出现、什么时候消失都和以前一样。悬停的行上原来画在标题上面的进度胶囊「◆ 2/4」去掉了：它遮住标题，和宿主自己的按钮挤在一起，又和卡片里的进度重复。现在插件在宿主的行上只画那个小方块。

主线胶囊（默认关闭）只剩一行：状态、标题、正在做和进度，有新动态时前面加「■ N」。点开是和悬停卡片一样的内容，胶囊里不再编辑主线；标题、标签、里程碑和支线任务都在总览页改。

标签改为最多两个共用的分面：项目或仓库（如 shop-web），或者工作类型（如 修复、文档）。卡片、总览页和给 Agent 的上下文只显示和别的对话共用、标题里没有、不是 PR 或 Issue 编号也不是版本号的标签，共用最多的在前，最多两个；你手动设的照常显示。已有的数据一个字也不改写，也不为整理旧标签调用模型：只属于一个对话的旧标签只是不再显示，仍然能用来找到这个对话，标签编辑器里也还是完整的列表。

凝练时发给模型的内容多了一样：为了让模型沿用已有的标签、不另起一个近似的，会附上其他对话里共用最多的至多 30 个标签。只取设置里本来就发给同一个模型的那些对话的标签，所以不会有标签发给一个本来收不到它所在对话的服务商；不含 PR 和 Issue 编号、版本号，发送前和其余内容一样先遮掉密钥。新凝练的里程碑标题也更短：中文不超过 16 个字、英文不超过 8 个词，写成果；除非这个里程碑就是一次发布，否则不写版本号，也不加括号里的状态说明。已有的里程碑不改写。

总览页最上面是「需要你」：上一轮失败的对话、等你回答的对话、PR 与 Issue 有未看新动态的对话、有引申问题没处理的对话，每个一行，写明原因和多久以前，先显示 8 行。下面的列表每个对话一行：状态字形、标题、正在做、已达成/总数、2 像素的进度条和时长。可以只用键盘：j/k 或方向键移动，Enter 展开，o 打开对话，/ 跳到搜索，Esc 收起；输入框有焦点时这些键不起作用。页头不再显示「第二大脑」（宿主的页签上已经有了），搜索框占满这一行。

新增两种状态。codexhost 说一个对话的上一轮失败时，卡片、胶囊和总览页把它排在最前，写「✗ 失败」，「需要你」里写「上一轮失败」，直到这个对话再跑起来；你自己中断的一轮不算失败。Codex Desktop 的线程树分不出失败和空闲，所以开着 Desktop 时插件也读 codexhost 最近更新的对话列表（和 Web 上一样，最多每 20 秒一次）。后台自己开始的凝练（回复之后、整理旧对话时）以前看不出来；现在快照带上正在凝练的对话，卡片和总览页的行也显示「凝练中」，和你自己点的凝练一样。

还修了一处：codexhost 在子对话停下时写进父对话的通知（「[codexhost thread watch] …」）以前被当成你的最近请求，显示在卡片的「请求」一行。现在它不算请求，卡片保留你上一次真正说的话。

底色更沉稳，也可以是毛玻璃。浅色不再用纯白：实色时卡片和页面是 #f4f4f1 一类的米白，悬停行和细线跟着调整，为此浅色的「等你处理」和青蓝强调色只调了明度，仍在每种背景上达到 4.5:1。默认打开的「毛玻璃背景」让总览页不画自己的底色，直接用宿主自己的页面背景（宿主设了壁纸时就看得见壁纸），里面的填充和细线用文字颜色的几个百分点；悬停卡片、主线胶囊和它的弹出卡片、「■ N」和它的列表、「★ 收藏」按钮是半透明的毛玻璃（浅色 82%、深色 92% 的底色加模糊，背后是纯黑或纯白时文字仍有 7:1）。关掉这项、系统设置了减少透明度、或浏览器不支持毛玻璃时，都用实色。

强调色可以选：青蓝（默认）、蓝、墨色、橙棕，在总览页「设置」的「外观」里点色块，或在 codexhost 的插件设置里选，卡片、侧栏的小方块、胶囊、「★ 收藏」和总览页马上跟着变。凡是要突出的都用这一种颜色：字段标签、「现在」后面的当前里程碑、运行中的状态和点阵、亮起的「PR/Issue」、新动态的小方块和「■ N」、链接和操作（+ 子对话、↻ 凝练、跳转等）、当前页签和光标；进度条用同一色系的填充色。墨色用紫色做强调、墨色做进度条。等你处理、已完成、失败、已合并仍各用自己的颜色。

标签读起来像标签：卡片上的「现在、接着、刚才、请求、来自、关联、起因」，总览页展开行和 PR 页签里的「最近请求、当时的问题、说明、来源对话」，以及分组和小节的标题，都用等宽的强调色，后面的内容用正文颜色，灰色只留给时间、数量、编号和仓库名。卡片的标题和每一行最多两行，还被截断的一行点一下就在原地展开全文，再点收起；提示框只在文字真被截断时出现，不再盖住卡片。页脚的「+ 子对话」「↻ 凝练」在任何宽度下都不换行，标签用剩下的位置、放不下时整体省略，太窄时不显示。总览页的标题和「正在做」也只在被截断时才有提示。

PR 或 Issue 有未看的新动态时，卡片上的「PR/Issue N」变成强调色、前面带小方块，展开后那一条写明发生了什么、多久以前和「知道了」；总览页展开行的「PR 与 Issue」和 PR 页签的计数也一样。别人关闭或重新打开 PR、Issue 现在也算新动态，和合并一样谁做的都算（机器人做的也算），合并时顺带的关闭不另算一条，你自己的操作从不算；卡片、列表和总览页写「已关闭」「重新打开」。

「PR 与 Issue」页签按状态分组：新动态、进行中、已合并、已关闭、全部，有状态没确认的才出现「待确认」，每组带数量；有新动态时打开就在「新动态」，「全部」里按状态分小标题。可以按最近提到、最近动态、编号或仓库排序，再点一次反过来；分组和排序记在这台设备上。搜索在所有分组里找，写明每条的状态。每条第一行是编号、标题、类型、状态和「跳转」，第二行是仓库和可以点过去的来源对话，下面是「当时的问题」和「说明」。一次列 100 条，几百条也不卡。

界面里不再写介绍和用法：PR 页签上方的长段说明、收藏和设置里的介绍、对话列表下面的按键说明、胶囊卡片里「总览页在哪」那一行都去掉了，设置的名字只说它做什么；PR 页签只在正在扫描（这时也写明有几个对话读不出来）或 gh 不可用时才多一行说明。这些都写在 README 里。

另外两处：含有 PR 或 Issue 编号的标签（如 shop-web #42）一律不显示，手动设的照常；子对话的「请求」只显示问题本身，插件给子对话第一条消息加的背景和「请在这个子对话里处理…」两行不再算进去。

The hover card is now a glance. On top are the title and one state line: one word for how the conversation is doing (failed, needs you, running, summarizing, done, paused or idle; when several hold, only the one that matters most), then reached/total and how long ago. Below are a 2-pixel progress rail and four rows: Now (the current milestone and the task in progress), Next (the next planned milestone), Last (the latest milestone reached, and when) and Asked (your latest request). Unseen news on a PR or issue shows the two newest pieces with Got it. Milestones, child conversations and PRs and issues sit in one row and open in place in the card, one at a time. The foot holds + Child, ↻ Summarize and at most two tags. While the data loads, the card shows empty rows of the same height, so nothing jumps when it arrives; a failure is said in your language, with the raw error in a tooltip.

The look is now terminal-like: monospace for structure (labels, counts, ids, times, states and keys), with titles and sentences in the system font; one highlight color, and green, amber, red and purple only for states; hairlines instead of cards and pills, glyphs instead of icons and emoji. There is one set of colors for light and one for dark, and every text color reads at 4.5:1 or better on its background. With reduced motion set, the dot matrix beside a running state stands still.

The 🔔 on a sidebar row is now a 6-pixel square in the highlight color to the left of the row's icon, and 🔔 N at the top of the sidebar is now ■ N; when they show and when they go is unchanged. The progress pill ◆ 2/4 drawn over the hovered row is gone: it covered the title, crowded the host's own row buttons and repeated the card's progress. On the host's rows the extension now draws only that square.

The capsule (off by default) is one line: the state, the title, what it is doing now and the progress, with ■ N in front while there is news. Selecting it opens the same content as the hover card, and nothing is edited in the capsule any more: titles, tags, milestones and tasks are edited on the overview.

Tags are now at most two shared facets: the project or repository (such as shop-web) or the kind of work (such as bugfix or docs). The card, the overview and the agent's context show only tags that another conversation shares too, that the title does not already say and that are neither a PR or issue number nor a version, the most shared first, two at most; tags you set by hand always show. Existing data is not rewritten, and no model is called to clean up old tags: a one-off tag simply stops showing, still finds its conversation in a search, and stays in the tag editor's full list.

One thing is new in what goes to the model when it summarizes: so that it reuses a tag instead of inventing a near-duplicate, it gets up to 30 of the most shared tags of other conversations. Only conversations that the settings send to the same model anyway contribute, so no tag goes to a provider that does not already get its conversation; PR and issue numbers and versions are left out, and secrets are masked first, as in the rest of the text. Milestone titles of new summaries are shorter: at most 16 Chinese characters or 8 English words, saying the outcome, without a version number unless the milestone is a release, and without status notes in brackets. Existing milestones are not rewritten.

The overview now starts with Needs you: conversations whose last turn failed, that wait for your answer, that have unseen news on their PRs and issues, or that have open spin-offs, one row each with the reason and how long ago, eight at first. The list below has one dense row per conversation: a state glyph, the title, what it is doing now, reached/total, a 2-pixel bar and the age. It works from the keyboard: j/k or the arrow keys move, Enter expands, o opens the conversation, / goes to search and Esc collapses; the keys do nothing while a field has the focus. The header no longer shows the name Second Brain (the host's tab already does); the search field takes the whole row.

Two states are new. When codexhost says a conversation's last turn failed, the card, the capsule and the overview put it first as ✗ Failed, and Needs you lists it as Last turn failed until the conversation runs again; a turn you interrupted is not a failure. Codex Desktop's thread tree cannot tell a failed turn from an idle one, so with Desktop open the extension now also reads codexhost's list of recently updated conversations, as it does on the Web, at most every 20 seconds. A summary the backend starts by itself (after a reply, or while summarizing older conversations) used to be invisible; the snapshot now names the conversations being summarized, and the card and the overview rows say Summarizing for them, as for a summary you asked for.

Also fixed: the note codexhost writes into a parent conversation when a child stops ("[codexhost thread watch] …") used to be taken for your latest request and shown in the card's Asked line. It no longer counts as a request; the card keeps what you last said yourself.

The background is calmer, and can be frosted glass. Light is no longer pure white: solid, the card and the page are an off-white such as #f4f4f1, hovered rows and hairlines follow, and the light waiting color and the cyan highlight were darkened just enough to keep 4.5:1 on every background. Frosted background, on by default, has the overview paint no background of its own and take the host's own page instead (with its wallpaper, when the host has one), its fills and hairlines made from the text color; the hover card, the capsule and its popover, the ■ N list and the ★ Save button are frosted glass (the background at 82% in light and 92% in dark, blurred behind, so that text still reads at 7:1 with black or white behind). Turned off, where the system asks for less transparency, or where the browser cannot blur, everything is solid.

The highlight color can be chosen: cyan (the default), blue, ink or amber, with the swatches under Look in the overview's Settings or in codexhost's settings of the extension; the card, the squares in the sidebar, the capsule, ★ Save and the overview follow at once. Everything highlighted takes that one color: field labels, the current milestone after Now, the running state and its dot matrix, PR/Issue lit, the news square and ■ N, links and actions (+ Child, ↻ Summarize, Go and the like), the active tab and the cursor; progress bars take the same hue's fill. Ink highlights in violet and fills bars in ink. Waiting, done, failed and merged keep their own colors.

Labels read as labels: Now, Next, Last, Asked, From, Linked and Origin on the card, Last request, Asked then, Note and From in an expanded row and on the PRs tab, and the headings of groups and sections are set in monospace in the highlight color, what they label in the text color, and grey is kept for times, counts, ids and repository names. The card's title and each row take two lines at most; a row still cut opens in full in place when selected, and closes again; a tooltip shows only for text that is really cut, never over the card. The foot's + Child and ↻ Summarize never wrap at any width; the tags take what room is left, cut as a whole, and leave when it is too narrow. On the overview, a title or what a row is doing gets a tooltip only while it is cut.

While a PR or issue has unseen news, PR/Issue N on the card is in the highlight with a small square before it, and opened, that one says what happened, how long ago, with Got it; the PR and issue heading of an expanded row and the count of the PRs tab do the same. A PR or issue closed or reopened by someone else is now news too, like a merge whoever did it (a bot too); the close a merge makes is not a second piece, and your own actions never count; the card, the list and the overview say Closed and Reopened.

The PRs and issues tab sorts them into groups with their counts: News, Open, Merged, Closed, All, and Unconfirmed while some have no state yet; it opens on News when there is any, and All has a heading per state. It orders by last mention, last activity, number or repository, and selecting the order again turns it around; the group and the order are kept on this device. A search looks in every group and says each hit's state. Each item's first line is its number, title, kind, state and Go; the second its repository and the conversation it came from, which takes you there; then what was asked and its note. A hundred are listed at a time; hundreds stay quick.

The interface no longer explains itself: the long paragraph on top of the PRs tab, the introductions of Favorites and Settings, the line of keys under the list and the capsule card's line on where the overview is are gone, and a setting's name says what it does; the PRs tab adds a line only while it is reading conversations (saying how many it could not read) or cannot reach GitHub through gh. The README says all that.

Two more: a tag that carries a PR or issue number never shows (one you set by hand still does), and a child conversation's Asked shows the problem alone, without the background and "please handle…" lines the extension puts in its first message.

## 0.10.6

修复了侧栏悬停卡里新关联的 GitHub Issue 状态留白的问题。卡片会优先查询缺少状态的条目，一旦取得结果就显示「进行中」或「已关闭」。如果 GitHub 暂时没有返回状态，卡片会显示「状态待确认」，稍后自动更新。

Newly linked GitHub issues could appear without a status in the sidebar hover card. The card now checks items with a missing status first and shows “Open” or “Closed” as soon as GitHub confirms it. While the status is unavailable, the card shows “Status unknown” and updates automatically when the lookup succeeds.

## 0.10.5

更新了第二大脑的图标。黑底上的两条暖白曲线在脑形轮廓内汇合，右上方的第二道弧线在 24 像素的插件列表里也清晰可见。

Second Brain has a new icon. Two warm ivory lines meet inside a brain silhouette on a dark background. A second arc stays distinct even at 24 pixels in the plugin list.

## 0.10.4

修了 codexhost Web 里其他电脑上的对话没有主线的问题。codexhost Web 连接了其他电脑（远程主机）时，侧栏里也列出那些电脑上的对话，但插件只认本机的对话：悬停这些对话时卡片只写「读取失败：Extension backend could not complete the call」，它们也从不凝练。现在插件认得这些对话，读它们、凝练它们、开子对话时都带上它所在的远程主机，悬停卡片写明它在哪台电脑上、连接着没有（例如「我的主机 · 已连接」）。插件在用时每分钟、不用时每 10 分钟问一次每台已连接电脑最近更新的对话，所以那边有了新回复也会像本机的对话一样凝练；没连接的电脑不问，问不到的先等 1 分钟，之后每次加倍，最长半小时，都不拖慢本机的对话。从这些对话开的子对话开在同一台电脑上、父对话的文件夹里；那台电脑读不到本机的文件，所以这时不能附带照片、文件或视频，卡片里会说明。在「🔔 N」列表、总览页的「跳转」和「跳回原文」里打开它们，也会在 codexhost Web 里打开那台电脑上的对话。这些对话同样经本机 codexhost 的本机接口读取、在本机凝练，发给模型的内容和本机的对话一样；日志里只写远程主机编号的前 8 位，不写名字。

还修了一处：codexhost Web 和 Codex Desktop 里还没发出的新对话（草稿）不再被当成对话去读。以前插件会读 `draft-19` 这样的编号，codexhost 答复 HTTP 400，日志里留下一行错误。

悬停卡片显示时（鼠标停在对话行上、卡片快要弹出时也一样），Codex Desktop 和 codexhost Web 自己的会话预览不再同时显示，卡片收起后照常显示。codexhost Web 的深色预览可以点击复制，卡片显示时用不了这个功能。

Fixed conversations on other computers getting no mainline in codexhost Web. When codexhost Web is connected to other computers (remote hosts), its sidebar lists their conversations too, but the extension knew only those of this machine: hovering one showed only "Could not load: Extension backend could not complete the call", and none of them was ever summarized. They are recognized now: reading them, summarizing them and opening child conversations from them names the remote host they are on, and the hover card says which computer one is on and whether it is connected (for example "My host · Connected"). The extension asks each connected computer for its recently updated conversations every minute while it is in use and every 10 minutes otherwise, so new replies there are summarized like those of this machine; a computer that is not connected is not asked, and one that cannot be reached waits a minute, then twice as long each time up to half an hour, without slowing down the conversations on this machine. A child conversation of one opens on the same computer, in the parent's folder there; that computer cannot read the files on this one, so no photos, files or videos can go along then, and the card says so. Open conversation in the 🔔 N list, and Go and Go to passage in the overview, open such a conversation on its computer in codexhost Web. These conversations are read through codexhost's local API on this machine and summarized here, and what goes to a model is the same as for a local one; the log names a remote host by the first 8 characters of its id only, never by its name.

Also fixed: new conversations not sent yet (drafts) in codexhost Web and Codex Desktop are no longer read as conversations. The extension used to read ids such as `draft-19`, which codexhost answered with HTTP 400, leaving an error line in the log.

While the hover card shows (and while the pointer rests on a conversation row before it opens), Codex Desktop's and codexhost Web's own preview of the row no longer shows beside it; it works as before once the card is gone. codexhost Web's dark preview can be clicked to copy; that is not available while the card shows.

## 0.10.3

修了 PR 与 Issue 的 🔔 自己消失、或者根本看不到的问题。以前打开（或切换到）提出它的对话就算看过了：可主线胶囊默认关闭，打开对话时看不到任何新动态；同时开着两个停在不同对话上的 Web 页面（codexhost 窗口和浏览器标签页）时，每次轮询都算一次切换，🔔 几秒内就被清掉。现在 🔔 只在你处理它时消失：🔔 或悬停卡片里的新动态显示着时点这个对话的侧栏行，在卡片里点「知道了」，在下面说的列表里点「打开对话」或「知道了」，或在「PR 与 Issue」页签里点「跳转」。后台按窗口分别记每个窗口打开的对话，几个窗口停在不同对话上不再算切换。🔔 现在要等你处理才消失，所以同时挂 🔔 的 PR 和 issue 从最多 10 个放宽到 50 个，免得还没处理的被挤掉。

对话在侧栏里没有看得见的行时（在收起的分组里、滚出了列表或没有列出），它的 🔔 以前画不出来。现在侧栏顶部显示「🔔 N」，N 是这样的新动态有几条，放在不遮住侧栏文字和按钮的地方；点它列出这些新动态（仓库和编号、标题、发生了什么、什么时候、来自哪个对话），每条可以「打开对话」或「知道了」。看得见的行照旧挂自己的 🔔。

有 Codex Desktop 或 codexhost 的窗口开着时，GitHub 通知改为每分钟读一次（原来每 3 分钟），窗口都关掉或隐藏 10 分钟后仍是每 10 分钟一次。README 原来说「最近 10 分钟用过插件界面时」，其实每个开着的窗口都让插件算在用，现在照实写明。

还修了一处：新版 Codex Desktop（在 26.1120 上确认）鼠标停在侧栏对话上时弹出的会话预览换了做法，预览本身是个没有大小的弹层，看得见的部分是里面单独定位的一块。插件认不出它，主线卡片没有让开，被预览盖住了一截。现在新旧两种预览都认得出，卡片照旧排在预览下面或旁边。

Fixed the 🔔 on news about PRs and issues going away by itself, or never showing. Opening (or switching to) the conversation a PR came from used to count as seeing its news, although the capsule is off by default and opening the conversation showed none of it; and with two Web pages open on different conversations (the codexhost window and a browser tab), every poll counted as a switch and cleared the bells within seconds. A 🔔 now goes away only when you act on it: select the conversation's sidebar row while its 🔔 or the news in its hover card shows, select Got it in the card, Open conversation or Got it in the list described below, or Go in the PRs and issues tab. The backend keeps the conversation open in each window apart, so windows on different conversations no longer count as switching. Since a 🔔 now waits for you, up to 50 PRs and issues carry one at a time (it was 10), so that none is pushed out before you get to it.

When a conversation with news had no row in sight in the sidebar (in a collapsed group, scrolled away, or not listed), its 🔔 could not be drawn. Now a 🔔 N at the top of the sidebar counts such news, placed where it covers none of the sidebar's text and buttons; select it to list that news (repository and number, title, what happened and when, the conversation it came from), each with Open conversation and Got it. Rows in sight keep their own 🔔.

GitHub notifications are now read every minute (it was every 3 minutes) while a Codex Desktop or codexhost window is open, and still every 10 minutes once all of them have been closed or hidden for 10 minutes. The README used to say "when its views were used in the last 10 minutes"; in fact every open window keeps the extension in use, and the README now says so.

Also fixed: newer Codex Desktop (seen in 26.1120) builds the conversation preview it shows when the pointer rests on a sidebar row differently: the preview itself is a popover with no size, and what shows is a child placed on its own. The extension did not recognize it, the hover card did not make room, and the preview covered part of the card. Both kinds of preview are recognized now, and the card goes under or beside the preview as before.

## 0.10.2

插件介绍和 README 开头加上一句「有限的注意力，迅速收回。」，末尾加上反馈渠道和 Star 邀请；插件市场列表里的简介也以这句开头。README 写明在 codexhost 0.26.0 上测试过。

修了一处：umask 为 077 时，安装或卸载 Agent 协作会把 `~/.claude/settings.json` 和 `~/.codex/AGENTS.md` 原有的权限收紧成只有自己能读写（比如 644 变成 600）。现在原有文件保持原来的权限；新建的文件仍按 umask。

The extension's details and the README now open with "Your attention is limited; get it back fast." and end with where to send feedback and an invitation to star the repository; the short description in the marketplace list starts with the same line. The README now says the extension is tested on codexhost 0.26.0.

One fix: with a umask of 077, installing or removing the agent integration narrowed the existing permissions of `~/.claude/settings.json` and `~/.codex/AGENTS.md` to owner-only (644 became 600, for example). An existing file now keeps its permissions; a new file still follows the umask.

## 0.10.1

插件介绍配上了图：插件页面和 README 里有侧栏悬停卡片、工作方式图、总览页和收藏回复的截图，图里的示例数据都是虚构的。README 中英文两节各有一套，`npm run screenshots` 可以重新生成。插件本身的功能没有变化。

The extension's details now show pictures: the sidebar hover card, how it works, the overview, and saving a reply; all example data in them is made up. The README carries the same images in Chinese and English, and `npm run screenshots` regenerates them. The extension itself works as before.

## 0.10.0

第一个公开版本。第二大脑记住每个对话在做什么、做到哪一步、哪段回复值得留下。

- 每个对话一条主线：回复结束后，小模型写出标题、标签、里程碑和状态；Agent 边做边记支线任务；你手动改过的保持不动。
- 鼠标停在侧栏的对话上就能看到主线和里程碑，还能从卡片开子对话，附带照片、文件或视频。主线胶囊可选。
- 「第二大脑」页面：对话、收藏、PR 与 Issue 和设置四个页签，可以用线索找对话；有人评审、合并或评论你经手的 PR 或 issue 时提醒你（经 gh，只读）。
- 收藏值得留下的回复，随时跳回原文。
- 可选的 Agent 协作：Claude Code 的一条 hook 和 Codex AGENTS.md 里的一段说明，修改前先给你看具体改动。
- 不能撤销的删除都要连点两次，能撤销的操作点一次。
- 开发中的旧版叫「主线任务」（`mainline`），改名后第一次启动会把它的数据复制过来，见 README。
- 已知限制：悬停卡片只能用鼠标，键盘和触屏都打不开；只在 macOS 上用 codexhost 0.25.1 测试过；后台分不出请求来自本机还是远程的 codexhost Web 会话。完整列表见 README。

The first public release. Second Brain remembers what each conversation is doing, how far it got, and which replies are worth keeping.

- One mainline per conversation: after each reply, a small model writes the title, tags, milestones and status; agents record tasks as they work; what you edit by hand stays.
- Rest the pointer on a conversation in the sidebar to see its mainline and milestones, and open a child conversation from that card, with photos, files or videos attached. The capsule over the conversation is optional.
- The Second Brain page: conversations, saved passages, PRs and issues, and settings, with a search that finds a conversation by a clue; an alert when someone reviews, merges or comments on a PR or issue you worked on (through gh, read only).
- Save the replies worth keeping, and go back to where they were said.
- An optional agent integration: one hook for Claude Code and one section in Codex's AGENTS.md, with the exact change shown first.
- Whatever cannot be undone takes two clicks; whatever can be undone takes one.
- The development version was called Mainline (`mainline`); the first start under the new name copies its data over, see the README.
- Known limits: the hover card opens with a mouse only, neither the keyboard nor a touch screen can open it; tested on macOS with codexhost 0.25.1 only; the backend cannot tell a local request from one of a remote codexhost Web session. The README lists them all.
