import { ATTACH_MAX_FILE_BYTES, ATTACH_MAX_FILES, ATTACH_MAX_TOTAL_BYTES, formatSize } from "../core/attachments.js";
import { V2_LIMITS } from "../core/conversation.js";
import { isErrorCode, type ErrorCode, type Locale } from "../core/model.js";

// ---------------------------------------------------------------------------------------------
// Backend errors. They arrive as "[CODE] message" with the message in English; the capsule, the
// hover card, the overview and the ★ button say each code in the page's language, and show a code
// they do not know with its message.

/** The message without its "[CODE]" prefix. */
export function errorDetail(message: string): string {
  return message.replace(/^\[[A-Z_]+\]\s*/u, "");
}

/** Sizes as the surfaces say them. */
const MAX_FILE = formatSize(ATTACH_MAX_FILE_BYTES);
const MAX_TOTAL = formatSize(ATTACH_MAX_TOTAL_BYTES);

/** The capsule's and the hover card's words for each error code; `detail` is the message without its code. */
const ZH_ERRORS: Record<ErrorCode, (detail: string) => string> = {
  INVALID_ARGUMENT: (detail) => `没有改成：${detail}`,
  EMPTY_TEXT: () => "没有改成：内容为空",
  NO_THREAD: () => "找不到这个对话",
  NO_MAINLINE: () => "本对话还没有主线",
  NO_CURRENT_MILESTONE: () => "没有当前里程碑可以达成",
  UNKNOWN_ITEM: () => "这一项已经不存在了",
  MILESTONE_EXISTS: () => "没有改成：这个里程碑已经有了",
  MILESTONE_LIMIT: () => `一条主线最多 ${V2_LIMITS.milestones} 个里程碑，请先删掉不用的里程碑`,
  LOCKED: () => "主线数据正在写入，请稍后再试",
  STATE_FULL: () => "主线数据已满，请在总览页删除不用的主线",
  FAVORITES_FULL: () => "收藏已满，请在总览页「收藏」里删除不用的收藏",
  FILE_FULL: (detail) => `数据文件已满，这次没有保存（${detail}）`,
  TOO_LARGE: (detail) => `超出上限：${detail}`,
  ATTACHMENT_TOO_LARGE: () => `单个附件不能超过 ${MAX_FILE}`,
  TOO_MANY_ATTACHMENTS: () => `最多附带 ${ATTACH_MAX_FILES} 个文件`,
  UPLOADS_BUSY: () => "等着发送的附件太多，请稍后再试",
  CHILD_FILES_TOO_LARGE: () => `一个子对话的附件合计不能超过 ${MAX_TOTAL}`,
  NO_SUMMARIZER: () => "没有凝练：这个 Agent 的对话按设置不发给模型；要凝练，先在总览页「设置」里为其他 Agent 选一个模型",
  UNAVAILABLE: (detail) => `改不了 Agent 协作：${detail}`,
  NEWER_VERSION: () => "数据文件是更新版本的第二大脑插件写的，这里没有改动它；请更新插件",
  PENDING: () => "codexhost 还没答复，子对话可能还在打开，先不要再点",
  REMOTE_ATTACHMENTS: () => "这个对话在另一台电脑上，子对话不能附带本机的文件",
};

const EN_ERRORS: Record<ErrorCode, (detail: string) => string> = {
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
  REMOTE_ATTACHMENTS: () => "This conversation is on another computer: no files from this one can go along",
};

/** An error as the capsule and the hover card say it: by its code, else the message as it is. */
function errorText(table: Record<ErrorCode, (detail: string) => string>, fallback: (detail: string) => string, code: string | undefined, message: string): string {
  const detail = errorDetail(message);
  return isErrorCode(code) ? table[code](detail) : fallback(detail);
}

// ---------------------------------------------------------------------------------------------
// The capsule over the conversation: its one line, its tooltip and its card's name. The card itself
// is the hover card's content and speaks its words (src/ui/hover/strings.ts).

export interface Strings {
  mainline: string;
  doing: string;
  noMainline: string;
  offline: string;
  error(code: string | undefined, message: string): string;
  /** "Label: text", with the language's own colon. */
  labelled(label: string, text: string): string;
  /** The lines of the capsule's tooltip, joined into its accessible name. */
  joinParts(parts: readonly string[]): string;
  /** The card's accessible name. */
  cardLabel(title: string): string;
  /** One PR or issue with unseen GitHub news. */
  newsOne(number: number): string;
  /** Several of them. */
  newsMany(count: number): string;
  news: string;
  reason(reason: string): string;
  draftLabel: string;
  milestones: string;
  progress(done: number, total: number): string;
}

const zh: Strings = {
  mainline: "主线",
  doing: "正在做",
  noMainline: "本对话还没有主线",
  offline: "第二大脑的后台未连接，正在重试",
  error: (code, message) => errorText(ZH_ERRORS, (detail) => `操作没有成功：${detail}`, code, message),
  labelled: (label, text) => `${label}：${text}`,
  joinParts: (parts) => parts.join("，"),
  cardLabel: (title) => `主线：${title}`,
  newsOne: (number) => `#${number} 有新动态`,
  newsMany: (n) => `${n} 个 PR/Issue 有新动态`,
  news: "PR 与 Issue 新动态",
  reason: (reason) =>
    ({
      comment: "有新评论",
      review: "有新评审",
      approved: "评审通过",
      changes_requested: "要求修改",
      merged: "已合并",
      closed: "已关闭",
      reopened: "重新打开",
      review_requested: "请你 review",
      mention: "提到了你",
      author: "有新动态",
      state_change: "状态变了",
      assign: "指派给你",
      ci_activity: "CI 有结果",
      manual: "有新动态",
      subscribed: "有新动态",
      team_mention: "提到了你的团队",
    })[reason] ?? "有新动态",
  draftLabel: "未凝练",
  milestones: "里程碑",
  progress: (done, total) => `${done}/${total}`,
};

const en: Strings = {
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
  reason: (reason) =>
    ({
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
      team_mention: "Your team was mentioned",
    })[reason] ?? "New activity",
  draftLabel: "Not summarized",
  milestones: "Milestones",
  progress: (done, total) => `${done}/${total}`,
};

export function strings(locale: Locale): Strings {
  return locale === "zh-CN" ? zh : en;
}
