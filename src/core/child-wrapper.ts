/**
 * A child conversation's first message is the problem, with lines of the extension's own around
 * it: `childTask` (node/delegate.ts) adds a background line, marked as a model's summary, and a line
 * saying what to do with the problem; versions up to 0.8 put that line before the problem and the
 * background after it. Wherever that message is shown or sent as a request (a conversation's first
 * and latest request, what was asked when a PR or issue came up, the user's turns a summarizing
 * model reads, search), only the problem is the request. `withoutChildWrapper` takes those lines
 * off, exactly as `childTask` wrote them, and nothing else: no line a user could have written
 * himself ("背景：…", "Background: …", "Please handle …") is touched.
 *
 * Stored requests are not rewritten. They hold what was recorded: whitespace folded into single
 * spaces, and cut to a length, so the lines may stop short there.
 */

/** The parent's title or milestone title, as `childTask` put it in: on one line. */
const TEXT = Symbol("text");
/** The line breaks between parts; a single space where whitespace was folded. */
const BREAK = Symbol("break");
/** Parts in order; a nested list is written only sometimes (the parent's milestone). */
type Part = string | typeof TEXT | typeof BREAK | readonly Part[];

interface Wrapping {
  /** The lines before the problem (up to 0.8). */
  before?: readonly Part[];
  /** The lines after the problem. */
  after: readonly Part[];
  /**
   * How the lines after the problem may start. A request cut short inside them must still show one
   * of these in full: shorter, they could be the user's own words.
   */
  starts: readonly string[];
}

const WRAPPINGS: readonly Wrapping[] = [
  // Since 0.9: the problem, then the background, then what to do.
  {
    after: ["背景（由模型概括，仅供参考）：这是从对话「", TEXT, "」引申出的新问题", ["，父对话当前在「", TEXT, "」阶段"], "。", BREAK, "请在这个子对话里处理上面的问题，完成后用一两句话总结结果。"],
    starts: ["背景（由模型概括"],
  },
  {
    after: [
      'Background (summarized by a model, for reference only): this came up in the conversation "',
      TEXT,
      '"',
      [', which is at the stage "', TEXT, '"'],
      ".",
      BREAK,
      "Please handle the problem above in this child conversation. When it is done, sum up the result in a sentence or two.",
    ],
    starts: ["Background (summarized by a model"],
  },
  // Up to 0.8: what to do, then the problem, then the parent's stage if it had one, then a last line.
  {
    before: ["这是从对话「", TEXT, "」引申出的新问题，请在这个子对话里处理：", BREAK],
    after: [["背景：父对话当前在「", TEXT, "」阶段。", BREAK], "完成后用一两句话总结结果。"],
    starts: ["背景：父对话当前在「", "完成后用一两句话"],
  },
  {
    before: ['This is a new problem that came up in the conversation "', TEXT, '". Please handle it in this child conversation:', BREAK],
    after: [['Background: the parent conversation is at the stage "', TEXT, '".', BREAK], "When it is done, sum up the result in a sentence or two."],
    starts: ['Background: the parent conversation is at the stage "', "When it is done, sum up the result"],
  },
];

/** Longer than any title is: it bounds the work on a long message. */
const TEXT_MAX = 1_000;
/** The lines after the problem are never longer: they are looked for in this much of the end. */
const AFTER_MAX = 3 * TEXT_MAX;

/** Where the parts end when they match from `at`, "cut" when the text ends inside them, or nothing. */
type Outcome = number | "cut" | undefined;

function either(first: Outcome, second: () => Outcome): Outcome {
  if (typeof first === "number") return first;
  const other = second();
  return typeof other === "number" ? other : (first ?? other);
}

/**
 * How `parts` match `text` from `at`, up to `end`: `anchored`, only a match that ends at `end` is
 * one. A title runs to whatever follows it (tried from the shortest), on one line.
 */
function follow(parts: readonly Part[], text: string, at: number, end: number, anchored: boolean): Outcome {
  if (!parts.length) return !anchored || at === end ? at : undefined;
  if (at === end) return "cut";
  const part = parts[0]!;
  const rest = parts.slice(1);
  if (typeof part === "object") return either(follow([...part, ...rest], text, at, end, anchored), () => follow(rest, text, at, end, anchored));
  if (part === BREAK) {
    let next = at;
    while (next < end && /\s/u.test(text.charAt(next))) next += 1;
    return next === at ? undefined : follow(rest, text, next, end, anchored);
  }
  if (part === TEXT) {
    let outcome: Outcome;
    for (let stop = at; stop <= Math.min(end, at + TEXT_MAX); stop += 1) {
      if (stop > at && text.charAt(stop - 1) === "\n") break;
      outcome = either(outcome, () => follow(rest, text, stop, end, anchored));
      if (typeof outcome === "number") return outcome;
    }
    return outcome;
  }
  if (end - at < part.length) return part.startsWith(text.slice(at, end)) ? "cut" : undefined;
  return text.startsWith(part, at) ? follow(rest, text, at + part.length, end, anchored) : undefined;
}

/** Where the lines after the problem start: after a break that ends the problem, running to `end`. */
function linesAfter(text: string, wrapping: Wrapping, from: number, end: number, cut: boolean): number | undefined {
  const low = Math.max(from, end - AFTER_MAX);
  const tail = text.slice(low, end);
  let found: number | undefined;
  for (const start of wrapping.starts)
    for (let index = tail.lastIndexOf(start); index >= 0; index = index > 0 ? tail.lastIndexOf(start, index - 1) : -1) {
      const at = low + index;
      if (!/\s/u.test(text.charAt(at - 1)) || !text.slice(from, at).trim()) continue;
      const outcome = follow(wrapping.after, text, at, end, true);
      // Of two ways to read it, the one that takes more off: the parent's stage and the last line.
      if (outcome === end || (outcome === "cut" && cut)) found = Math.min(found ?? at, at);
    }
  return found;
}

/**
 * The request in `text` without the lines `childTask` wraps around a child conversation's problem
 * (see the top of this file): the text as it is when it has none. `cut` says the text may have been
 * cut short at its end, as stored requests are; then the lines may stop short too, once the first
 * words they start with (`starts`) show in full. A text ending in "…" counts as cut; a request just
 * read from codexhost never is.
 */
export function withoutChildWrapper(text: string, cut = /…\s*$/u.test(text)): string {
  let end = text.length;
  while (end > 0 && /\s/u.test(text.charAt(end - 1))) end -= 1;
  if (cut && text.charAt(end - 1) === "…") end -= 1;
  for (const wrapping of WRAPPINGS) {
    let from = 0;
    if (wrapping.before) {
      while (from < end && /\s/u.test(text.charAt(from))) from += 1;
      const after = follow(wrapping.before, text, from, end, false);
      if (typeof after !== "number") continue;
      from = after;
    }
    const at = linesAfter(text, wrapping, from, end, cut);
    if (at !== undefined) return text.slice(from, at).trim();
    // Up to 0.8 the problem came second: cut short before the lines after it, only the first ones go.
    if (wrapping.before && cut && text.slice(from, end).trim()) return text.slice(from).trim();
  }
  return text;
}
