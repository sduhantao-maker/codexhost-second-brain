/** Words of the sidebar hover card, in Chinese and English. Kept apart from src/ui/i18n.ts on purpose. */
import type { AttachmentKind } from "../../core/attachments.js";
import type { HostState } from "../../core/hosts.js";
import { localeOf, type Locale, type ThreadStatus } from "../../core/model.js";
import type { RefKind, RefState } from "../../core/refs.js";

/**
 * The one state the card's meta line names: a conversation's mainline status and its thread's run
 * state merged into the one that matters most, in this order (see cardState in card.ts). `error` is
 * not one of them: the card could not read the conversation at all.
 */
export type CardState = "failed" | "waiting" | "running" | "summarizing" | "done" | "paused" | "idle" | "error";

export interface HoverStrings {
  locale: Locale;
  /** No mainline yet: a model has not summarized this conversation. */
  draft: string;
  /** The merged state, one word each. */
  state: Record<CardState, string>;
  live: Record<ThreadStatus, string>;
  /** Labels of the glance, in the monospace column. */
  now: string;
  next: string;
  last: string;
  asked: string;
  /** What started a draft. */
  origin: string;
  /** The conversation a child came from, and one linked to this one. */
  from: string;
  related: string;
  /** Names the title when it is cut and opens in full. */
  titleLabel: string;
  /**
   * The name of a line cut after two lines, as the button that shows it in full (or cuts it again):
   * its label, its whole text and what selecting it does.
   */
  clipName(label: string, text: string, open: boolean): string;
  /** "PR/Issue N" lit: some of them have news not seen yet, said in words. */
  hasNews: string;
  milestones: string;
  noMilestones: string;
  doing: string;
  /** A task a child conversation carries. */
  inChild(title: string): string;
  earlierMilestones(count: number): string;
  earlierTasks(count: number): string;
  /** When a milestone was reached, for its tooltip. */
  reachedAt(date: string): string;
  /** The progress in words, for the tooltip of "2/4". */
  progress(done: number, total: number): string;
  /** The children's section with its count, and the word for the disclosure row. */
  children(count: number): string;
  childrenShort: string;
  moreChildren(count: number): string;
  refs: string;
  /** The PRs and issues in the disclosure row, where room is short. */
  refsShort: string;
  moreRefs(count: number): string;
  kind: Record<RefKind, string>;
  refState: Record<RefState | "unknown", string>;
  loading: string;
  failed(message: string): string;
  noThread: string;
  badResponse: string;
  /** Any failure the backend does not name by a code: said in words, the raw cause in a tooltip. */
  unknownError: string;
  open(title: string): string;
  /** Problems noted while working, not opened yet. */
  spinoffs: string;
  spawnChild: string;
  /** A spin-off handled in this conversation after all, or dropped (two clicks). */
  keepHere: string;
  dismiss: string;
  newChild: string;
  newChildHint: string;
  confirm: string;
  cancel: string;
  spawning: string;
  spawned(title: string): string;
  spawnFailed(message: string): string;
  /** codexhost has not answered in time: the child may still open, and shows up once it does. */
  spawnPending: string;
  /** Said when the button waits for its confirming second click. */
  armed(label: string): string;
  openIt: string;
  /** A change to a spin-off that did not go through. */
  changeFailed(message: string): string;
  /** GitHub news about the PRs and issues this conversation started. */
  news: string;
  /** The news band shows the two newest: this many more are behind "+N". */
  moreNews(count: number): string;
  reason(reason: string): string;
  seen: string;
  /** The name and the tooltip of "■ N" at the top of the sidebar: news whose conversation has no row in sight. */
  summary(count: number): string;
  /** In its list: opens the conversation a piece of news came from. */
  openConversation: string;
  /** In its list: the conversation a piece of news came from, and the turn. */
  fromConversation(title: string, turn: number): string;
  /** A model wrote this mainline. */
  summarized(time: string): string;
  /** "↻ 凝练" in the footer; its tooltip says which it does. */
  summarize: string;
  resummarize: string;
  /** The same on a conversation no model has summarized yet. */
  summarizeNow: string;
  summarizing: string;
  /** A summary refused: the conversation is another agent's, and no model is set for those. */
  noSummarizer: string;
  /** Files sent along with a new child conversation. */
  attach: string;
  attachShort: string;
  /** What a file is, in place of an icon. */
  fileKind: Record<AttachmentKind, string>;
  detach(name: string): string;
  uploading(percent: number): string;
  dropHere: string;
  tooLarge(name: string, limit: string): string;
  tooMany(count: number): string;
  tooMuch(limit: string): string;
  /** The computer a conversation on another computer runs on: its name and how it is doing, as codexhost's own preview says it. */
  host(name: string | undefined, state: HostState): string;
  /** The folder line's label, in the highlight like the glance labels. */
  folderLabel: string;
  /** The tooltip of the folder line: the folder the conversation works in. */
  folder(name: string): string;
  /** Why no files go along with a child of a conversation on another computer. */
  remoteFiles: string;
  /** "8 分钟前" for the meta line and tooltips. */
  time(at: number, now: number): string;
  /** "8m" beside a milestone or a piece of news. */
  ago(at: number, now: number): string;
  date(at: number): string;
}

/** codexhost's own words for how a paired computer is doing. */
const HOST_STATES_ZH: Record<HostState, string> = { connected: "已连接", connecting: "连接中", "auth-error": "认证失败", offline: "离线", disabled: "已停用", unknown: "状态未知" };
const HOST_STATES_EN: Record<HostState, string> = { connected: "Connected", connecting: "Connecting", "auth-error": "Auth error", offline: "Offline", disabled: "Disabled", unknown: "State unknown" };

const REASONS_ZH: Record<string, string> = {
  comment: "有新评论",
  review: "有新评审",
  approved: "评审通过",
  changes_requested: "要求修改",
  merged: "已合并",
  closed: "已关闭",
  reopened: "重新打开",
  review_requested: "请你 review",
  mention: "提到了你",
  state_change: "状态变了",
  assign: "指派给你",
  ci_activity: "CI 有结果",
  team_mention: "提到了你的团队",
};
const REASONS_EN: Record<string, string> = {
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
  team_mention: "Your team was mentioned",
};

function relative(at: number, now: number, locale: Locale): string {
  const zh = locale === "zh-CN";
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return zh ? "刚刚" : "just now";
  if (minutes < 60) return zh ? `${minutes} 分钟前` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return zh ? `${hours} 小时前` : `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return zh ? `${days} 天前` : `${days} d ago`;
  const date = new Date(at);
  return zh ? `${date.getMonth() + 1}月${date.getDate()}日` : date.toLocaleDateString("en", { month: "short", day: "numeric" });
}

/** The short form, the same in both languages but for "just now": 8m, 2h, 3d, then the date. */
function short(at: number, now: number, locale: Locale): string {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return locale === "zh-CN" ? "刚刚" : "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  const date = new Date(at);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const zh: HoverStrings = {
  locale: "zh-CN",
  draft: "未凝练",
  state: { failed: "失败", waiting: "等你处理", running: "运行中", summarizing: "凝练中", done: "已完成", paused: "已暂停", idle: "空闲", error: "读取失败" },
  live: { running: "运行中", waiting: "等你处理", failed: "上一轮失败", idle: "空闲", unknown: "状态未知" },
  now: "现在",
  next: "接着",
  last: "刚才",
  asked: "请求",
  origin: "起因",
  from: "来自",
  related: "关联",
  titleLabel: "标题",
  clipName: (label, text, open) => `${label}：${text}（${open ? "收起" : "显示全部"}）`,
  hasNews: "有新动态",
  milestones: "里程碑",
  noMilestones: "还没有记录里程碑",
  doing: "正在做",
  inChild: (title) => `子对话「${title}」`,
  earlierMilestones: (count) => `还有 ${count} 个更早的里程碑`,
  earlierTasks: (count) => `还有 ${count} 项已完成`,
  reachedAt: (date) => `达成于 ${date}`,
  progress: (done, total) => `${total} 个里程碑已达成 ${done} 个`,
  children: (count) => `子对话（${count}）`,
  childrenShort: "子对话",
  moreChildren: (count) => `还有 ${count} 个子对话`,
  refs: "PR 与 Issue",
  refsShort: "PR/Issue",
  moreRefs: (count) => `还有 ${count} 个`,
  kind: { pr: "PR", issue: "Issue" },
  refState: { open: "进行中", closed: "已关闭", merged: "已合并", unknown: "状态待确认" },
  loading: "正在读取…",
  failed: (message) => `读取失败：${message}`,
  noThread: "找不到这个对话",
  badResponse: "后台返回的数据无法识别",
  unknownError: "后台没有完成这次请求",
  open: (title) => `打开「${title}」`,
  spinoffs: "引申问题",
  spawnChild: "开子对话",
  keepHere: "本对话处理",
  dismiss: "忽略",
  newChild: "+ 子对话",
  newChildHint: "新问题一句话，例如：视频点不开",
  confirm: "再点一次确认",
  cancel: "取消",
  spawning: "正在开子对话…",
  spawned: (title) => `已开子对话「${title}」`,
  spawnFailed: (message) => `没有开成：${message}`,
  spawnPending: "正在打开子对话：codexhost 还没答复，先不要再点",
  armed: (label) => `${label}：3 秒内再点一次确认`,
  openIt: "打开",
  changeFailed: (message) => `没有改成：${message}`,
  news: "PR 与 Issue 新动态",
  moreNews: (count) => `还有 ${count} 条新动态`,
  reason: (reason) => REASONS_ZH[reason] ?? "有新动态",
  seen: "知道了",
  summary: (count) => `${count} 条 PR 与 Issue 新动态`,
  openConversation: "打开对话",
  fromConversation: (title, turn) => (turn > 0 ? `来自对话「${title}」第 ${turn} 轮` : `来自对话「${title}」`),
  summarized: (time) => `模型凝练 · ${time}`,
  summarize: "↻ 凝练",
  resummarize: "重新凝练",
  summarizeNow: "立即凝练",
  summarizing: "凝练中…",
  noSummarizer: "没有凝练：这个 Agent 的对话按设置不发给模型；要凝练，先在总览页「设置」里为其他 Agent 选一个模型。",
  attach: "添加照片、文件或视频",
  attachShort: "+ 附件",
  fileKind: { image: "图片", video: "视频", file: "文件" },
  detach: (name) => `移除「${name}」`,
  uploading: (percent) => `正在上传附件 ${percent}%`,
  dropHere: "松开即可添加附件",
  tooLarge: (name, limit) => `「${name}」超过 ${limit}，没有加上`,
  tooMany: (count) => `最多附带 ${count} 个文件`,
  tooMuch: (limit) => `附件合计不能超过 ${limit}`,
  host: (name, state) => `${name ?? "另一台电脑"} · ${HOST_STATES_ZH[state]}`,
  folderLabel: "文件夹",
  folder: (name) => `文件夹：${name}`,
  remoteFiles: "这个对话在另一台电脑上，子对话不能附带本机的文件",
  time: (at, now) => relative(at, now, "zh-CN"),
  ago: (at, now) => short(at, now, "zh-CN"),
  date: (at) => new Date(at).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" }),
};

const en: HoverStrings = {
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
  loading: "Loading…",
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
  spawning: "Opening the child conversation…",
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
  fromConversation: (title, turn) => (turn > 0 ? `From "${title}", turn ${turn}` : `From "${title}"`),
  summarized: (time) => `Summarized ${time}`,
  summarize: "↻ Summarize",
  resummarize: "Summarize again",
  summarizeNow: "Summarize now",
  summarizing: "Summarizing…",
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
  host: (name, state) => `${name ?? "Another computer"} · ${HOST_STATES_EN[state]}`,
  folderLabel: "Folder",
  folder: (name) => `Folder: ${name}`,
  remoteFiles: "This conversation is on another computer: no files from this one can go along",
  time: (at, now) => relative(at, now, "en"),
  ago: (at, now) => short(at, now, "en"),
  date: (at) => new Date(at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }),
};

export function hoverStrings(locale: Locale): HoverStrings {
  return locale === "zh-CN" ? zh : en;
}

/** The page's language, as the capsule reads it: the document's lang, else the browser's. */
export function hoverLocale(doc: Document): Locale {
  return localeOf(doc.documentElement.lang || doc.defaultView?.navigator.language);
}
