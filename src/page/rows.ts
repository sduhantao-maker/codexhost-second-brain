/**
 * What each row of the overview's conversation list says at a glance: one merged state, and the
 * section "Needs you" on top (docs/superpowers/specs/2026-11-30-terminal-style-design.md).
 */
import type { ConversationStatus, Spinoff } from "../core/conversation.js";
import type { ViewSources } from "../core/conversation-view.js";
import type { ThreadStatus } from "../core/model.js";
import type { RefView } from "../core/refs.js";
import { activityOf } from "./tree.js";

/**
 * The one state a row shows, merged from the conversation's run state (codexhost) and its
 * mainline's status, the one that matters most first: a failed last turn (a turn the user
 * interrupted is no failure), waiting for the user, running, summarizing, done, paused, idle.
 */
export type RowState = "failed" | "waiting" | "running" | "summarizing" | "done" | "paused" | "idle";

export function rowState(thread: ThreadStatus | undefined, status: ConversationStatus | undefined, summarizing = false): RowState {
  if (thread === "failed") return "failed";
  if (thread === "waiting") return "waiting";
  if (thread === "running") return "running";
  if (summarizing) return "summarizing";
  if (status === "done") return "done";
  if (status === "paused") return "paused";
  return "idle";
}

/**
 * Something that needs the user, one row each: a conversation whose last turn failed, one waiting
 * for an answer, one with unseen PR or issue news, one with open spin-offs.
 */
export interface Need {
  kind: "failed" | "waiting" | "news" | "spinoff";
  threadId: string;
  /** For its age: the conversation's last activity, its newest news, its newest open spin-off. */
  at: number;
  /** News: the unseen PRs and issues that came from the conversation, the newest first. */
  refs: RefView[];
  /** Spin-offs: the open ones, the newest first. */
  spinoffs: Spinoff[];
}

const newest = <T>(items: readonly T[], at: (item: T) => number) => [...items].sort((a, b) => at(b) - at(a));

/**
 * Everything that needs the user, from what the snapshot sends: the run states (`info`), the
 * unseen news (`alerts`) and the spin-offs in the state. Conversations whose last turn failed
 * first, as in the merged state, then those waiting for an answer, then news, then spin-offs; the
 * newest first within each. A conversation sent as an outline has no spin-offs in the snapshot, so
 * its open ones are not listed here.
 */
export function needsOf(sources: Pick<ViewSources, "state" | "info">, alerts: readonly RefView[]): Need[] {
  const { state, info } = sources;
  const at = (threadId: string) => activityOf(threadId, { state, info, parents: {} });
  const inState = (kind: "failed" | "waiting"): Need[] =>
    Object.entries(info)
      .filter(([, entry]) => entry.status === kind)
      .map(([threadId]) => ({ kind, threadId, at: at(threadId), refs: [], spinoffs: [] }));
  const failed = inState("failed");
  const waiting = inState("waiting");

  const byThread = new Map<string, RefView[]>();
  for (const ref of alerts) {
    const threadId = ref.origin?.threadId;
    if (!threadId || !ref.activity?.unseen) continue;
    const list = byThread.get(threadId);
    if (list) list.push(ref);
    else byThread.set(threadId, [ref]);
  }
  const news: Need[] = [...byThread].map(([threadId, refs]) => {
    const sorted = newest(refs, (ref) => ref.activity?.at ?? 0);
    return { kind: "news" as const, threadId, at: sorted[0]?.activity?.at ?? 0, refs: sorted, spinoffs: [] };
  });

  const spinoffs: Need[] = [];
  for (const conversation of Object.values(state.conversations)) {
    const open = newest(
      conversation.spinoffs.filter((spinoff) => spinoff.state === "open"),
      (spinoff) => spinoff.at,
    );
    if (open.length) spinoffs.push({ kind: "spinoff", threadId: conversation.threadId, at: open[0]!.at, refs: [], spinoffs: open });
  }
  const byAge = (a: Need, b: Need) => b.at - a.at;
  return [...failed.sort(byAge), ...waiting.sort(byAge), ...news.sort(byAge), ...spinoffs.sort(byAge)];
}
