<p align="center"><img src="assets/icon.png" width="88" height="88" alt=""></p>

<h1 align="center">Second Brain · 第二大脑</h1>

<p align="center"><b>有限的注意力，迅速收回。</b><br><b>Your attention is limited; get it back fast.</b></p>

<p align="center">
  A <a href="https://github.com/BytePioneer-AI/codex-host">codexhost</a> extension that remembers what each conversation is doing, how far it got, and which replies are worth keeping. Every conversation gets a visible mainline: what it is doing, the milestones it has reached and the task at hand. Rest the pointer on a conversation in the sidebar for a glance at where it is and what comes next; the overview starts with what needs you. A calm terminal look, in four highlight colors, on frosted glass.
</p>

<p align="center"><a href="#english">English</a> · <a href="#中文">中文</a></p>

<p align="center">⭐ 如果这个项目对你有帮助，请给它一个 Star！⭐<br>⭐ If Second Brain is useful to you, please give it a star! ⭐</p>

## 中文

在多个对话之间来回切换，注意力会被削弱：处理一个问题时看到新问题，下意识就在同一个对话里接着做了；一个问题开了好几个对话，最后记不清哪个做到了哪一步；值得留下的回复散在各处，过后也找不回来。第二大脑替你记着：每个对话在做什么、做到哪一步、哪段回复值得留下。每个对话都有一条看得见的主线。外观是安静的终端风：等宽字做结构，一种强调色，细线，四种配色可选，默认是透出壁纸的毛玻璃。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hover-dark-zh.png">
  <img src="docs/images/hover-zh.png" alt="侧栏悬停卡片：鼠标停在侧栏的对话「登录页在手机上错位」上，旁边的卡片最上面是它的主线「解决登录页在窄屏下错位」和一行状态「运行中 · 2/4 · 6 分钟前」，下面是进度条和四行，标签「现在、接着、刚才、请求」是等宽的强调色：现在（处理评审意见，加粗的强调色 · 回复评审并更新截图）、接着、刚才、请求；再下面是 PR #42 的新评论和「知道了」、一个可以开成子对话的引申问题，以及可以在卡片里展开的里程碑、子对话和亮起的「■ PR/Issue」；页脚是「+ 子对话」「↻ 凝练」和标签 #shop-web #修复。卡片是半透明的毛玻璃。另一个对话「升级支付 SDK」的行旁有一个强调色的小方块：它有新动态。">
</picture>

<sub>鼠标停在侧栏的对话上，旁边的卡片一眼说清它到了哪：一个词的状态、进度、现在在做什么、接着做什么、刚达成什么、你最后问了什么；PR 的新动态和引申问题跟在后面，里程碑、子对话和 PR/Issue 点开就在卡片里展开。有新动态的对话行旁有一个小方块。图中是默认的青蓝强调色；对话、PR 和仓库都是虚构的示例。</sub>

![第二大脑怎么工作：1 在对话里工作；2 每轮回复后，模型写下主线：标题、最多两个共用的标签（#shop-web #修复）和里程碑（✓ 已达成、● 当前、○ 计划）；3 在侧栏悬停卡片和总览页里一眼看到，总览页先列出需要你的事。它还记着：引申问题开成的子对话、收藏的回复，以及 PR 与 Issue 的新动态（对话行旁的小方块）。](docs/images/how-it-works-zh.png)

- **一个对话一条主线，由模型凝练。** 主线写这个对话在做什么，并配上最多两个标签：几个对话共用的分面，比如项目或仓库、工作类型，例如「解决登录页在窄屏下错位」#shop-web #修复。每轮回复结束后一两分钟内，插件调用小模型读这个对话，写出标题和标签，并识别里程碑节点：哪些阶段已经达成，现在在哪一阶段，接下来计划做什么；新凝练的里程碑标题写成果，中文不超过 16 个字、英文不超过 8 个词。看出目标已完成或已放下时把对话标为已完成，超过 7 天没动的标为暂停；你手动设过状态或 Agent 正在做一项支线任务时不改状态。默认「跟随对话」：Claude Code 的对话用 Claude Haiku（经你已登录的 Claude Code），Codex 的对话用 Codex。其他 Agent（如 pi、DeepSeek、Grok）的对话默认不发给任何模型；要凝练它们，在设置里为它们选一个模型。找不到 `claude` 或 `codex` 命令时，这次凝练报错，不会改用另一家。你在总览页手动改过的标题、标签和里程碑保持不动，已达成的里程碑不会被撤销。你删掉的主线不会被自动凝练或整理旧对话写回来，除非你再点卡片上的「↻ 凝练」或总览页的「建立主线」，或者 Agent 运行 `mainline new`。卡片、总览页和给 Agent 的上下文只显示和别的对话共用、标题里没有、不是 PR 或 Issue 编号也不是版本号的标签，共用最多的在前，最多两个；你手动设的照常显示。旧数据不改写：以前凝练出的只属于一个对话的标签不再显示，但仍能用来找到这个对话，标签编辑器里也还是完整的列表。
- **里程碑和支线任务。** 主线下面是里程碑，也就是阶段性成果：✓ 已达成、● 当前、○ 计划。两个里程碑之间是具体的支线任务，由对话里的 Agent 边做边记。一条主线最多 30 个里程碑：都已达成、又要开新阶段时，最早达成的一个（先挑你没加过、没改过名的）让出位置，它没做完的支线任务跟到新阶段；手动加第 31 个时会提示已满。

![总览页「第二大脑」的「对话」页签：页头只有找回对话的搜索框；最上面是「需要你」：「订单列表导出 CSV」上一轮失败、「购物车结算加优惠券」等你回答、PR #42 有新评论、PR #45 已合并、一个引申问题；下面按状态（进行中、暂停、已完成、没有主线）和时间（今天、昨天）分组，每行是状态字形、标题、正在做、进度和时长；展开的「更新部署文档」列出已达成、当前和计划中的里程碑，当前里程碑下有支线任务和正在做的事。](docs/images/overview-zh.png)

<sub>总览页的「对话」页签：最上面是「需要你」（上一轮失败、等你回答、PR 与 Issue 的新动态、没处理的引申问题），下面每个对话一行，按时间或项目分组；展开一个对话，可以达成里程碑、加支线任务、处理引申问题。</sub>

- **总览页先列出需要你的事。** 「对话」页签最上面是「需要你」：上一轮失败的对话（✗，codexhost 说这一轮失败了；你自己中断的一轮不算），等你回答的对话（◐），PR 与 Issue 有未看新动态的对话（■），有引申问题没处理的对话（↳），每个一行，写明原因和多久以前，先显示 8 行。上一轮失败的那一行没有「知道了」，对话再跑起来时就消失。下面的列表每个对话一行：状态字形、标题、正在做、已达成/总数、进度条和时长；后台正在凝练的对话（回复之后、整理旧对话时，或者你点的）在这里和悬停卡片上都显示「凝练中」。可以只用键盘：j/k 或方向键移动，Enter 展开，o 打开对话，/ 跳到搜索，Esc 收起；输入框有焦点时这些键不起作用。页头只有搜索框，「第二大脑」这个名字在宿主的页签上。

- **整理旧对话。** 在总览页「设置」里点「整理旧对话：最多把 N 个对话发给模型」，3 秒内再点一次确认（也可以运行 `mainline summarize --all`），插件在后台把旧对话凝练一遍，已按最新内容凝练过的跳过。每次整理里每个对话最多发送一次：发送前记在 `backfill-tried.json`，重启后也不重发，失败的不再重试（整理结束或停止时删掉这个文件）。主线已有 2000 条时，整理不再给没有主线的对话新建主线，这些对话不发送，进度里写明有几个。N 是真正会发给模型的对话数，不含按设置不发送的其他 Agent 的对话，也不含因主线已满不发送的对话。总览页显示进度，随时可以点「停止」：正在进行的那次做完，其余不再发送。关掉自动凝练不影响你开始的整理。
- **侧栏悬停，一眼看清。** 鼠标在侧栏的对话上停 0.4 秒，旁边弹出卡片，不用点开：最上面是标题和一行状态，一个词说明它现在怎样（失败、等你处理、运行中、凝练中、已完成、已暂停、空闲，几种同时成立时只说最要紧的一个），后面是已达成/总数和多久以前；状态下面一行写着「文件夹 shop-web」，是这个对话所在的文件夹，和侧栏的分组一致（「文件夹」和「现在」等标签一样用强调色），所以在「最近」或「置顶」里也能看出它属于哪个文件夹，页脚的标签也不再重复这个文件夹；下面是进度条和四行：现在（当前里程碑和正在做的支线任务）、接着（下一个计划的里程碑）、刚才（最近达成的里程碑）、请求（你最近一次的请求）。标签是等宽的强调色，后面的内容用正文颜色，当前里程碑加粗、用强调色。标题和每一行最多两行；还被截断的一行点一下就在原地展开全文，再点收起，不会出现盖住卡片的提示框。有未看的 PR 与 Issue 新动态时显示最新两条和「知道了」；里程碑、子对话、PR 与 Issue 收在一行里，点哪个就在卡片里原地展开哪个，一次一个；有未看新动态时「PR/Issue N」变成强调色、前面带小方块，展开后那一条写明发生了什么、多久以前，可以点「知道了」。页脚的「+ 子对话」「↻ 凝练」在任何宽度下都不换行，标签用剩下的位置，放不下时整体省略（悬停看完整列表），连六个字符都放不下就不显示。插件在宿主的对话行上只画新动态的小方块，悬停的行上不再显示进度。卡片显示时（鼠标停在对话行上、卡片快要弹出时也一样），Codex Desktop 和 codexhost Web 自己的会话预览不显示，卡片收起后照常显示；codexhost Web 的深色预览可以点击复制，卡片显示时用不了这个功能。
- **可选的主线胶囊。** 默认只在侧栏悬停时显示主线。在设置里打开「对话标题栏也显示主线胶囊」后，标题栏会多一行：状态、标题、正在做和进度，有新动态时前面加「■ N」；切换到进行中的对话时，它自动展开 3 秒。点开是和悬停卡片一样的内容，胶囊里不编辑主线；标题、标签、里程碑和支线任务都在总览页改。
- **强调色和毛玻璃，可以选。** 标签、链接和操作、当前里程碑、运行中的状态和新动态都用同一种强调色，有四种：青蓝（默认）、蓝、墨色、橙棕；墨色用紫色做强调，进度条用墨色。默认打开「毛玻璃背景」：总览页不画自己的底色，用宿主自己的页面背景（宿主设了壁纸时就看得见壁纸）；悬停卡片、主线胶囊和它的弹出卡片、「■ N」和它的列表、「★ 收藏」按钮是半透明的毛玻璃。关掉这项，或系统设置了减少透明度、浏览器不支持毛玻璃时，都用沉稳的实色（浅色是 #f4f4f1 一类的米白，不再是纯白）。两项都在总览页「设置」的「外观」里（四个色块，点一下就生效），也在 codexhost 的插件设置里；改了以后卡片、侧栏的小方块、胶囊、「★ 收藏」和总览页马上跟着变，不用重新加载。浅色和深色仍跟随宿主。

![四种配色下的同一张悬停卡片：上排浅色、下排深色，从左到右是青蓝（默认）、蓝、墨色、橙棕。每张卡片的「运行中」、进度条、标签「现在、接着、刚才、请求」、当前里程碑「处理评审意见」、PR #42 新评论那一条的底色和小方块、亮起的「■ PR/Issue 2」，以及页脚的「+ 子对话」「↻ 凝练」都是这一种强调色；墨色用紫色做强调，进度条是墨色。](docs/images/accents-zh.png)

<sub>同一张卡片的四种配色，上排浅色、下排深色。一种配色里，状态、进度、标签、当前里程碑、新动态和操作都用同一种强调色；在总览页「设置 → 外观」点色块就换。</sub>
- **开子对话。** 在侧栏悬停卡片底部点「+ 子对话」，写一句新问题，再连点两次「开子对话」，就会以当前对话为父对话新开一个对话。可以附带照片、文件或视频：点输入框旁的「+ 附件」，或者把截图粘贴进输入框、把文件拖进卡片，每个文件最大 500 MB，最多 10 个，合计不超过 1 GB。附件的写法和 codexhost 自己附加文件时一样，Claude Code 子对话直接看到图片，视频和其他文件由 Agent 按路径打开。Agent 记下的引申问题也列在卡片里，同样可以开成子对话；也可以让 Agent 运行 `mainline spawn`，已经开过子对话的引申问题会直接给出那个子对话，不再开第二个。子对话的第一条消息先写问题本身，再用一行写背景（父对话的标题和当前阶段），并标明是模型概括、仅供参考。8 秒内等不到 codexhost 答复时，卡片显示「正在打开子对话」，输入的问题和附件先留着；子对话在后台继续打开，开好后出现在本对话下方，卡片随之说明已开好。这期间再点一次不会开第二个。你删掉主线的对话上开子对话，子对话开出来之前什么都不改；开出来后才给这个对话记一条主线挂上链接，它仍算你删掉的主线，模型不凝练它，直到你要求凝练或建立主线。装了侧栏委派树插件时，子对话缩进显示在本对话下面；子对话的主线上标明它来自哪个对话。
- **还没凝练的对话标「未凝练」。** 比如新对话的第一轮还没结束、装插件以前就有且之后没再用过的对话（可用「整理旧对话」一次凝练）、关掉自动凝练以后的对话、当天 200 次自动凝练用完以后的对话、凝练失败后等着重试的对话（30 分钟后重试，之后每次间隔加倍，最长 8 小时；对话有新回复或点「↻ 凝练」时马上重试）、主线已满 2000 条又没有能让出位置的主线时的新对话、你删掉主线的对话、读不出内容的对话，以及按设置不发给模型的其他 Agent 的对话。这时卡片上的标题、标签和起因由对话标题、第一句话、工作区和提到的 PR 拼出来，不调用模型，也不写入文件。开着自动凝练时，对话有新回复后一两分钟内模型会凝练它；也可以在悬停卡片里点「↻ 凝练」。其他 Agent 的对话没有选模型时，点「↻ 凝练」会在卡片里说明是哪项设置。
- **其他电脑上的对话（codexhost Web）。** codexhost Web 连接了其他电脑（远程主机）时，侧栏里那些电脑上的对话也有主线：悬停卡片写明它在哪台电脑上、连接着没有（例如「我的主机 · 已连接」），每轮回复后同样凝练，点「↻ 凝练」、开子对话、收藏、PR 与 Issue 的提醒和跳转都照常。插件在用时每分钟、不用时每 10 分钟问一次每台已连接电脑最近更新的对话；codexhost 说没连接的电脑不问，问不到的先等 1 分钟，之后每次加倍，最长半小时，都不拖慢本机的对话。从这些对话开的子对话开在同一台电脑上、父对话的文件夹里；那台电脑读不到本机的文件，所以这时不能附带照片、文件或视频，卡片里会说明。Codex Desktop 只列本机的对话。
- **用线索找对话。** 输入编号、链接、标签（不再显示的旧标签也算）、关键词、里程碑或当时问的话，都能找到对应的对话并跳过去。
- **PR 与 Issue 的回复提醒。** 插件会扫描 codexhost 的全部对话，记下每个 GitHub PR 和 issue 来自哪个对话、第几轮，以及当时你问的话。别人评审、评论、合并、关闭或重新打开 #42 时，侧栏里提出它的那个对话行旁出现一个小方块（新动态标记），悬停卡片里显示这条新动态、「PR/Issue」亮起，总览页「对话」页签的「需要你」里列出它，「PR 与 Issue」页签的计数带上小方块、它出现在「新动态」分组里。这个对话在侧栏里没有看得见的行时（在收起的分组里、滚出了列表或根本没列出），侧栏顶部显示一个「■ N」，N 是这样的新动态有几条；点它列出这些新动态（仓库和编号、标题、发生了什么、什么时候、来自哪个对话），每条可以「打开对话」或「知道了」。标记只在你处理它时消失：标记或悬停卡片里的新动态显示着时点这个对话的侧栏行，在卡片里点「知道了」，在「■ N」的列表里点「打开对话」或「知道了」，在「需要你」里点「跳转」或「知道了」，或在「PR 与 Issue」页签里点这一条的「跳转」。只是切换到这个对话、从别处打开它，或同时开着几个窗口，都不会让它消失。只有别人评审、发了新评论，或者合并、关闭、重新打开时才提醒：合并、关闭和重新打开谁做的都算（机器人做的也算），合并时顺带的关闭不另算一条；机器人（如 CodeRabbit）的评论和评审、改评论、CI 结果，以及你自己的操作都不提醒。「PR 与 Issue」页签按状态分组：新动态（有时才出现）、进行中、已合并、已关闭、全部，还有状态没确认的才出现的「待确认」，每组写着数量；有新动态时打开就在「新动态」，否则在「进行中」；「全部」里按状态分小标题。可以按最近提到（默认）、最近动态、编号或仓库排序，再点一次当前的排序就反过来（↓↑）；分组和排序记在这台设备上。搜索在所有分组里找，每条都写明状态。每条第一行是编号、标题、类型、状态和「跳转」，第二行是仓库和可以点过去的「来源对话「…」第 N 轮」，下面是「当时的问题」和「说明」，各最多两行，截断的点一下在原地展开。一次列出 100 条，「显示更多」再加 100 条，几百条也不卡。

![总览页的「PR 与 Issue」页签：页签计数前有新动态的小方块；最上面是分组「新动态 2 · 进行中 · 已合并 · 已关闭 · 待确认 · 全部」和排序「最近提到 ↓ · 最近动态 · 编号 · 仓库」；「新动态」里是 PR #42（有新评论）和 PR #45（已合并），每条第一行是编号、标题、类型、状态和「跳转」，第二行是仓库和来源对话、第几轮，下面是「当时的问题」。](docs/images/prs-zh.png)

<sub>「PR 与 Issue」页签：按状态分组、可以排序，有人评审、评论、合并、关闭或重新打开的在「新动态」里；每条写明来自哪个对话的第几轮、当时问了什么，点「跳转」或来源对话回到那个对话。</sub>

- **收藏值得留下的回复。** 选中回复里的一段，点弹出的「★ 收藏」；总览页的「收藏」页签记着每段话的出处，点「跳回原文」就打开那个对话并高亮这段话。详见下面「使用」第 6 步。

![在对话里选中回复的一句话后，codexhost Web 自己的「添加到对话 | 添加批注」浮条旁边出现「★ 收藏」按钮。](docs/images/save-zh.png)

![总览页的「收藏」页签：每段收藏写明来自哪个对话、第几轮、谁说的；第一段带备注，第二段是 Agent 存下的整条回复，按 Markdown 排版；每段都有「跳回原文」。](docs/images/favorites-zh.png)

<sub>上：选中回复里的一段，「★ 收藏」出现在 codexhost Web 自己的浮条旁边。下：总览页的「收藏」页签，Agent 存下的整条回复按 Markdown 排版。</sub>

支持 Codex Desktop，以及 codexhost 自带窗口和 Web。

### 安装

需要支持统一 Host 扩展（`manifestVersion: 2`）的 codexhost，也就是 0.24.0 及以上。在 macOS 上用 codexhost 0.25.1 和 0.26.0 测试过，Windows 和 Linux 未经验证。

- **本地 .zip**：从 [Releases](../../releases) 下载 `second-brain.zip`（也可以运行 `npm ci && npm run package` 自己打包，得到 `dist/second-brain.zip`），在「插件 → 导入插件 → 本地 .zip」选择它，然后启用。
- 用过开发中的旧版「主线任务」的，见下面的「从开发中的旧版「主线任务」升级」。
- 侧栏委派树插件可选。装了它，子对话会缩进显示在父对话下面。

### 使用

1. 打开「第二大脑」页面：Desktop 在「设置 → 插件页面」，Web 在左侧「插件」工作区顶部的标签。
2. 在总览页的「Agent 协作」里点「查看改动」，确认后再安装：
   - Claude Code：在 `~/.claude/settings.json` 的 `hooks.UserPromptSubmit` 里加一条 hook；
   - Codex：在 `~/.codex/AGENTS.md` 末尾加一段带标记的说明，只有一句话。

   修改前会把原文件完整备份到插件数据目录的 `backups/`，卸载时只删这一条 hook 或这一段说明。配置文件读不了时不会当成不存在，总览页用页面的语言说明原因，不安装。这两个文件是软链接（比如放在 dotfiles 仓库里）时，改的是链接指向的文件，链接保持不变；指向的文件写不了时说明它在哪里，什么都不改。装好后：
   - Claude Code 在每个会话的第一条消息时收到本对话主线的全文（主线、里程碑、支线任务和约定）。之后每 30 条消息、超过 12 小时或约定变化时再给一次全文；其间只在标题或状态、进度、当前里程碑、正在做的支线任务或未处理的引申问题数变化时加一行状态，没变化就什么都不加。
   - Codex 在对话的第一条消息时运行一次 `mainline show` 并照做。`show` 第一次打印全文，之后打印一行状态，`mainline show --full` 打印全部。不在 codexhost 里的 Codex 会话，`show` 什么都不打印。
   - 新对话还没有主线时，两边的全文里都会带上同一文件夹的近况，方便接着做：文件夹最上层的接续文件（文件名以「接续」「交接」或 `handoff` 开头的 `.md`、`.txt`，最多 2 个，只给文件名和日期），以及最近的最多 4 个没完成的对话（标题、日期、里程碑进度和编号，先遮掉密钥；第一轮完全相同的分叉副本只算最近动过的那个，不含子对话、归档的对话和其他电脑上的对话）。刚归档的对话要等后台下一次列完整列表（启动时和每 6 小时）才不再列出。有接续文件时，只列比它更新的对话。主文件夹里和 codexhost 给单个对话建的文件夹里不带。文件夹按真实路径认，同名的另一个文件夹不算；读文件夹最多等 1.5 秒，等不到这次就不带。用 codexhost 委派出来的子对话也会收到。不想要时在设置里关掉。
   - Agent 用 `mainline doing`、`task`、`done`、`spinoff`、`link` 记录支线任务、引申问题和 PR 链接。对话还没有主线时，`doing`、`task`、`done "…"`、`spinoff` 以「未凝练」时显示的标题和标签为起点建立主线；你删掉过主线的对话除外，命令会说明是你删的。标题、标签、里程碑和状态由模型凝练；关掉自动凝练时由 Agent 用 `mainline new`、`plan`、`reach` 等维护。
3. 不装 Agent 协作也能用：开着自动凝练时模型会写出主线；也可以在侧栏悬停卡片点「↻ 凝练」，或在总览页「没有主线」页签的对话上点「建立主线」，再手动加里程碑和支线任务。
4. 在总览页「设置」页签选择同一对话出现新问题时 Agent 的做法（需要装好 Agent 协作）：先问我（默认）、只记录不打断、不检查。
5. 要找一个对话时，在总览页顶部的搜索框输入线索：编号、链接、标签或关键词都可以。
6. 收藏重要的话：在对话里选中一段文字，点弹出的「★ 收藏」；或者在聊天里说「收藏上一条回复」（需要装好 Agent 协作），Agent 会存下上一条回复的全文。收藏都在总览页的「收藏」页签里，每次列出 100 条、每条先显示前 600 字，可以搜索（在全文里找）、写备注、复制（复制全文），点「展开全文」看整段，点「跳回原文」会打开那个对话并高亮这段文字。收藏里的引用最多显示 8 层嵌套，更深的按文字显示。
7. 不能撤销的删除都要在 3 秒内连点两次：忽略引申问题，删除支线任务、里程碑、主线或收藏，清理附件，在总览页和卡片里都一样。第一次点击只把按钮变成「再点一次确认」，读屏会读出来。能撤销的操作点一次就生效：设状态（可以「重新打开」）、达成阶段、本对话处理、凝练和重新凝练、把 PR 新动态标为已看。

Agent 使用的命令装在 `~/.codexhost/host-extension-data/second-brain/bin/mainline`，也可以手动运行，`mainline --help` 列出全部子命令。

从 0.2 升级时，旧主线会自动迁移到它的主对话上（Agent 建立它的那个对话，否则最早加入的那个）：已完成的事变成已达成的里程碑，正在做的事照旧，旧版的「支线待办」（先记下、暂不处理的问题）变成引申问题；只是挂在主线上的其他对话不再关联。迁移前的状态文件留作 `state.v1.json`（见下面的文件列表）。

### 从开发中的旧版「主线任务」升级

0.10 以前，插件在开发中叫「主线任务」（id `mainline`）。改名后 codexhost 给它一个新的数据目录：第二大脑第一次启动时，如果新目录还没有数据，就把旧目录 `~/.codexhost/host-extension-data/mainline/` 里的数据和改过的设置复制过来，只复制一次（不复制 `backups/`），旧目录原样保留。之后在 codexhost 里卸载旧版（保留数据），再在「第二大脑 → 设置 → Agent 协作」里，对显示「需要更新」的 Claude Code 和 Codex 点「更新」。旧目录确认无误后可以手动删除，但 0.10 以前开的子对话还从那里读附件。

### 数据与隐私

插件的数据存在本机的 `~/.codexhost/host-extension-data/second-brain/`。插件自己向外发送的只有两类内容：发给模型的对话内容，和读 GitHub 的请求。

**发给模型的对话内容。** 凝练时，插件把对话最近约 40 轮的文字（每轮截断）发给这个对话对应模型的服务商：经你已登录的 Claude Code 发给你的 Claude Code 所用的服务商，或经 Codex 命令行发给你的 Codex 所用的服务商。其他 Agent 的对话只有在设置里为它们选了模型时才发送。发送前先遮掉常见形式的密钥、令牌和密码（如 `sk-…`、`ghp_…`、`AKIA…`、JWT、私钥块、`Bearer …`、链接里的密码、`password=…`），并去掉用户消息前的附件清单。为了让模型沿用已有的标签、不另起一个近似的，凝练时还附上其他对话里共用最多的至多 30 个标签：只取设置里本来就发给同一个模型的那些对话的标签（所以不会有标签发给一个本来收不到它所在对话的服务商），不含 PR、Issue 编号和版本号，同样先遮掉密钥。

- 调用在空的私有目录里进行，不运行你的钩子、插件和 MCP，不在 Claude Code 或 Codex 的历史里留下会话，不带 codexhost 的会话变量。
- Codex 关掉执行命令、读本机文件、看图、浏览器、电脑操作、记忆等功能，关掉网页搜索，支持时加 `--ignore-rules`，沙箱只读；Claude 用 `--tools ""`，支持时用低推理强度。Codex 只有在提示小模型对你的账号不可用时，才换默认模型重试一次。
- 一次 Codex 凝练会带上 Codex 自己约 16–17k 个输入 token 的说明。不想要这部分开销，在设置里改用 Claude Haiku。
- 自动凝练每天最多 200 次，同一对话最多 10 分钟一次，可以在设置里关掉；关掉后排队的自动凝练直接丢掉。凝练失败的对话 30 分钟后自动重试，之后每次间隔加倍，最长 8 小时；对话有新回复或你点「↻ 凝练」时马上重试。失败但已发出的调用照样计入当天次数。每天各模型、各原因（自动、手动、整理旧对话）的调用次数记在 `summary-counts.json`，保留 14 天，所以重启后限额照样算；设置页显示今天的次数。每次调用在 `backend.log` 记一行：模型、原因、对话短编号、耗时、成败，不含对话内容。

**告诉 Agent 的内容。** 装了 Agent 协作时，本对话的主线随你的消息交给这个对话的 Agent，也就到了它所用模型的服务商那里。新对话还没有主线时，还会带上同一文件夹里接续文件的文件名，以及最近对话的标题、里程碑和编号（见上面「怎么用」第 2 步），先遮掉密钥，不带对话内容；这些对话可能是别的 Agent 的。不想让一个文件夹里的 Agent 看到别的对话的标题，在设置里关掉「告诉 Agent 同一文件夹里的接续文件和最近的对话」。

**GitHub。** 开着回复提醒时，插件用你已登录的 `gh` 读 GitHub 通知：有 Codex Desktop 或 codexhost 的窗口开着时每分钟一次，最后一个窗口关掉或隐藏 10 分钟后改为每 10 分钟一次；再有窗口打开时，先等已经排好的那一轮（最多 10 分钟），之后回到每分钟一次。插件在每个开着的窗口里每隔几秒向后台取一次数据，所以只要有一个窗口开着就算在用，不管你有没有碰插件；最小化的窗口和浏览器的后台标签页不取。某个 PR 或 issue 有新通知时，再读它最近的评论、评审和合并情况，判断要不要提醒。每轮另外最多补查 20 个 PR 或 issue 的标题和状态（进行中的 30 分钟查一次，已关闭或合并的一天一次）；你在悬停卡片、「PR 与 Issue」页签、搜索或 `mainline find` 里看到的 PR，上次查询超过一分钟就再查一次（每次最多 6 个；页签里是最新的 6 个）。只读，不会把通知标为已读；可以在设置里关闭。

插件后台还用 codexhost 命令行的本机凭据调用 codexhost 的本机接口：读对话列表、标题、状态、委派关系和对话内容，用来建立 PR 索引、生成草稿和凝练；只有在你确认开子对话时，才调用委派接口新开一个对话。

其他电脑上的对话（codexhost Web 连接的远程主机）也是经本机 codexhost 的本机接口读的（走 codexhost Web 和那台电脑的连接），在本机凝练：凝练时它的文字和本机的对话一样，从本机发给这个对话所设模型的服务商。插件还从这个接口读远程主机的名字和是否连接，只显示在悬停卡片里，不写进文件；数据文件里只记对话在哪台远程主机上（codexhost 的主机编号），日志里只写主机编号的前 8 位，不写名字。

本机保存的文件（JSON 文件都紧凑写入）：

- `state.json`：主线（其他电脑上的对话的主线还记着它所在的远程主机编号）；每个 Claude Code 对话最近一条消息（hook 记录，截断到 300 字，遮掉密钥，14 天不更新就删掉）；你删掉的主线对应哪些对话（最多 2000 个）。删除主线时一并删掉这个对话存的最近一条消息。主线最多保留 2000 条：超出时先删已完成的、再删最旧的，但你手动改过的（标题、标签、状态或里程碑）、还有未完成的支线任务或正在做的主线不会被删。没有能删的，或者新建的这条自己会最先被删时，不新建：自动凝练跳过这个对话，手动凝练和建立主线会说主线已满；开出来的子对话只记下链接。
- `refs.json`：PR 与 Issue 索引和对话记录：对话标题、工作区的文件夹名和真实路径的短摘要值（不存完整路径，摘要值用来分清同名的文件夹）、第一轮对话的短摘要值（用来认出分叉副本）、运行它的 Agent、其他电脑上的对话所在的远程主机编号、对话开头的请求，以及每个 PR 出现那一轮的请求；请求各最多 200 字。codexhost 不再列出的本机对话会被忘掉，除非有 PR 提到它，或它有主线、最近一条消息或收藏。旧版本存下的请求和对话开头，后台启动时补遮一次密钥。
- `github-poll.json`：上次读 GitHub 通知的时间。
- `summary-counts.json`：模型调用次数，见上。
- `backfill-tried.json`：正在进行的整理已经发送过哪些对话，整理结束或停止时删掉。
- `context/`：每个对话给 Agent 看过什么，只存指纹（摘要值）、时间和 Claude 会话编号，不存原文；3 天没用就删掉。
- `favorites.json`：收藏（其他电脑上的对话的收藏还记着它所在的远程主机编号）。
- `attachments/`：开子对话时附带的文件；`attachments/owners.json` 记着每份文件属于哪个子对话。子对话开出后文件就归它，以后还会按路径读，所以不会自动删除；在总览页「设置」里可以查看占用并清理。后台也检查一个子对话的附件合计不超过 1 GB。codexhost 拒绝开子对话或根本连不上时，这次附带的文件马上删掉；请求发出后没等到回答时，文件保留但不记归属，「全部清理」会清掉。上传后没用上的文件一小时后清掉。
- `backups/`：安装或卸载 Agent 协作前 `~/.claude/settings.json` 和 `~/.codex/AGENTS.md` 的完整副本。里面可能有登录凭据，所以只有你能读；每个文件最多留 3 份，超过 30 天的在下次备份时删掉。
- `settings.json`：插件设置，由 codexhost 写入。
- `bin/`：Agent 使用的 `mainline` 命令，后台每次启动时重新放进来。
- `backend.log`（满约 256 KB 换成 `backend.log.1`）：后台日志，记操作、次数和出错原因，不含对话内容，见「报告问题」。
- `state.v1.json`：从 0.2 升级时留下的旧状态完整副本（可能含当时未遮密钥的最近一条消息），不会自动删除。
- `migrated-from-mainline.json`：从开发中的旧版「主线任务」复制数据的时间和复制了什么（只有文件名和个数），有它就不再复制；复制时短暂存在的暂存目录 `.migrating-from-mainline/` 用完即删。
- `<名字>.corrupt-<时间>.json`：读不了的数据文件（`state.json`、`favorites.json`、`refs.json`、`summary-counts.json`、`attachments/owners.json` 和 `context/` 里的记录）在被覆盖之前挪到这里，每个文件最多留 3 份。更新版本的插件写的数据文件既不挪走也不覆盖：读写都会报错，请把插件更新到最新版本。
- `model-runs/`：调用模型时的临时目录，调用结束就删，后台启动时清空。
- 写入时短暂存在的锁目录（`*.lock`，以及更短暂的 `*.lock.guard`），用完即删。锁里记着持有者，持有期间每 0.5 秒刷新；进程中途退出留下的锁，10 秒没刷新、再过 1.5 秒仍没变化时才被接管，一次只有一个等待者接管，持有者只删自己的锁。

### 卸载

1. 先在「第二大脑 → 设置 → Agent 协作」里，对 Claude Code 和 Codex 各点「卸载」，再点「确认修改」。卸载插件本身不会改 `~/.claude/settings.json` 和 `~/.codex/AGENTS.md`，不先卸载的话，那条 hook 和那段说明会留在里面。插件卸载或停用后，它们运行的 `mainline hook` 和 `mainline show` 什么都不说、什么都不记；`mainline` 的其他命令照常读写数据目录。
2. 再在 codexhost 里卸载插件。
3. codexhost（至少到 0.26.0）卸载插件时保留数据目录 `~/.codexhost/host-extension-data/second-brain/`：里面有主线和每个对话最近一条消息（`state.json`）、PR 索引和对话开头的请求（`refs.json`）、收藏、开子对话时附带的文件、Agent 协作改动前的配置备份（`backups/`，可能含登录凭据）、日志和 `mainline` 命令，完整列表见上面。不再需要时，可以手动删掉整个目录。

### 对 codexhost 的负载

- 对话的标题和状态来自一次共用的对话列表（最近更新的 50 个，最多 20 秒一次），不逐个读对话。只有打开着的对话（最多 15 秒一次）、列表说在运行的对话（1 分钟）和页面要显示却不在列表里的对话（5 分钟）才单独读，同时最多读 2 个；读失败后先等 1 分钟，之后每次加倍，最长 15 分钟。Codex Desktop 在前台时，它上报的委派树优先；对话列表仍最多 20 秒读一次，因为委派树把上一轮失败的对话也算作空闲，只有列表说得出来。
- 0.12 起，每次列完整的对话列表之后（启动时和每 6 小时），后台给没完成、又没记过第一轮摘要值的旧对话各读一次第一轮，排在别的事后面，每次隔 0.25 秒；读过的不再读。
- 其他电脑上的对话：每台已连接的远程主机在用时每分钟、不用时每 10 分钟列一次最近更新的 50 个对话，同时问一次 codexhost 有哪些远程主机；没连接的不问，列表失败的先等 1 分钟，之后每次加倍，最长 30 分钟。这些对话单独读时另排一队、一次一个，凝练时最多占用一个凝练位置，所以一台慢的或连不上的电脑不会拖住本机的对话。
- 页面只在看得到的内容变了时才重新拉取全部数据；总览页隐藏时不轮询，「PR 与 Issue」页签显示时才查 PR 的最新状态。
- codexhost 每条答复最多 2 MB，后台每条答复最多 1.5 MB：快照超过 1 MB 时，先截短最近请求，再把最不需要的对话（已完成、最旧的优先）只发提纲（标题、状态、当前里程碑、进度和能显示的标签），总览页展开它时再取全；收藏按页列出，PR 与 Issue 从最新的开始，放不下的写明数目。
- codexhost 给每次调用 10 秒：开子对话、点「↻ 凝练」和开始整理旧对话最多等 8 秒，没做完的在后台继续。插件停止时立即中断对 codexhost 和 `gh` 的请求，1 秒内结束。
- 诊断默认关闭。需要时在 Desktop 或 Web 的开发者控制台里设置 `localStorage["codexhost-mainline:debug"] = "1"`。

### 报告问题

发现问题或有改进想法，欢迎[提交 issue](https://github.com/sduhantao-maker/codexhost-second-brain/issues/new)，每一条我都会认真看，并尽快参考修改。附上下面的日志或诊断记录，能更快找到原因。安全问题请不要开公开的 issue，按 [SECURITY.md](SECURITY.md) 私下报告。

- 后台日志是数据目录里的 `backend.log`（上一份是 `backend.log.1`）。它记后台做了什么：启动（插件版本、Node 版本和平台）、安装或卸载 Agent 协作、每次模型调用（模型、原因、对话短编号、耗时、成败）、GitHub 上有动静的 PR 和 issue（仓库和编号）、读不出的对话的短编号，以及出错原因。不含对话内容；主目录写作 `~`，路径里的用户名写作 `<user>`，但仓库名照写，贴出来之前先看一遍。
- 胶囊、悬停卡片或「★ 收藏」的位置不对，或认不出当前对话时，打开诊断：在 Desktop 或 Web 的开发者控制台里运行 `localStorage["codexhost-mainline:debug"] = "1"`，再重现一次。这个界面会把它看到的页面结构（当前对话短编号、侧栏行数、标题栏和胶囊的位置等）写进 `backend.log`。运行 `localStorage.removeItem("codexhost-mainline:debug")` 关闭。

### 已知限制

- 后台接口分不出请求来自本机还是远程的 codexhost Web 会话：拿到 codexhost Web 会话的人，能做总览页和悬停卡片能做的一切。
- Claude Code 的 hook 也会在继承了 codexhost 对话环境的嵌套 Claude 运行里执行（例如对话里的 Agent 自己运行 `claude`），把那里的消息记成这个对话的最近一条消息。
- Claude Code 压缩上下文后，主线全文要等 30 条消息后的那次刷新、新会话或 12 小时后才会再给。
- 插件请 codexhost 开子对话时最多等 20 秒的答复；这之后才开出来的子对话不会挂到引申问题上，再点一次可能开出第二个。
- 只在 macOS 上测试过，Windows 和 Linux 没有验证。
- Codex Desktop 不列出其他电脑上的对话：在 Desktop 的总览页里点这样的对话的「跳转」打不开，在 codexhost Web 里可以。
- 悬停卡片只能用鼠标打开：键盘打不开，触屏也打不开（触屏没有悬停）。主线胶囊又默认关闭，所以只用键盘或在手机上时，对话里看不到主线；可以在设置里打开主线胶囊（它能用键盘打开），或在「第二大脑」页面查看（总览页可以只用键盘操作）。

## English

Switching between many conversations wears attention thin: a new problem spotted halfway through a task gets handled in the same conversation, and one task spreads over several conversations until nobody remembers which one got where, while the replies worth keeping end up scattered. Second Brain remembers what each conversation is doing, how far it got, and which replies are worth keeping: every conversation gets a visible mainline. It looks like a calm terminal: monospace for structure, one highlight color, hairlines, four color schemes to choose from, and frosted glass that lets the wallpaper show by default.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hover-dark-en.png">
  <img src="docs/images/hover-en.png" alt="The sidebar hover card: with the pointer resting on the conversation “Login bug on phones” in the sidebar, a card beside it starts with its mainline “Fix the login page layout on narrow screens” and one state line, “Running · 2/4 · 6 min ago”, then a progress rail and four rows whose labels Now, Next, Last and Asked are set in monospace in the highlight color: Now (Address the review, bold in the highlight · Reply and update the screenshots), Next, Last and Asked; below them the new comment on PR #42 with Got it, a spin-off that can become a child conversation, and the milestones, child conversations and the lit “■ PR/Issue” that open in the card; the foot has + Child, ↻ Summarize and the tags #shop-web #bugfix. The card is frosted glass. Another conversation, “Payment SDK upgrade”, has a small square in the highlight color beside its row: it has news.">
</picture>

<sub>Rest the pointer on a conversation in the sidebar and the card beside it says where it is at a glance: its state in one word, the progress, what it is doing now, what comes next, the last thing reached and what you asked last; PR news and spin-offs follow, and its milestones, child conversations and PRs open in place in the card. A conversation with news has a small square beside its row. The images show the default highlight, cyan; the conversations, PRs and repository in them are made up.</sub>

![How Second Brain works: 1 you work in a conversation; 2 after each reply, a model writes its mainline: a title, at most two shared tags (#shop-web #bugfix) and milestones (✓ reached, ● current, ○ planned); 3 you see it at a glance in the sidebar hover card and on the overview page, which starts with what needs you. It also keeps track of spin-offs opened as child conversations, saved replies, and news about PRs and issues (a small square beside the conversation's row).](docs/images/how-it-works-en.png)

- **One conversation, one mainline, written by a model.** The mainline says what the conversation is doing, with at most two tags: facets several conversations share, such as the project or repository and the kind of work, for example "Fix the login page layout on narrow screens" #shop-web #bugfix. A minute or two after each reply, a small model reads the conversation, writes the title and tags, and finds the milestones: which stages are reached, which one is in progress, what is planned next; milestone titles of new summaries say the outcome in at most 16 Chinese characters or 8 English words. It also marks a conversation done when its goal looks reached or dropped, and paused after 7 quiet days, except when you set the status by hand or an agent is in the middle of a task. By default the model follows the conversation: Claude Code conversations use Claude Haiku (through your Claude Code login), Codex conversations use Codex. Conversations of other agents (pi, DeepSeek, Grok, …) go to no model by default; choose a model for them in the settings to summarize them. When the `claude` or `codex` command is missing, that summary fails with an error; it never goes to the other provider instead. Titles, tags and milestones you edit in the overview stay, and reached milestones are never undone. A mainline you delete is not brought back by automatic summaries or the backfill, unless you select **↻ Summarize** on the card or **Create mainline** on the overview again, or an agent runs `mainline new`. The card, the overview and the agent's context show only tags that another conversation shares too, that the title does not already say and that are neither a PR or issue number nor a version, the most shared first, two at most; tags you set by hand always show. Nothing old is rewritten: a one-off tag from an earlier summary stops showing, still finds its conversation in a search, and stays in the tag editor's full list.
- **Milestones and tasks.** Under the mainline are milestones, the results of each stage: ✓ reached, ● current, ○ planned. Between two milestones are the concrete tasks, which the agent in the conversation records as it works. A mainline has at most 30 milestones: when all are reached and a new stage begins, the earliest reached one (one you did not add or rename, when there is one) makes room, and its unfinished tasks go on in the new stage; adding a 31st by hand says the mainline is full.

![The Conversations tab of the Second Brain page: the header is only the search box to find a conversation; on top, Needs you: “Export the order list as CSV”, whose last turn failed, “Add coupons to cart checkout”, waiting for your answer, a new comment on PR #42, PR #45 merged and a spin-off; then the conversations by status (Active, Paused, Done, No mainline) and by time (Today, Yesterday), each row with its state glyph, title, what it is doing now, progress and age; “Update the deployment guide” is open, with its reached, current and planned milestones and the tasks of the current one.](docs/images/overview-en.png)

<sub>The overview's Conversations tab: Needs you on top (a failed last turn, a question waiting for you, news on PRs and issues, open spin-offs), then one row per conversation, grouped by time or by project; open one to reach a milestone, add tasks or handle spin-offs.</sub>

- **An overview that starts with what needs you.** On top of the Conversations tab is **Needs you**: conversations whose last turn failed (✗, as codexhost says; a turn you interrupted is no failure), that wait for your answer (◐), that have unseen news on their PRs and issues (■), or that have open spin-offs (↳), one row each with the reason and how long ago, eight at first. A failed turn's row has no **Got it**: it goes once the conversation runs again. Below is one row per conversation: a state glyph, the title, what it is doing now, reached/total, a progress bar and the age; a conversation the backend is summarizing right now (after a reply, in the backfill, or because you asked) says **Summarizing** here and on its hover card. It works from the keyboard: j/k or the arrow keys move, Enter expands, o opens the conversation, / goes to search and Esc collapses; the keys do nothing while a field has the focus. The header is only the search box; the name Second Brain is on the host's tab.

- **Older conversations.** In the overview's **Settings**, select **Summarize older conversations: send up to N to the model** and select it again within 3 seconds to confirm (or run `mainline summarize --all`). The extension then summarizes the older conversations in the background, skipping those already summarized as they are now. One backfill sends each conversation at most once: it is written down in `backfill-tried.json` before it is sent, so a restart sends none again, and one that failed is not retried (the file is deleted when the backfill finishes or stops). Once there are 2,000 mainlines, the backfill gives no conversation a new mainline: those are not sent, and the progress says how many. N is what it will really send to a model; other agents' conversations that the settings keep from models are not counted, nor those left out because the mainlines are full. The overview shows the progress, and **Stop** ends it at any time: a summary in progress finishes, nothing else is sent. Turning automatic summaries off does not stop a backfill you started.
- **A glance from the sidebar.** Rest the pointer on a conversation in the sidebar for 0.4 seconds and a card appears beside it, without opening it: the title and one state line on top, one word for how the conversation is doing (failed, needs you, running, summarizing, done, paused or idle; when several hold, only the one that matters most), then reached/total and how long ago; under it, “Folder shop-web”, the folder the conversation works in, as the sidebar groups it (the label in the highlight, like Now and the others), so a row in Recent or Pinned still says where it belongs, and the footer's tags no longer repeat it; below, a progress rail and four rows: Now (the current milestone and the task in progress), Next (the next planned milestone), Last (the latest milestone reached) and Asked (your latest request). The labels are set in monospace in the highlight color and what they label in the text color, the current milestone in bold in the highlight. The title and each row take two lines at most; a row still cut opens in full in place when selected and closes again, with no tooltip over the card. Unseen news on its PRs and issues shows the two newest pieces with **Got it**; milestones, child conversations and PRs and issues sit in one row and open in place in the card, one at a time; while any of them has unseen news, **PR/Issue N** is in the highlight with a small square before it, and opened, that one says what happened and when, with **Got it**. The foot's **+ Child** and **↻ Summarize** never wrap at any width; the tags take what room is left, cut as a whole when it is short (their list on hover), and leave when not even six characters fit. On the host's own rows the extension draws only the news square; the hovered row no longer shows the progress. While the card shows (and while the pointer rests on the row before it opens), Codex Desktop's and codexhost Web's own preview of the conversation does not show; it works as before once the card is gone. codexhost Web's dark preview can be clicked to copy; that is not available while the card shows.
- **An optional capsule.** By default the mainline shows only on hover in the sidebar. Turn on **Also show the mainline capsule in the conversation header** for one line there: the state, the title, what it is doing now and the progress, with **■ N** in front while there is news; switching to an active conversation opens it for 3 seconds. Selecting it opens the same content as the hover card; nothing is edited in the capsule: titles, tags, milestones and tasks are edited on the overview.
- **A highlight color and frosted glass, as you like.** Labels, links and actions, the current milestone, the running state and news all take one highlight color, one of four: cyan (the default), blue, ink and amber; ink highlights in violet and fills the progress bars in ink. **Frosted background** is on by default: the overview paints no background of its own and takes the host's own page (with its wallpaper, when the host has one), and the hover card, the capsule and its popover, the **■ N** list and the **★ Save** button are translucent frosted glass. Turned off, where the system asks for less transparency, or where the browser cannot blur, everything is calm and solid (in light, an off-white such as #f4f4f1, no longer pure white). Both are under **Look** in the overview's **Settings** (four swatches that apply at once) and in codexhost's settings of the extension; the card, the squares in the sidebar, the capsule, **★ Save** and the overview follow at once, without a reload. Light and dark still follow the host.

![The same hover card in the four color schemes: light on top, dark below; from left to right cyan (the default), blue, ink and amber. In each card, Running, the progress rail, the labels Now, Next, Last and Asked, the current milestone “Address the review”, the tint and square of the new comment on #42, the lit “■ PR/Issue 2” and the foot's + Child and ↻ Summarize all take that one highlight color; ink highlights in violet and fills the progress rail in ink.](docs/images/accents-en.png)

<sub>One card in the four color schemes, light on top and dark below. Within a scheme, the state, the progress, the labels, the current milestone, the news and the actions all take one highlight color; pick a swatch under Settings → Look on the overview to switch.</sub>
- **Child conversations.** At the bottom of the sidebar hover card, select **+ Child**, write the new problem in one line and select **Open child** twice: a new conversation starts under this one. Photos, files and videos can go along: select **+ Files** beside the field, paste a screenshot into it, or drop files on the card (up to 10 files of at most 500 MB each, 1 GB in all). They are named the way codexhost names attached files, so a Claude Code child sees the pictures, and agents open videos and other files from their paths. Spin-offs the agent noted are listed in the card too and open the same way, or the agent runs `mainline spawn`; for a spin-off that has a child already, that child is given back instead of opening a second one. The child's first message is the problem itself, then one line of background (the parent's title and current stage), marked as written by a model and for reference only. When codexhost has not answered within 8 seconds, the card says the child conversation is still opening and keeps what you typed and attached; the child goes on opening in the background, shows up under this conversation once it opens, and the card then says so. Selecting it again meanwhile opens no second child. On a conversation whose mainline you deleted, nothing changes until the child opens; then the conversation gets a mainline to hold the link, still counts as deleted, and no model summarizes it until you ask for a summary or create the mainline. With the sidebar delegation tree extension, child conversations are indented under this one; their mainline names the conversation they came from.
- **"Not summarized" until a model has written the mainline.** For example while a new conversation's first turn runs, for conversations from before the extension that were not used since (**Summarize older conversations** does them at once), after automatic summaries are turned off, once the day's 200 automatic summaries are used up, while a failed summary waits for its next try (after 30 minutes, then twice as long each time up to 8 hours; at once after a new reply or **↻ Summarize**), for a new conversation when there are 2,000 mainlines and none can make room, for a conversation whose mainline you deleted, one that cannot be read, or another agent's conversation the settings keep from models. The card then shows a title, tags and origin taken from its title, first message, workspace and the PRs it mentions. This uses no model and saves nothing. With automatic summaries on, a model summarizes a conversation a minute or two after a new reply; or select **↻ Summarize** in the hover card. For another agent's conversation with no model chosen, **↻ Summarize** says in the card which setting decides.
- **Conversations on other computers (codexhost Web).** When codexhost Web is connected to other computers (remote hosts), their conversations in the sidebar get a mainline too: the hover card says which computer one is on and whether it is connected (for example "My host · Connected"), and it is summarized after each reply, with **↻ Summarize**, child conversations, saved passages, PR and issue alerts and jumping to it working as for a local one. The extension asks each connected computer for its recently updated conversations every minute while it is in use and every 10 minutes otherwise; a computer codexhost says is not connected is not asked, and one that cannot be reached waits a minute, then twice as long each time up to half an hour, without slowing down the conversations on this machine. A child conversation of one opens on the same computer, in the parent's folder there; that computer cannot read the files on this one, so no photos, files or videos can go along then, and the card says so. Codex Desktop lists only the conversations of this machine.
- **Find a conversation by any clue.** A number, link, tag (one no longer shown too), words, milestone or what you asked there finds the conversation and takes you to it.
- **Replies to your PRs and issues.** The extension reads every codexhost conversation and records which conversation and turn each GitHub PR and issue came from, and what you asked there. When someone else reviews, comments on, merges, closes or reopens #42, a small square (the news marker) shows beside the sidebar row of the conversation it came from, its hover card shows the news and lights up **PR/Issue**, it is listed under **Needs you** on the overview's Conversations tab, and the **PRs and issues** tab's count gets the square while it shows under **News**. When that conversation has no row in sight in the sidebar (in a collapsed group, scrolled away, or not listed at all), a **■ N** at the top of the sidebar counts such news instead; select it to list that news (repository and number, title, what happened and when, the conversation it came from), each with **Open conversation** and **Got it**. The marker goes away only when you act on it: select the conversation's sidebar row while its marker or the news in its hover card shows, select **Got it** in the card, **Open conversation** or **Got it** in the ■ N list, **Go** or **Got it** under **Needs you**, or **Go** on it in the **PRs and issues** tab. Switching to the conversation, opening it some other way, or having several windows open leaves it. Only a review or a new comment by someone else, or a merge, a close or a reopening, raises it: a merge, a close or a reopening counts whoever did it, a bot too, and the close a merge makes is not a second piece; comments and reviews by bots such as CodeRabbit, edited comments, CI results and your own actions do not. The **PRs and issues** tab sorts them into groups with their counts: News (while there is any), Open, Merged, Closed, All, and Unconfirmed while some have no state yet; it opens on News when there is any, else on Open, and All has a small heading per state. They can be ordered by last mention (the default), last activity, number or repository; selecting the active order again turns it around (↓ ↑); the group and the order are kept on this device. A search looks in every group and says each hit's state. Each item's first line has its number, title, kind, state and **Go**; the second its repository and the conversation and turn it came from, which takes you there; then what was asked and its note, two lines each at most, a cut one opening in place. A hundred are listed at a time, **Show more** adds a hundred: hundreds stay quick.

![The PRs and issues tab of the overview: the tab's count has the news square; on top the groups “News 2 · Open · Merged · Closed · Unconfirmed · All” and the orders “Last mentioned ↓ · Last activity · Number · Repository”; under News, PR #42 (new comment) and PR #45 (merged), each with its number, title, kind, state and Go, then its repository and the conversation and turn it came from, then what was asked then.](docs/images/prs-en.png)

<sub>The PRs and issues tab: grouped by state and ordered as you choose; those reviewed, commented on, merged, closed or reopened show under News, each with the conversation and turn it came from and what you asked there; Go, or the conversation's name, takes you back there.</sub>

- **Keep the replies worth keeping.** Select a passage of a reply and click the **★ Save** button that appears; the overview's **Favorites** tab keeps each passage with where it came from, and **Go to passage** opens that conversation with the passage highlighted. See step 6 under **Use**.

![A sentence of a reply selected in a conversation: the ★ Save button shows up beside codexhost Web's own “Add to chat | Add comment” bar.](docs/images/save-en.png)

![The Favorites tab of the overview: each saved passage says which conversation, turn and speaker it came from; the first has a note, the second is a whole reply the agent saved, laid out from its Markdown; each has Go to passage.](docs/images/favorites-en.png)

<sub>Above: select a passage of a reply, and ★ Save shows up beside codexhost Web's own bar. Below: the overview's Favorites tab, where a whole reply saved by the agent is laid out from its Markdown.</sub>

Works in Codex Desktop and in codexhost's own window and Web.

### Install

Requires a codexhost with unified Host extensions (`manifestVersion: 2`), that is 0.24.0 or later. Tested on macOS with codexhost 0.25.1 and 0.26.0; Windows and Linux are untested. Download `second-brain.zip` from [Releases](../../releases) (or run `npm ci && npm run package` to build `dist/second-brain.zip`), then choose **Plugins → Import plugin → Local .zip** with it and turn it on. If you used the development version "Mainline", see **Upgrading from the development version "Mainline"** below. The sidebar delegation tree extension is optional; with it, child conversations are indented under their parent.

### Use

1. Open **Second Brain**: on Desktop under **Settings → Plugin pages**, on Web as a tab of the **Plugins** workspace.
2. Under **Agent integration**, select **Show change** and then install. Claude Code gets one hook in `~/.claude/settings.json`; Codex gets one marked section of one sentence in `~/.codex/AGENTS.md`. The original file is copied in full to `backups/` in the extension's data folder first, and removing the integration deletes only that hook or section. A settings file that cannot be read is not taken for a missing one: the overview says why, in its language, and nothing is installed. When either file is a symbolic link (kept in a dotfiles repository, say), the file it points to is changed and the link stays; when that file cannot be written, the overview says where it is and nothing changes. Once installed:
   - Claude Code gets the full text of the conversation's mainline (mainline, milestones, tasks and rules) with the first message of each Claude session, and again after 30 messages, after 12 hours, or when the rules change. In between it gets one status line, only when the title or status, the progress, the current milestone, the task in progress or the number of open spin-offs changed; otherwise nothing.
   - Codex runs `mainline show` once at the first message of a conversation and follows it. `show` prints the full text the first time and a status line after that; `mainline show --full` prints everything. In a Codex session outside codexhost, `show` prints nothing.
   - While a new conversation has no mainline, both full texts also say what lies in the same folder, so that work can be picked up: the hand-off notes at its top (`.md` or `.txt` files whose names start with `handoff`, 接续 or 交接; 2 at most, only their names and dates) and the latest 4 unfinished conversations at most (title, date, milestone progress and id, secrets masked first; of forks whose first turn is the same only the one that moved last counts, and child conversations, archived ones and those on other computers are left out). A conversation you have just archived drops out with the next full list of the backend (at the start and every 6 hours). With a hand-off note, only conversations newer than it are listed. Nothing is said in your home folder or in a folder codexhost made for a single conversation. Folders are told apart by their real path, so another folder of the same name does not count; reading the folder may take 1.5 seconds at most, or nothing is said this time. Conversations started through codexhost's delegation get it too. Turn it off in the settings if you do not want it.
   - Agents record tasks, spin-offs and PR links with `mainline doing`, `task`, `done`, `spinoff` and `link`. In a conversation without a mainline, `doing`, `task`, `done "…"` and `spinoff` start one from the title and tags shown while it is "Not summarized", except where you deleted the mainline: then the command says you did. The model writes the title, tags, milestones and status; with automatic summaries off, agents keep them with `mainline new`, `plan`, `reach` and the like.
3. Without the integration: with automatic summaries on, a model writes the mainlines; you can also select **↻ Summarize** in the hover card, or **Create mainline** on a conversation in the overview's **No mainline** tab, and add milestones and tasks yourself.
4. In the overview's **Settings** tab, choose what agents do when a new problem shows up in the same conversation (with the agent integration installed): ask first (default), note it and keep going, or do not check.
5. To find a conversation, type a clue in the search box at the top of the overview: a number, link, tag or words.
6. To keep something important, select text in a conversation and click the **★ Save** button that appears, or say "save the last reply" in the chat (with the agent integration installed) and the agent saves the whole previous reply. Saved passages are in the overview's **Favorites** tab, 100 at a time with the first 600 characters of each: search them (the whole text is searched), add notes, copy them (the whole text is copied), select **Show all** to read one in full, or select **Go to passage** to open the conversation with the passage highlighted. Quotes nest at most 8 deep there; deeper ones read as text.
7. Whatever cannot be undone takes two clicks within 3 seconds: dismissing a spin-off, deleting a task, a milestone, a mainline or a saved passage, and clearing attachments, in the overview and on the card alike. The first click only turns the button into **Click again to confirm**, and screen readers hear it. What can be undone takes one click: setting a status (undone with **Reopen**), reaching a stage, handling a spin-off here, **↻ Summarize** and **Summarize again**, marking PR news seen.

The command agents run is installed at `~/.codexhost/host-extension-data/second-brain/bin/mainline`; `mainline --help` lists its subcommands.

Upgrading from 0.2 moves each old mainline to its main conversation (the one an agent put on it, else the first to join): done items become reached milestones, the task in progress stays, and parked items (problems noted for later) become spin-offs. Conversations that were only attached to a mainline are no longer linked to it. The state file from before is kept as `state.v1.json` (see the files below).

### Upgrading from the development version "Mainline"

Before 0.10, while it was being developed, the extension was called Mainline (id `mainline`). With the new name codexhost gives it a new data folder: at its first start, if that folder has no data yet, Second Brain copies the data and the changed settings of the old folder `~/.codexhost/host-extension-data/mainline/` over, once (not `backups/`), and leaves the old folder as it was. Then uninstall Mainline in codexhost, keeping its data, and select **Update** for Claude Code and Codex where **Second Brain → Settings → Agent integration** says **Needs update**. You may delete the old folder by hand once everything looks right, but child conversations opened before 0.10 still read their attachments from it.

### Data and privacy

The extension keeps its data in `~/.codexhost/host-extension-data/second-brain/` on this machine. The extension itself sends out only two kinds of content: conversation text for the summaries, and requests to GitHub.

**Conversation text sent to a model.** For a summary, the extension sends the text of the latest 40 or so turns (each cut short) to the provider of the model set for that conversation: through your Claude Code login to the provider your Claude Code uses, or through the Codex command line to the provider your Codex uses. Other agents' conversations are sent only if you choose a model for them in the settings. Before anything is sent, secrets of common shapes are masked (such as `sk-…`, `ghp_…`, `AKIA…`, JSON Web Tokens, private key blocks, `Bearer …`, passwords in links, `password=…`), and the list of attached files before a user message is left out. So that the model reuses a tag instead of inventing a near-duplicate, a summary also carries up to 30 of the most shared tags of other conversations: only of conversations the settings send to the same model anyway (so no tag goes to a provider that does not already get its conversation), without PR or issue numbers and versions, and masked the same way.

- Each call runs in an empty private folder, with none of your hooks, plugins or MCP servers and none of codexhost's session variables, and leaves no session in Claude Code's or Codex's history.
- Codex runs with running commands, reading local files, viewing images, the browser, computer use, memories and similar features turned off, web search disabled, `--ignore-rules` where Codex supports it, and a read-only sandbox. Claude runs with `--tools ""` and low effort where supported. Only when Codex reports the small model as not available to your account is the call tried once more with Codex's default model.
- A Codex summary carries about 16–17k input tokens of Codex's own instructions per call. To avoid that cost, choose Claude Haiku in the settings.
- Automatic summaries run at most 200 times a day and at most every 10 minutes per conversation; turn them off in the settings, which also drops the automatic ones waiting. A summary that failed is tried again after 30 minutes, then twice as long each time up to 8 hours; at once after a new reply or when you select **↻ Summarize**. Failed calls that were sent count for the day like any other. Each day's calls by model and reason (automatic, asked for, backfill) are counted in `summary-counts.json` for 14 days, so the daily limit holds across restarts; the settings tab shows today's counts. Each call writes one line to `backend.log`: model, reason, short conversation id, time taken and outcome, no conversation text.

**What agents are told.** With the agent integration installed, a conversation's mainline goes to its agent with your message, and so to the provider of the model that agent uses. While a new conversation has no mainline, this includes the names of the hand-off notes in the same folder and the titles, milestones and ids of the latest conversations there (step 2 of the instructions above), secrets masked first and without their text; some of these may be conversations of another agent. If agents in a folder should not see the titles of other conversations, turn off "Tell the agent of a new conversation about hand-off notes and the latest conversations in the same folder" in the settings.

**GitHub.** With reply alerts on, the extension reads GitHub notifications through your `gh` login: every minute while a Codex Desktop or codexhost window is open, and every 10 minutes once the last one has been closed or hidden for 10 minutes; when a window opens again, the round already set (at most 10 minutes away) comes first, then every minute again. The extension in each open window asks its backend for data every few seconds, so one open window is enough, whether or not you touch the extension; a minimized window or a background browser tab does not ask. When a PR or issue has a new notification, it reads that one's latest comments, reviews and merge to decide whether it rings. Each round it also fills in the title and state of up to 20 PRs and issues (open ones every 30 minutes, closed or merged ones once a day), and a PR you see in a hover card, the **PRs and issues** tab, a search or `mainline find` is looked up again when its last lookup is over a minute old (at most 6 at a time; in the tab the 6 newest). All of this is read only and never marks notifications as read; turn it off in the settings.

The backend also calls codexhost's local API with the local credential of codexhost's own command line: it reads the conversation list, titles, states, delegation links and conversation text to build the PR index, the drafts and the summaries, and it starts a conversation through the delegation API only when you confirm a child conversation.

Conversations on other computers (the remote hosts codexhost Web is connected to) are read through codexhost's local API on this machine too (over codexhost Web's connection to that computer) and summarized on this machine: for a summary, such a conversation's text goes from this machine to the provider of the model set for it, exactly like a local one's. The extension also reads each remote host's name and whether it is connected from that API, shows them only in the hover card and saves them nowhere; the data files record only which remote host a conversation is on (codexhost's host id), and the log names a remote host by the first 8 characters of its id only, never by its name.

Files kept on this machine (the JSON files are written compactly):

- `state.json`: the mainlines (that of a conversation on another computer also names the remote host it is on); the latest message of each Claude Code conversation (recorded by the hook, cut to 300 characters, secrets masked, dropped after 14 days without an update); and which conversations' mainlines you deleted (at most 2000). Deleting a mainline also deletes that conversation's stored latest message. At most 2,000 mainlines are kept: past that, finished ones go first, then the oldest, but never one you edited by hand (its title, tags, status or milestones) or one with a task unfinished or in progress. When none can go, or the new one would itself be the first to go, no new mainline is made: automatic summaries leave that conversation out, **↻ Summarize** and **Create mainline** say the mainlines are full, and a child conversation that opened only gets its link recorded.
- `refs.json`: the PR and issue index and what it knows of each conversation: its title, the name of its working folder and a short digest of its real path (not the path itself; it tells folders of one name apart), a short digest of its first turn (it tells forks), the agent that runs it, the remote host it is on when it is on another computer, its first request, and the request of each turn a PR came up in; each request at most 200 characters. Conversations of this machine codexhost no longer lists are forgotten, unless a PR names them or they have a mainline, a latest message or a saved passage. Requests and first requests stored by earlier versions are masked once when the backend starts.
- `github-poll.json`: when GitHub notifications were last read.
- `summary-counts.json`: the model calls, see above.
- `backfill-tried.json`: the conversations the backfill under way has sent; deleted when it finishes or stops.
- `context/`: what each conversation's agent has been shown, as fingerprints, times and the Claude session id only, no text; deleted after 3 days unused.
- `favorites.json`: saved passages (one from a conversation on another computer also names the remote host it is on).
- `attachments/`: files sent along with child conversations; `attachments/owners.json` records which child each one went with. Once the child exists the files are its own, and it may read them again later from their paths, so they are not deleted automatically; the overview's settings show how much they take and clear them. The backend too keeps the files of one child to 1 GB. When codexhost refuses the child or cannot be reached, the files sent with it are deleted at once; when the request went out but no answer came, they are kept with no owner on record, and **Clear all** clears them. Uploads no child used are cleared after an hour.
- `backups/`: full copies of `~/.claude/settings.json` and `~/.codex/AGENTS.md` made before the integration is installed or removed. They can hold credentials, so only you can read them; at most 3 are kept per file, and any older than 30 days are deleted when the next backup is made.
- `settings.json`: the extension's settings, written by codexhost.
- `bin/`: the `mainline` command agents run, put there again each time the backend starts.
- `backend.log` (moved to `backend.log.1` at about 256 KB): the backend's log of what it did, counts and why something failed, no conversation text; see **Reporting a problem**.
- `state.v1.json`: a full copy of the state as 0.2 left it when you upgraded (it may hold a latest message from then with secrets unmasked); never deleted automatically.
- `migrated-from-mainline.json`: when the data of the development version Mainline was copied over and what was copied (file names and counts only); with it there, nothing is copied again. The staging folder `.migrating-from-mainline/` exists only while the copy is made.
- `<name>.corrupt-<time>.json`: a data file that could not be read (`state.json`, `favorites.json`, `refs.json`, `summary-counts.json`, `attachments/owners.json` or a record in `context/`), moved aside before it is replaced; the newest 3 are kept per file. A data file a newer version of the extension wrote is neither moved nor replaced: reading and writing it fail with a note to update the extension.
- `model-runs/`: temporary folders of model calls, deleted when a call ends and cleared when the backend starts.
- Lock folders (`*.lock`, and the briefer `*.lock.guard`) that exist only while a file is written. A lock names its holder, which refreshes it every 0.5 seconds; one left by a process that died is taken over once it has gone 10 seconds without a refresh and then 1.5 seconds unchanged, by one waiter at a time, and a holder only ever removes its own lock.

### Uninstall

1. First, in **Second Brain → Settings → Agent integration**, select **Remove** for Claude Code and for Codex, then **Apply**. Uninstalling the extension does not touch `~/.claude/settings.json` or `~/.codex/AGENTS.md`: without this step the hook and the section stay there. Once the extension is uninstalled or turned off, the `mainline hook` and `mainline show` they run say and record nothing; the other `mainline` commands still read and write the data folder.
2. Then uninstall the extension in codexhost.
3. codexhost (up to 0.26.0 at least) keeps the data folder `~/.codexhost/host-extension-data/second-brain/` when it uninstalls the extension. It holds the mainlines and each conversation's latest message (`state.json`), the PR index with the first requests of conversations (`refs.json`), the saved passages, the files sent along with child conversations, the copies of your configuration made before the integration changed it (`backups/`, which can hold credentials), the log and the `mainline` command; the full list is above. Delete the folder by hand when you no longer need it.

### Load on codexhost

- Conversation titles and states come from one shared list of the 50 most recently updated conversations, asked for at most every 20 seconds, instead of reading each conversation. Only the conversation open on screen (at most every 15 seconds), conversations the list says are running (every minute) and conversations a page shows that are not on the list (every 5 minutes) are read on their own, two at a time; a read that fails waits a minute, then twice as long each time, up to 15 minutes. While Codex Desktop is in front, the delegation tree it reports comes first; the list is still read at most every 20 seconds, since the tree counts a conversation whose last turn failed as idle and only the list tells.
- Since 0.12, after each full list of conversations (at the start and every 6 hours) the backend reads the first turn of each unfinished older conversation whose digest it does not have, once, after everything else and 0.25 seconds apart.
- Conversations on other computers: each connected remote host's 50 most recently updated conversations are listed every minute while the extension is in use and every 10 minutes otherwise, with one question to codexhost about which remote hosts there are; a host that is not connected is not asked, and one whose list failed waits a minute, then twice as long each time, up to 30 minutes. Such conversations are read on their own in a queue of their own, one at a time, and take at most one of the summary slots, so a slow computer, or one that cannot be reached, never holds up the conversations of this machine.
- Pages load all their data again only when something they show changed; the overview does not poll while hidden, and looks up PR states only while the **PRs and issues** tab is on screen.
- codexhost takes at most 2 MB per answer, and the backend's answers stay at 1.5 MB at most: past 1 MB, a snapshot cuts the latest requests short, then sends the conversations needed least (finished, then the oldest) as outlines (title, status, current milestone, progress and the tags that can show), and the overview reads one in full when it is opened; saved passages come a page at a time, and PRs and issues newest first, saying how many did not fit.
- codexhost gives each call 10 seconds: opening a child conversation, **↻ Summarize** and starting the backfill wait at most 8 seconds, and what is not done goes on in the background. When the extension stops, every request to codexhost and `gh` under way is cut off, and it ends within a second.
- Diagnostics are off. To turn them on, set `localStorage["codexhost-mainline:debug"] = "1"` in the developer console of Desktop or Web.

### Reporting a problem

Found a bug or have an idea? [Open an issue](https://github.com/sduhantao-maker/codexhost-second-brain/issues/new). I read every one and act on it as soon as I can. The log and the diagnostics below help find the cause faster. Please report security problems privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

- The backend's log is `backend.log` in the data folder (the one before is `backend.log.1`). It records what the backend did: starting (with the extension's version, Node's version and the platform), installing or removing the integration, each model call (model, reason, short conversation id, time taken and outcome), the PRs and issues with GitHub activity (repository and number), the short ids of conversations it could not read, and why something failed. It holds no conversation text; your home folder is written as `~` and your user name in a path as `<user>`, but repository names are written as they are, so read it through before you post it.
- When the capsule, the hover card or the **★ Save** button sits in the wrong place, or the open conversation is not recognized, turn diagnostics on: run `localStorage["codexhost-mainline:debug"] = "1"` in the developer console of Desktop or Web, then make it happen again. That surface then writes what it sees of the page (the open conversation's short id, how many sidebar rows, where the header and the capsule are, and the like) to `backend.log`. Run `localStorage.removeItem("codexhost-mainline:debug")` to turn it off.

### Known limits

- Backend requests do not tell a remote codexhost Web session from a local one: anyone holding a codexhost Web session can do what the overview and the hover card can.
- The Claude Code hook also runs in nested Claude runs that inherit a codexhost conversation's environment (for example when an agent in the conversation runs `claude` itself), and records their messages as that conversation's latest message.
- After Claude Code compacts the context, the full mainline text comes back only with the refresh after 30 messages, a new session, or after 12 hours.
- The extension waits at most 20 seconds for codexhost to answer a request for a child conversation; a child that opens after that is not linked to its spin-off, and selecting it again may open a second one.
- Tested on macOS only; Windows and Linux are not verified.
- Codex Desktop does not list conversations on other computers: **Go** on such a conversation in Desktop's overview does not open it; in codexhost Web it does.
- The hover card opens with a mouse only: the keyboard cannot open it, and neither can a touch screen, which has no hover. With the capsule off by default, someone on the keyboard alone or on a phone sees nothing of the mainline in a conversation; turn the capsule on in the settings (it opens from the keyboard), or use the Second Brain page, which works from the keyboard.

## Develop

```sh
npm ci
npm run check        # type check, tests and build
npm run package      # dist/second-brain.zip
npm run screenshots  # the README images in docs/images (needs Google Chrome)
```

The built entries (`desktop.js`, `web/`, `page/`, `backend/`, `bin/`) are committed so codexhost can install straight from the repository (GitHub's source archive of a branch) as well as from `dist/second-brain.zip`, which also carries the license texts (`LICENSE` and `COPYING.txt`). codexhost takes only some file names in a package (a known suffix such as `.js`, `.md` or `.txt`, or names such as `LICENSE`) and refuses the whole package for any other; `test/package.test.ts` checks the zip and every file git tracks against codexhost's rules. The test run sets `MAINLINE_NO_MODEL=1`, which refuses every model call before any tool is looked for or started, and counts none; it is a switch for tests and development runs and does not reach the installed backend, which codexhost starts without your environment. What changed in each version is in [CHANGELOG.md](CHANGELOG.md). See [CONTRIBUTING.md](CONTRIBUTING.md) and, for security problems, [SECURITY.md](SECURITY.md).

The images in this README are drawn by `npm run screenshots` in headless Google Chrome from the extension's own interface code (the overview page, the hover card and the ★ Save button), fed with made-up demo data; only the codexhost window around them is a plain mock (`scripts/screenshots/`). The diagrams are the SVG files beside them in `docs/images/`.

## License

[LGPL-3.0-only](LICENSE), the same as codexhost. The LGPL-3.0 is a set of additional permissions on top of the GNU GPL-3.0, whose full text is in [COPYING.txt](COPYING.txt); the package carries both.

本插件以 [LGPL-3.0-only](LICENSE) 授权，与 codexhost 相同。LGPL-3.0 是在 GNU GPL-3.0 之上附加的许可，GPL-3.0 的全文在 [COPYING.txt](COPYING.txt)；两个文件都随安装包发布。
