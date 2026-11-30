/**
 * Tags as facets (docs/superpowers/specs/2026-11-30-terminal-style-design.md, "Tags become
 * facets"): a tag names something several conversations share, such as the project or the kind of
 * work. What surfaces show of a conversation's tags is worked out here, from the tags of all
 * conversations; so is the list of shared tags a summarizing model is offered to reuse. Nothing is
 * rewritten: tags that are not shown stay, and are still found by search.
 */
import type { Conversation } from "./conversation.js";

/** A conversation carries at most this many tags from a model, and surfaces show at most this many. */
export const FACET_TAGS = 2;

/**
 * Shared tags a summarizing model is offered, at most. On a real state of about 400 conversations
 * the 30 most shared ones were every tag used by five conversations or more; past them come tags of
 * two to four, often a parent and its child conversation or a near-duplicate. They cost a few
 * hundred characters of a prompt that holds up to 24,000 of the conversation, and each is user data
 * of another conversation going to the model's provider: no more than reuse needs.
 */
export const VOCABULARY_SIZE = 30;

/** Tags are the same tag whatever their case. */
export const tagKey = (tag: string): string => tag.toLowerCase();

/**
 * A reference to a PR or issue anywhere in a tag, as a whole number: `#42` (also `shop-web#42`,
 * `owner/repo#42`; not `C#10` or `F#8`, a language and its version, nor a colour like `#3d7682`),
 * `PR 42`, `pr-42`, `Issue #7`, `bug_3`, `MR !3`, `pull request 42`, `GH-42` and `…/pull/42` or
 * `…/issues/42`. Words that merely carry digits (`ipv6`, `web3`, `python3`, `h264`) are none. (No
 * lookbehind: browsers run this too, and Safari before 16.4 cannot read one.)
 */
const REFERENCE = [
  /(?:^|[^a-z]|[a-z0-9/._-][a-z])#\d+(?![a-z0-9])/iu,
  /(?:^|[^a-z0-9])(?:pr|mr|issues?|bugs?|pull[\s_-]*requests?)[\s_-]*[#!]?\s*\d+(?![a-z0-9])/iu,
  /(?:^|[^a-z0-9])gh-\d+(?![a-z0-9])/iu,
  /(?:^|[^a-z0-9])(?:pull|pulls|issues)\/\d+(?![a-z0-9])/iu,
];

/**
 * A tag that names a PR or issue ("PR #42", "shop-web #42", "PR 42 review", "#42", "42") or is a
 * version by itself ("v0.10.3", "1.2"): never a facet. A version inside a longer name ("第三章v2",
 * "python3.11") can be one.
 */
export function notAFacet(tag: string): boolean {
  const text = tag.trim();
  return /^#?\s*\d+$/u.test(text) || REFERENCE.some((pattern) => pattern.test(text)) || /^v?\d+(?:\.\d+)+(?:[-+.]?[a-z0-9]+)*$/iu.test(text);
}

/** Lower case, with hyphens and underscores read as spaces and runs of space as one. */
const folded = (text: string) => text.replace(/[\s_-]+/gu, " ").trim().toLowerCase();
const WORDY = /^[a-z0-9]$/u;

/**
 * Whether the title says the tag already: it holds it, ignoring case, how much space there is and
 * whether words are joined by hyphens ("login-page" is in "Fix the login page"). A tag that starts
 * or ends with a letter or digit counts only as a whole word there: "go" is not in "Google",
 * "PR #42" not in "PR #420".
 */
export function inTitle(tag: string, title: string): boolean {
  const needle = folded(tag);
  const hay = folded(title);
  if (!needle) return false;
  const first = WORDY.test(needle.charAt(0));
  const last = WORDY.test(needle.charAt(needle.length - 1));
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + 1)) {
    if (first && WORDY.test(hay.charAt(at - 1))) continue;
    if (last && WORDY.test(hay.charAt(at + needle.length))) continue;
    return true;
  }
  return false;
}

interface Counted {
  /** The conversation ids and their tags arrays the counts were made from: they hold while these do. */
  ids: string[];
  tags: Array<readonly string[]>;
  counts: ReadonlyMap<string, number>;
}

const counted = new WeakMap<object, Counted>();

/**
 * How many conversations carry each tag (by `tagKey`). Made once per record of conversations and
 * kept while it holds the same conversations with the same tags arrays (edits replace that array,
 * never change it in place), which takes a look at each id, not a count: a page or a backend
 * making thousands of views from one state counts once.
 */
export function tagCounts(conversations: Readonly<Record<string, Pick<Conversation, "tags">>>): ReadonlyMap<string, number> {
  // Object.keys rather than Object.values: several times quicker on a record of thousands.
  const ids = Object.keys(conversations);
  const known = counted.get(conversations);
  if (known && known.ids.length === ids.length) {
    let same = true;
    for (let index = 0; same && index < ids.length; index += 1) same = ids[index] === known.ids[index] && conversations[ids[index]!]!.tags === known.tags[index];
    if (same) return known.counts;
  }
  const tags = ids.map((id) => conversations[id]!.tags);
  const counts = new Map<string, number>();
  for (const list of tags) for (const key of new Set(list.map(tagKey))) counts.set(key, (counts.get(key) ?? 0) + 1);
  counted.set(conversations, { ids, tags, counts });
  return counts;
}

export interface ShowOptions {
  /** The user set these tags by hand (`pinned.tags`): they count whether shared or not. */
  handSet?: boolean;
  /** A draft's tags, which are in no record: every conversation that has one is another. */
  draft?: boolean;
}

/**
 * The tags worth showing (`ConversationView.shownTags`): those at least one other conversation
 * has too and the title does not say already, never one that names a PR or issue or is a version
 * (`notAFacet`; a parent and its child conversation often share those), the most shared first,
 * two at most. Tags the user set by hand always count. `counts` are of all conversations with a
 * record (`tagCounts`), this one included unless it is a draft.
 */
export function shownTags(tags: readonly string[], title: string, counts: ReadonlyMap<string, number>, options: ShowOptions = {}): string[] {
  const self = options.draft ? 0 : 1;
  const eligible: Array<{ tag: string; others: number }> = [];
  for (const tag of tags) {
    const others = (counts.get(tagKey(tag)) ?? 0) - self;
    if (options.handSet || (others > 0 && !notAFacet(tag) && !inTitle(tag, title))) eligible.push({ tag, others });
  }
  // A stable sort: equally shared tags keep their order.
  return eligible
    .sort((a, b) => b.others - a.others)
    .slice(0, FACET_TAGS)
    .map(({ tag }) => tag);
}

/** The tags a conversation with a record shows, among `conversations` (which hold it). */
export function shownTagsOf(conversation: Pick<Conversation, "tags" | "title" | "pinned">, conversations: Readonly<Record<string, Pick<Conversation, "tags">>>): string[] {
  return shownTags(conversation.tags, conversation.title, tagCounts(conversations), { handSet: conversation.pinned?.tags === true });
}

/**
 * The tags `conversations` use, for a summarizing model to reuse: the most shared first (then
 * those of the latest conversations), at most `limit`, never one that names a PR or issue or is a
 * version (`notAFacet`). Each takes the spelling of the latest conversation that has it.
 */
export function tagVocabulary(conversations: Iterable<Pick<Conversation, "tags" | "updatedAt">>, limit = VOCABULARY_SIZE): string[] {
  const seen = new Map<string, { tag: string; count: number; at: number }>();
  for (const conversation of conversations) {
    const keys = new Set<string>();
    for (const tag of conversation.tags) {
      const key = tagKey(tag);
      if (keys.has(key) || notAFacet(tag)) continue;
      keys.add(key);
      const entry = seen.get(key);
      if (!entry) seen.set(key, { tag, count: 1, at: conversation.updatedAt });
      else {
        entry.count += 1;
        if (conversation.updatedAt > entry.at) Object.assign(entry, { tag, at: conversation.updatedAt });
      }
    }
  }
  return [...seen.values()]
    .sort((a, b) => b.count - a.count || b.at - a.at)
    .slice(0, Math.max(0, limit))
    .map(({ tag }) => tag);
}
