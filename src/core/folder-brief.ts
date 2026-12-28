/**
 * What a conversation without a mainline is told about the folder it works in, so that work left in
 * another conversation can be picked up: the hand-off notes lying in the folder, and the latest
 * conversations there. A note sums up what came before it, so only conversations that moved after
 * the newest one are listed. Pure: the caller reads the state, the link index and the folder.
 */
import { currentMilestone, progressOf, type StateV2 } from "./conversation.js";
import { NO_START, type RefIndex } from "./refs.js";

const CONVERSATIONS = 4;
const NOTES = 2;

/** The names people and agents give hand-off notes: 接续…, 交接… and handoff…, as Markdown or text. */
export const NOTE = /^(?:接续|交接|hand-?off).*\.(?:md|txt)$/iu;

export interface FolderNote {
  name: string;
  /** When it was last changed. */
  at: number;
}

export interface BriefConversation {
  threadId: string;
  title: string;
  /** When it last moved. */
  at: number;
  done: number;
  total: number;
  current?: string;
}

export interface FolderBrief {
  /** The folder's name. */
  folder: string;
  notes: FolderNote[];
  conversations: BriefConversation[];
  /** When it was made, for dates of other years. */
  now: number;
}

/**
 * The brief for a conversation in a folder (`key` as in `ScanRecord.folder`), or undefined when there
 * is nothing to tell. Left out: this conversation, finished and archived ones, child conversations
 * and those on other computers.
 */
export function folderBrief(
  state: Pick<StateV2, "conversations">,
  index: Pick<RefIndex, "threads">,
  threadId: string,
  folder: { key: string; name: string; notes: readonly FolderNote[] },
  now: number,
): FolderBrief | undefined {
  const notes = [...folder.notes].sort((a, b) => b.at - a.at).slice(0, NOTES);
  const latest = new Map<string, BriefConversation>();
  for (const conversation of Object.values(state.conversations)) {
    const record = index.threads[conversation.threadId];
    if (!record || record.folder !== folder.key || record.hostId || record.unlisted) continue;
    if (conversation.threadId === threadId || conversation.parentId || conversation.status === "done") continue;
    const at = Date.parse(record.updatedAt) || conversation.updatedAt;
    if (at <= (notes[0]?.at ?? 0)) continue;
    // Copies of a conversation (forks) begin with the same turn; the one that moved last stands for them.
    const key = record.start && record.start !== NO_START ? record.start : conversation.threadId;
    if (at <= (latest.get(key)?.at ?? 0)) continue;
    const current = currentMilestone(conversation)?.title;
    latest.set(key, { threadId: conversation.threadId, title: conversation.title, at, ...progressOf(conversation), ...(current ? { current } : {}) });
  }
  const conversations = [...latest.values()].sort((a, b) => b.at - a.at).slice(0, CONVERSATIONS);
  return notes.length || conversations.length ? { folder: folder.name, notes, conversations, now } : undefined;
}
