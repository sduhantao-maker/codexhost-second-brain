/**
 * The request of a child conversation is its problem (0.11): the lines `childTask` writes around
 * the problem are the extension's own, and wherever the first message is shown or sent as a
 * request they are taken off, in both languages, in the wording of versions before 0.9 too, from
 * requests just read and from requests stored earlier (whitespace folded, cut to length), and
 * nothing a user writes himself. All data is made up.
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiTurn, ExternalApi, ListedThread } from "../src/backend/external-api.js";
import { activate } from "../src/backend/index.js";
import { fitSnapshot } from "../src/backend/reply-size.js";
import { Scanner } from "../src/backend/scanner.js";
import { Summarizer } from "../src/backend/summarizer.js";
import { run } from "../src/cli/main.js";
import { withAttachments } from "../src/core/attachments.js";
import { withoutChildWrapper } from "../src/core/child-wrapper.js";
import { emptyStateV2, type StateV2 } from "../src/core/conversation.js";
import { createConversation, recordPromptV2 } from "../src/core/conversation-ops.js";
import { conversationView, type ConversationView } from "../src/core/conversation-view.js";
import { DEFAULT_SETTINGS, requestOf, type Locale } from "../src/core/model.js";
import { agentContextV2 } from "../src/core/protocol-v2.js";
import { addMention, emptyIndex, extractLinks, firstRequestOf, origin, REF_LIMITS, refView, searchRefs, type RefIndex, type RefView } from "../src/core/refs.js";
import type { RefsList, SearchResult } from "../src/core/rpc.js";
import { searchConversations } from "../src/core/search.js";
import { childTask } from "../src/node/delegate.js";
import { readIndex, refsPaths, updateIndex } from "../src/node/refs-store.js";
import { readState, storePaths, updateState } from "../src/node/store.js";

const PROBLEM = { "zh-CN": "手机端菜单图标和标题重叠", en: "The drawer shows a stray border on phones" } as const;
const PARENT = { "zh-CN": "修复结算页「窄屏错位」", en: 'Fix the "checkout" page on narrow screens' } as const;
const STAGE = { "zh-CN": "维护者审查", en: "Maintainer review" } as const;

const message = (locale: Locale, stage = true, problem: string = PROBLEM[locale]) =>
  childTask({ parentThreadId: "parent", problem, parentTitle: PARENT[locale], locale, ...(stage ? { currentMilestone: STAGE[locale] } : {}) });

/** `childTask` as versions before 0.9 wrote it: what to do first, then the problem, the stage and a last line. */
function oldMessage(locale: Locale, stage = true, problem: string = PROBLEM[locale]): string {
  const lines =
    locale === "en"
      ? [
          `This is a new problem that came up in the conversation "${PARENT.en}". Please handle it in this child conversation:`,
          "",
          problem,
          "",
          stage ? `Background: the parent conversation is at the stage "${STAGE.en}".` : "",
          "When it is done, sum up the result in a sentence or two.",
        ]
      : [`这是从对话「${PARENT["zh-CN"]}」引申出的新问题，请在这个子对话里处理：`, "", problem, "", stage ? `背景：父对话当前在「${STAGE["zh-CN"]}」阶段。` : "", "完成后用一两句话总结结果。"];
  return lines.filter((line, index, all) => line || all[index - 1]).join("\n");
}

/** How the link index keeps a request (`clip`): whitespace folded, cut with "…". */
const clipped = (text: string, limit: number = REF_LIMITS.prompt) => {
  const chars = Array.from(text.replace(/\s+/gu, " ").trim());
  return chars.length > limit ? `${chars.slice(0, limit - 1).join("")}…` : chars.join("");
};
/** How the scanner keeps a conversation's first request: folded, cut without a mark. */
const firstKept = (text: string) => Array.from(text.replace(/\s+/gu, " ").trim()).slice(0, REF_LIMITS.firstPrompt).join("");

const LOCALES = ["zh-CN", "en"] as const;

describe("the lines around a child's problem", () => {
  it("are taken off as childTask writes them, in both languages, with the parent's stage or without", () => {
    for (const locale of LOCALES)
      for (const stage of [true, false]) {
        const text = message(locale, stage);
        expect(text.split("\n").length, `${locale} ${stage}`).toBe(4);
        expect(withoutChildWrapper(text, false)).toBe(PROBLEM[locale]);
        expect(requestOf(text)).toBe(PROBLEM[locale]);
        // With files attached, as the card sends them: the list goes, and the lines too.
        const attached = withAttachments(text, [{ name: "shot.png", path: "/data/attachments/a/shot.png", image: true }]);
        expect(requestOf(attached)).toBe(PROBLEM[locale]);
      }
    // A problem of several lines keeps them; the parent's title may hold quotes and brackets.
    const long = "第一行：导出按钮没反应\n\n第二行：「背景」里的说明也不对";
    expect(requestOf(message("zh-CN", true, long))).toBe(long);
    expect(requestOf(message("en", false, "Line one\nLine two"))).toBe("Line one\nLine two");
  });

  it("are taken off in the wording of versions before 0.9", () => {
    for (const locale of LOCALES)
      for (const stage of [true, false]) {
        expect(requestOf(oldMessage(locale, stage)), `${locale} ${stage}`).toBe(PROBLEM[locale]);
        expect(withoutChildWrapper(clipped(oldMessage(locale, stage), 1000))).toBe(PROBLEM[locale]);
      }
  });

  it("are taken off stored requests, folded and cut short inside them; cut inside the problem, the problem stays cut", () => {
    for (const locale of LOCALES)
      for (const stage of [true, false]) {
        const text = message(locale, stage);
        const folded = clipped(text, 10_000);
        // Every length the problem fits in and the lines' first words show in full: only the problem is left.
        const start = locale === "en" ? "Background (summarized by a model" : "背景（由模型概括";
        const shortest = Array.from(PROBLEM[locale]).length + 1 + Array.from(start).length + 1;
        for (let limit = shortest; limit <= Array.from(folded).length + 1; limit += 1) {
          const kept = clipped(text, limit);
          expect(withoutChildWrapper(kept), `${locale} ${stage} ${limit}: ${kept}`).toBe(PROBLEM[locale]);
        }
        // As the scanner kept the first request: 200 characters without a mark.
        expect(firstRequestOf({ firstPrompt: firstKept(text) })).toBe(PROBLEM[locale]);
        // As the hook kept the latest request: 300 characters with a mark.
        const hooked = emptyStateV2();
        hooked.prompts.c = { text: clipped(text, 300), at: 1 };
        expect(conversationView("c", { state: hooked, info: {}, parents: {} }).lastPrompt?.text).toBe(PROBLEM[locale]);
      }
    // Cut inside the problem: nothing of the lines shows, the cut problem stays as it is.
    const longProblem = "导出".repeat(150);
    expect(withoutChildWrapper(clipped(message("zh-CN", true, longProblem)))).toBe(clipped(longProblem));
    // Cut inside the first words of the lines: they could be the user's own ("背景…"), so they stay.
    expect(withoutChildWrapper(`${PROBLEM["zh-CN"]} 背景（由模…`)).toBe(`${PROBLEM["zh-CN"]} 背景（由模…`);
    expect(withoutChildWrapper(`${PROBLEM.en} Background (summ…`)).toBe(`${PROBLEM.en} Background (summ…`);
    // Before 0.9 the problem came second: cut inside it, the line before it goes and the problem stays cut.
    const oldCut = clipped(oldMessage("zh-CN", true, longProblem));
    expect(withoutChildWrapper(oldCut)).toBe(oldCut.slice(oldCut.indexOf("导出")));
    expect(withoutChildWrapper(clipped(oldMessage("en", true), 160))).toBe("The drawer sho…");
    // Cut inside the lines after it, once their first words show in full: only the problem is left.
    for (const locale of LOCALES)
      for (const stage of [true, false]) {
        const folded = clipped(oldMessage(locale, stage), 10_000);
        const start = locale === "en" ? (stage ? 'Background: the parent conversation is at the stage "' : "When it is done, sum up the result") : stage ? "背景：父对话当前在「" : "完成后用一两句话";
        const from = Array.from(folded.slice(0, folded.indexOf(start) + start.length)).length + 1;
        for (let limit = from; limit <= Array.from(folded).length + 1; limit += 1)
          expect(withoutChildWrapper(clipped(oldMessage(locale, stage), limit)), `${locale} ${stage} ${limit}`).toBe(PROBLEM[locale]);
      }
  });

  it("leave alone a user's message that merely resembles them", () => {
    const own = [
      // The user's own background and instructions, in either language.
      "背景：我们在做支付\n请在这个子对话里处理上面的问题",
      "Background: we use React.\nPlease handle the problem above in this child conversation.",
      "背景（由模型概括，仅供参考）：这是从对话「订单」引申出的新问题。",
      "导出功能坏了\n\n背景（由模型概括，仅供参考）：这是从对话「订单」引申出的新问题。",
      "做完了吗？完成后用一两句话总结结果。",
      "Fix it. When it is done, sum up the result in a sentence or two.",
      // The first line of the old wording with no last line: not as it wrote it.
      "这是从对话「主线」引申出的新问题，请在这个子对话里处理：\n\n视频点不开",
      // A child's first message quoted, with the user's own question after it.
      `看看这个子对话：\n${message("zh-CN")}\n\n它为什么没完成？`,
      `${message("en")}\n\nWhy did it stop?`,
      // Only the lines, without a problem before them.
      message("zh-CN").split("\n").slice(2).join("\n"),
      // A message of the user's that ends in "…".
      "然后呢…",
      "Background (summarized by a model…",
    ];
    for (const text of own) {
      expect(withoutChildWrapper(text, false), text).toBe(text);
      expect(withoutChildWrapper(text), text).toBe(text);
      expect(requestOf(text), text).toBe(text.trim());
    }
  });

  it("are looked for at the end of a long message only, quickly", () => {
    const pasted = `fix this: ${"build-cache-key. 背景（由模型概括，仅供参考）：".repeat(20_000)}`;
    const t0 = performance.now();
    expect(withoutChildWrapper(pasted)).toBe(pasted);
    expect(withoutChildWrapper(`${pasted}\n\n${message("zh-CN").split("\n").slice(2).join("\n")}`, false)).toBe(pasted);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("every place that shows or sends a request", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "mainline-child-wrapper-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const PR = "https://github.com/acme/widgets/pull/42";
  /** A link index as earlier versions left it: the child's request stored with the lines, cut at 200. */
  function storedIndex(locale: Locale): RefIndex {
    const index = emptyIndex();
    const [link] = extractLinks(PR);
    addMention(index, link!, { threadId: "child", turn: 1, at: 1000, role: "agent", prompt: message(locale) });
    index.threads.child = { turns: 1, updatedAt: "2026-11-30T08:00:00Z", scannedAt: 1, title: locale === "en" ? "Child task" : "子对话任务", firstPrompt: firstKept(message(locale)) };
    return index;
  }

  it("takes them off what the scanner and the hook record now", async () => {
    const turns: ApiTurn[] = [{ turnNumber: 1, status: "completed", messages: [{ role: "user", text: message("en") }, { role: "agent", text: `Opened ${PR}` }] }];
    const api = {
      listThreads: async () => ({ threads: [{ threadId: "child", updatedAt: "v1", title: PROBLEM.en } satisfies ListedThread], nextCursor: null }),
      readTurns: async () => ({ totalTurns: 1, turns }),
    } as unknown as ExternalApi;
    const paths = refsPaths(dir);
    const scanner = new Scanner(api, paths, { info: () => undefined, error: () => undefined }, { recentEveryMs: () => 60_000, pauseMs: 0, now: () => 1_000_000 });
    for (let i = 0; i < 3; i += 1) await scanner.tick();
    scanner.stop();
    const index = await readIndex(paths);
    expect(origin(index.refs["acme/widgets#42"]!)?.prompt).toBe(PROBLEM.en);
    expect(index.threads.child?.firstPrompt).toBe(PROBLEM.en);
    // The hook records the latest request.
    const state = emptyStateV2();
    expect(recordPromptV2(state, "child", message("zh-CN"), { now: 1 })).toBe(true);
    expect(state.prompts.child?.text).toBe(PROBLEM["zh-CN"]);
  });

  it("takes them off stored requests in views, PRs and issues, search, the agent's context and the snapshot", () => {
    for (const locale of LOCALES) {
      const index = storedIndex(locale);
      const state: StateV2 = emptyStateV2();
      // The latest request as the hook kept it before: folded, cut at 300.
      state.prompts.child = { text: clipped(message(locale), 300), at: 2000 };
      const titleOf = (threadId: string) => index.threads[threadId]?.title;
      const refsOf = (threadId: string) =>
        Object.values(index.refs)
          .filter((ref) => ref.mentions.some((mention) => mention.threadId === threadId))
          .map((ref) => refView(index, ref, titleOf));
      const sources = {
        state,
        info: {},
        parents: { child: "parent" },
        refsOf,
        draftOf: (threadId: string) => (index.threads[threadId] ? { refs: refsOf(threadId), firstPrompt: firstRequestOf(index.threads[threadId]) ?? "" } : undefined),
      };
      // What was asked when the PR came up.
      const [view] = refsOf("child");
      expect(view?.origin?.prompt).toBe(PROBLEM[locale]);
      // The conversation's latest and first request.
      const card = conversationView("child", sources);
      expect(card.lastPrompt?.text).toBe(PROBLEM[locale]);
      expect(card.firstPrompt).toBe(PROBLEM[locale]);
      // The agent's context of a draft says what started it.
      const context = agentContextV2(card, { cli: "/x/mainline", policy: "ask", locale });
      expect(context).toContain(PROBLEM[locale]);
      expect(context).not.toContain(PARENT[locale]);
      // Search finds it by the problem, never by the parent's title the lines name.
      const parentWord = locale === "en" ? "checkout" : "窄屏错位";
      expect(searchConversations({ sources, index, query: parentWord })).toEqual([]);
      expect(searchRefs(index, parentWord)).toEqual([]);
      const [hit] = searchConversations({ sources, index, query: locale === "en" ? "drawer" : "菜单图标" });
      expect(hit?.match).toEqual({ field: "prompt", text: PROBLEM[locale] });
      expect(searchRefs(index, locale === "en" ? "drawer" : "菜单图标").map(({ key }) => key)).toEqual(["acme/widgets#42"]);
      // The snapshot, short of room, cuts latest requests to 60 characters: the lines go first.
      const big = emptyStateV2();
      big.prompts.child = { text: message(locale), at: 1 };
      for (let i = 0; i < 400; i += 1) {
        big.prompts[`other-${i}`] = { text: "x".repeat(3000), at: 1 };
      }
      const snapshot = fitSnapshot(
        {
          version: "v1",
          state: big,
          info: {},
          settings: { ...DEFAULT_SETTINGS },
          command: "/x/mainline",
          alerts: [],
          parents: {},
          summarizer: { running: 0, queued: 0, today: { count: 0, limit: 200, calls: { claude: { auto: 0, manual: 0, backfill: 0 }, codex: { auto: 0, manual: 0, backfill: 0 } } } },
          workspaces: {},
          favorites: 0,
        },
        500_000,
      );
      expect(snapshot.state?.prompts.child?.text).toBe(PROBLEM[locale]);
    }
  });

  it("takes them off the turns and the first request a summarizing model reads", async () => {
    const turns = (count: number): ApiTurn[] =>
      Array.from({ length: count }, (_, i) => ({
        turnNumber: i + 1,
        status: "completed",
        messages: [
          { role: "user" as const, text: i === 0 ? message("zh-CN") : `第 ${i + 1} 个请求` },
          { role: "agent" as const, text: `第 ${i + 1} 轮的回复` },
        ],
      }));
    const prompts: string[] = [];
    const paths = storePaths(dir);
    const index = storedIndex("zh-CN");
    index.threads.long = { ...index.threads.child!, turns: 60 };
    const summarizer = new Summarizer({
      api: {
        readThread: async (threadId) => ({ threadId, title: PROBLEM["zh-CN"], status: "idle", harnessId: "claude-code" }),
        readTurns: async (threadId, range) => {
          const all = turns(threadId === "long" ? 60 : 1);
          const picked = range ? all.filter((turn) => turn.turnNumber >= range.from && turn.turnNumber <= range.to) : all.slice(-10);
          return { totalTurns: all.length, turns: [...picked].reverse() };
        },
        listThreads: async () => ({ threads: [], nextCursor: null }),
      },
      runModel: async (_engine, request) => {
        prompts.push(request.prompt);
        return { model: "claude-haiku-test", value: { title: "修复菜单重叠", tags: [], milestones: [], finished: false } };
      },
      paths,
      log: { info: () => undefined, error: () => undefined },
      state: () => readState(paths),
      index: async () => index,
      settings: async () => ({ ...DEFAULT_SETTINGS }),
      changed: () => undefined,
      now: () => Date.parse("2026-11-30T09:00:00Z"),
    });
    await summarizer.request("child");
    await summarizer.request("long");
    for (let i = 0; i < 500 && (summarizer.status().running || summarizer.status().queued); i++) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(prompts).toHaveLength(2);
    const [short, long] = [prompts.find((text) => text.includes("对话共 1 轮"))!, prompts.find((text) => text.includes("对话共 60 轮"))!];
    expect(short).toContain(`[第 1 轮] 用户：${PROBLEM["zh-CN"]}\n`);
    // A long one: its first request comes from the index, as an earlier version stored it.
    expect(long).toContain(`对话开头的请求：${PROBLEM["zh-CN"]}\n`);
    for (const text of prompts) {
      expect(text).not.toContain("仅供参考");
      expect(text).not.toContain(PARENT["zh-CN"]);
    }
  });

  it("takes them off what the backend and the command line answer", async () => {
    const dataDir = path.join(dir, "host-extension-data", "second-brain");
    const extensionDir = path.join(dir, "extension");
    await mkdir(path.join(extensionDir, "bin"), { recursive: true });
    await writeFile(path.join(extensionDir, "bin", "mainline.mjs"), "// cli\n");
    await updateIndex(refsPaths(dataDir), (draft) => Object.assign(draft, storedIndex("en"), { rev: draft.rev }));
    await updateState(storePaths(dataDir), (draft, ctx) => {
      draft.prompts.child = { text: clipped(message("en"), 300), at: ctx.now };
      createConversation(draft, "parent", { title: PARENT.en, tags: [] }, ctx);
    });
    const handlers = new Map<string, (params: unknown) => unknown>();
    const dispose = await activate(
      {
        extensionId: "second-brain",
        extensionDir,
        dataDir,
        readSettings: async () => ({}),
        writeSettings: async (values) => values,
        handle: (method, handler) => handlers.set(method, handler),
      },
      {
        runGh: async () => {
          throw new Error("no gh in tests");
        },
      },
    );
    try {
      const call = async (method: string, params?: unknown) => handlers.get(method)!(params);
      const card = (await call("conversation", { threadId: "child" })) as ConversationView;
      expect(card).toMatchObject({ draft: true, firstPrompt: PROBLEM.en, lastPrompt: { text: PROBLEM.en } });
      const list = (await call("refs.list", {})) as RefsList;
      expect(list.refs.map((ref: RefView) => ref.origin?.prompt)).toEqual([PROBLEM.en]);
      expect((await call("refs.search", { query: "checkout" })) as RefView[]).toEqual([]);
      expect(((await call("search", { query: "checkout" })) as SearchResult[]).map(({ threadId }) => threadId)).toEqual(["parent"]);
    } finally {
      await dispose();
    }
    // The command line reads the same files.
    let out = "";
    const io = { env: { MAINLINE_DATA_DIR: dataDir, CODEXHOST_THREAD_ID: "child", LANG: "en_US.UTF-8" }, stdout: (text: string) => void (out += text), stderr: () => undefined };
    expect(await run(["show", "--json"], io)).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ draft: true, firstPrompt: PROBLEM.en, lastPrompt: { text: PROBLEM.en } });
    // A draft that gets a mainline from the command line, with neither a title nor a first request
    // on record, takes its title from the latest request: the problem, not the lines.
    await updateIndex(refsPaths(dataDir), (draft) => {
      delete draft.threads.child!.title;
      delete draft.threads.child!.firstPrompt;
    });
    out = "";
    expect(await run(["doing", "look at the drawer"], io)).toBe(0);
    out = "";
    expect(await run(["show", "--json"], io)).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ draft: false, title: PROBLEM.en });
  });
});
