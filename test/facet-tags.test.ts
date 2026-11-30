/**
 * Tags become facets (docs/superpowers/specs/2026-11-30-terminal-style-design.md): what a view
 * shows of a conversation's tags, what the snapshot sends so that views made from it show the
 * same, what the summarizing model is asked and given, how its tags are kept, what the agent's
 * context line prints, and that every tag is still a search clue. All data is made up.
 */
import { describe, expect, it } from "vitest";
import { fitSnapshot } from "../src/backend/reply-size.js";
import { run } from "../src/cli/main.js";
import { emptyStateV2, normalizeStateV2, type Conversation, type StateV2 } from "../src/core/conversation.js";
import { applySummary, setTags } from "../src/core/conversation-ops.js";
import { conversationView, type DraftFacts, type ViewSources } from "../src/core/conversation-view.js";
import { DEFAULT_SETTINGS } from "../src/core/model.js";
import { agentContextV2, agentRulesV2, statusLineV2 } from "../src/core/protocol-v2.js";
import { emptyIndex } from "../src/core/refs.js";
import { searchConversations } from "../src/core/search.js";
import { readSummary, SUMMARY_SYSTEM, summaryPrompt } from "../src/core/summary-prompt.js";
import { FACET_TAGS, inTitle, notAFacet, shownTags, tagCounts, tagVocabulary, VOCABULARY_SIZE } from "../src/core/tags.js";
import { filler, largeState, threadIdOf } from "./fixtures/large.js";

const NOW = Date.parse("2026-11-30T08:00:00Z");

function record(threadId: string, title: string, tags: string[], extra: Partial<Conversation> = {}): Conversation {
  return { threadId, title, tags, status: "active", milestones: [], spinoffs: [], createdAt: NOW - 10_000, updatedAt: NOW - 1000, ...extra };
}

function stateOf(...records: Conversation[]): StateV2 {
  const state = emptyStateV2();
  for (const conversation of records) state.conversations[conversation.threadId] = conversation;
  return state;
}

/**
 * A small shop: shop-web is on four conversations, 修复 on two, docs on two, go on two. Each
 * conversation also has tags of its own, or tags its title says.
 */
function shop(): StateV2 {
  return stateOf(
    record("login", "修复登录页在窄屏下错位", ["登录页", "shop-web", "PR #42", "修复"]),
    record("coupon", "购物车加优惠券", ["shop-web", "修复", "优惠券接口"]),
    record("deploy", "Update the shop-web deploy guide", ["shop-web", "deploy", "docs"]),
    record("pinyin", "Search supports pinyin", ["docs", "go"]),
    record("google", "Fix the Google sign-in button", ["go"]),
    record("mine", "检查登录页按钮", ["私人清单", "登录页", "shop-web"], { pinned: { tags: true } }),
  );
}

const sourcesOf = (state: StateV2, drafts: Record<string, DraftFacts> = {}): ViewSources => ({
  state,
  info: {},
  parents: {},
  draftOf: (threadId) => drafts[threadId],
});
const shownOf = (state: StateV2, threadId: string, drafts?: Record<string, DraftFacts>) => conversationView(threadId, sourcesOf(state, drafts)).shownTags;

describe("the tags a view shows", () => {
  it("are those another conversation shares too", () => {
    const state = shop();
    // shop-web is on four more conversations, 修复 on one more; 优惠券接口 is nobody else's.
    expect(shownOf(state, "coupon")).toEqual(["shop-web", "修复"]);
    expect(conversationView("coupon", sourcesOf(state)).tags).toEqual(["shop-web", "修复", "优惠券接口"]);
  });

  it("leave out what the title says already, a Latin word only as a whole word", () => {
    const state = shop();
    // Its title says 修复 and 登录页, and PR #42 is nobody else's: only shop-web is left.
    expect(shownOf(state, "login")).toEqual(["shop-web"]);
    // shop-web and deploy are words of its title; docs is shared with another conversation.
    expect(shownOf(state, "deploy")).toEqual(["docs"]);
    // "go" is not the word "Google".
    expect(shownOf(state, "google")).toEqual(["go"]);
    expect(inTitle("登录页", "修复登录页在窄屏下错位")).toBe(true);
    expect(inTitle("shop  web", "The Shop Web store")).toBe(true);
    expect(inTitle("shop-web", "Update the shop-web deploy guide")).toBe(true);
    expect(inTitle("shopweb", "the shop web store")).toBe(false);
    expect(inTitle("login-page", "Fix the login page layout on narrow screens")).toBe(true);
    expect(inTitle("claude code", "Claude-Code 插件")).toBe(true);
    expect(inTitle("go", "Fix the Google sign-in button")).toBe(false);
    expect(inTitle("PR #42", "回复 PR #420 的评审")).toBe(false);
    expect(inTitle("PR #42", "回复 PR #42 的评审")).toBe(true);
  });

  it("count every tag the user set by hand, shared or not, in the title or not", () => {
    const state = shop();
    // Set by hand: all three count; the two most shared show (shop-web on four others, 登录页 on one).
    expect(shownOf(state, "mine")).toEqual(["shop-web", "登录页"]);
    state.conversations.mine!.tags = ["私人清单"];
    expect(shownOf(state, "mine")).toEqual(["私人清单"]);
    // The same tags not set by hand: a tag nobody else has does not show.
    delete state.conversations.mine!.pinned;
    expect(shownOf(state, "mine")).toEqual([]);
  });

  it("are never a PR or issue number or a version, even when a parent and its child share one", () => {
    const state = stateOf(
      record("parent", "回复评审意见", ["PR #42", "v0.10.3", "shop-web"]),
      record("child", "补充截图对比", ["PR #42", "v0.10.3", "shop-web"]),
    );
    expect(shownOf(state, "parent")).toEqual(["shop-web"]);
    // Set by hand, a number shows: the user asked for it.
    state.conversations.child!.pinned = { tags: true };
    expect(shownOf(state, "child")).toEqual(["PR #42", "v0.10.3"]);
  });

  it("are never a tag that carries a PR or issue reference, wherever it sits in the tag; words with digits stay", () => {
    const shared = ["shop-web #42", "shop-web#42", "PR 42 review", "ipv6", "web3"];
    const state = stateOf(record("parent", "回复评审意见", [...shared, "python3"]), record("child", "补充截图对比", [...shared, "python3"]));
    // The three that name #42 do not show; of the words with digits, the first two shared ones do.
    expect(shownOf(state, "parent")).toEqual(["ipv6", "web3"]);
    state.conversations.parent!.tags = ["shop-web #42", "PR 42 review", "python3"];
    expect(shownOf(state, "parent")).toEqual(["python3"]);
    // Set by hand, they show: the user asked for them (the two the parent shares too come first).
    state.conversations.child!.pinned = { tags: true };
    expect(shownOf(state, "child")).toEqual(["shop-web #42", "PR 42 review"]);
    for (const tag of ["shop-web #42", "shop-web#42", "owner/repo#42", "o/r#42", "PR 42 review", "review PR42", "pr-42", "fix_pr_42", "修复PR42", "Issue #7 回归", "issue-57", "bug 12", "MR !3", "GH-42", "pull request 42", "o/r/pull/42", "o/r/issues/7", "#42号"])
      expect(notAFacet(tag), tag).toBe(true);
    // Words that carry digits, versions inside a longer name, a language with its version, a colour.
    for (const tag of ["ipv6", "web3", "python3", "python3.11", "h264", "react-18", "第三章v2", "C#10", "F# 8", "#3d7682", "PR review", "pr-review", "issue-tracker", "sprint 3", "gh-pages", "bugfix"])
      expect(notAFacet(tag), tag).toBe(false);
  });

  it("are two at most, the most shared first, equally shared ones in their own order", () => {
    const others = [
      record("o1", "一", ["c", "b", "a"]),
      record("o2", "二", ["c", "b"]),
      record("o3", "三", ["c", "d"]),
    ];
    const state = stateOf(record("me", "我", ["a", "b", "c", "d"]), ...others);
    expect(shownOf(state, "me")).toEqual(["c", "b"]);
    expect(FACET_TAGS).toBe(2);
    // a and d are both on one other conversation: the first of them in the list goes first.
    expect(shownTags(["d", "a"], "", tagCounts(state.conversations))).toEqual(["d", "a"]);
    expect(shownTags(["a", "d"], "", tagCounts(state.conversations))).toEqual(["a", "d"]);
  });

  it("follow the same rule for drafts, whose tags are on no record", () => {
    const state = shop();
    const drafts: Record<string, DraftFacts> = {
      fresh: { title: "首页加载太慢", workspace: "shop-web", refs: [] },
      named: { title: "shop-web 首页加载太慢", workspace: "shop-web", refs: [] },
      lonely: { title: "整理笔记", workspace: "notes-repo", refs: [] },
    };
    // One other conversation with the tag is enough for a draft: it is no record itself.
    expect(conversationView("fresh", sourcesOf(state, drafts))).toMatchObject({ draft: true, tags: ["shop-web"], shownTags: ["shop-web"] });
    expect(shownOf(state, "named", drafts)).toEqual([]);
    expect(shownOf(state, "lonely", drafts)).toEqual([]);
    expect(shownOf(state, "nothing-known", drafts)).toEqual([]);
  });

  it("are counted once for every view made from the same state, and again after an edit", () => {
    const state = shop();
    const counts = tagCounts(state.conversations);
    expect(tagCounts(state.conversations)).toBe(counts);
    conversationView("login", sourcesOf(state));
    expect(tagCounts(state.conversations)).toBe(counts);
    // An edit replaces the tags: the next view counts again and sees it.
    setTags(state, "pinyin", "notes", { now: NOW });
    expect(tagCounts(state.conversations)).not.toBe(counts);
    expect(shownOf(state, "deploy")).toEqual([]);
    // A conversation added or removed is seen too.
    state.conversations.extra = record("extra", "又一个", ["docs"]);
    expect(shownOf(state, "deploy")).toEqual(["docs"]);
    delete state.conversations.extra;
    expect(shownOf(state, "deploy")).toEqual([]);
  });

  it("stay fast at 2,000 conversations", () => {
    const state = largeState({ count: 2000, now: NOW });
    const sources = sourcesOf(state);
    const t0 = performance.now();
    let shown = 0;
    for (let i = 0; i < 2000; i++) shown += conversationView(threadIdOf(i), sources).shownTags?.length ?? 0;
    const ms = performance.now() - t0;
    console.info(`2000 views of 2000 conversations with their shown tags: ${Math.round(ms)} ms`);
    expect(shown).toBe(4000);
    expect(ms).toBeLessThan(5000);
  });
});

describe("the snapshot, when it sends outlines", () => {
  function snapshotOf(state: StateV2, budget: number) {
    return fitSnapshot(
      {
        version: "v1",
        state,
        info: {},
        settings: { ...DEFAULT_SETTINGS },
        command: "/x/mainline",
        alerts: [],
        parents: {},
        summarizer: { running: 0, queued: 0, today: { count: 0, limit: 200, calls: { claude: { auto: 0, manual: 0, backfill: 0 }, codex: { auto: 0, manual: 0, backfill: 0 } } } },
        workspaces: {},
        favorites: 0,
      },
      budget,
    );
  }

  it("keeps the tags that can show, so views made from it show what the backend's do", () => {
    // Forty heavy conversations: finished ones go as outlines first.
    const heavy = (i: number, tags: string[], extra: Partial<Conversation> = {}) =>
      record(`c${i}`, `对话 ${i}`, tags, {
        status: i < 30 ? "done" : "active",
        updatedAt: NOW - (40 - i) * 60_000,
        milestones: [{ id: "m1", title: filler(40), state: "current", tasks: Array.from({ length: 6 }, (_, t) => ({ id: `t${t}`, text: filler(100), done: false, at: NOW })) }],
        ...extra,
      });
    const records = Array.from({ length: 40 }, (_, i) => heavy(i, [i % 2 ? "shop-web" : "docs-site", `只属于 ${i}`, i % 5 === 0 ? "修复" : `另一个 ${i}`]));
    // Set by hand, finished and old: an outline, with all its tags.
    records[0] = heavy(0, ["手选的", "docs-site"], { pinned: { tags: true } });
    // Its title says 修复: hidden there, and still counted for the others.
    records[5] = heavy(5, ["修复", "shop-web"], { title: "修复对话 5" });
    const state = stateOf(...records);
    const full = Buffer.byteLength(JSON.stringify(state));
    const snapshot = snapshotOf(state, Math.round(full * 0.6));
    const outlined = Object.keys(snapshot.outline ?? {});
    expect(outlined.length).toBeGreaterThan(5);
    expect(snapshot.omitted).toBeUndefined();
    const sent = snapshot.state!.conversations as Record<string, { tags?: string[]; pinned?: unknown }>;
    expect(sent.c0).toMatchObject({ tags: ["手选的", "docs-site"], pinned: { tags: true } });
    expect(outlined).toContain("c3");
    // A tag no other conversation has goes nowhere; the shared ones go.
    expect(sent.c3!.tags).toEqual(["shop-web"]);
    expect(sent.c5!.tags).toEqual(["修复", "shop-web"]);
    const read = normalizeStateV2(snapshot.state);
    for (const threadId of Object.keys(state.conversations)) expect(shownOf(read, threadId), threadId).toEqual(shownOf(state, threadId));
    expect(shownOf(read, "c0")).toEqual(["docs-site", "手选的"]);
    expect(shownOf(read, "c10")).toEqual(["docs-site", "修复"]);
  });
});

describe("the summarizing model", () => {
  it("is asked for 0 to 2 shared tags and short milestone titles", () => {
    expect(SUMMARY_SYSTEM).toContain("tags：0 到 2 个，每个是好几个对话共有的分面：项目或仓库");
    expect(SUMMARY_SYSTEM).toContain("先看「别的对话已经在用的标签」，有贴切的就原样照抄");
    expect(SUMMARY_SYSTEM).toContain("不要用标题里已有的词，不要 PR 或 Issue 编号、版本号、「进行中」「已完成」这类状态词，也不要只属于这个对话的具体话题");
    expect(SUMMARY_SYSTEM).toContain("拿不准就不给：没有标签比一个没人共用的标签好");
    expect(SUMMARY_SYSTEM).toContain("不超过 16 个汉字（英文不超过 8 个词）");
    expect(SUMMARY_SYSTEM).toContain("除非这个里程碑就是一次发布，不写版本号；不加括号里的状态说明");
    expect(SUMMARY_SYSTEM).not.toContain("3 到 6");
  });

  it("is given the tags other conversations use, masked, or says there are none", () => {
    const turns = [{ turn: 1, user: "帮我修登录页", agent: "好的" }];
    const given = summaryPrompt({ totalTurns: 1, turns, vocabulary: ["shop-web", "修复", "password=hunter2abc"] });
    expect(given).toContain('别的对话已经在用的标签（共用的对话从多到少）：["shop-web","修复","password=');
    expect(given).not.toContain("hunter2abc");
    expect(summaryPrompt({ totalTurns: 1, turns })).toContain("别的对话已经在用的标签（共用的对话从多到少）：（还没有）");
    expect(summaryPrompt({ totalTurns: 1, turns, vocabulary: [] })).toContain("别的对话已经在用的标签（共用的对话从多到少）：（还没有）");
  });

  it("is given the most shared tags first, then the latest, never numbers or versions, 30 at most", () => {
    const at = (minutes: number) => NOW - minutes * 60_000;
    const conversations = [
      { tags: ["shop-web", "修复", "PR #42"], updatedAt: at(50) },
      { tags: ["Shop-Web", "修复", "v0.10.3"], updatedAt: at(10) },
      { tags: ["shop-web", "docs", "#12"], updatedAt: at(40) },
      { tags: ["notes", "Issue 7", "1.2"], updatedAt: at(5) },
    ];
    // shop-web on three (spelled as the latest one has it), 修复 on two; then docs and notes, the latest first.
    expect(tagVocabulary(conversations)).toEqual(["Shop-Web", "修复", "notes", "docs"]);
    expect(tagVocabulary(conversations, 2)).toEqual(["Shop-Web", "修复"]);
    const many = Array.from({ length: 40 }, (_, i) => ({ tags: [`facet-${i}`], updatedAt: at(i) }));
    expect(tagVocabulary([...many, ...many])).toHaveLength(VOCABULARY_SIZE);
    expect(VOCABULARY_SIZE).toBe(30);
    for (const number of ["PR #42", "pr42", "Issue 7", "#12", "12", "MR !3".replace("!", "#"), "v0.10.3", "1.2", "2.0.0-beta.1"]) expect(notAFacet(number), number).toBe(true);
    for (const facet of ["shop-web", "修复", "tabpfn-3", "第三章v2", "3d", "h264"]) expect(notAFacet(facet), facet).toBe(false);
  });

  it("is never offered a tag that carries a PR or issue reference, and never keeps one it answers", () => {
    const at = (minutes: number) => NOW - minutes * 60_000;
    const conversations = [
      { tags: ["shop-web #42", "PR 42 review", "ipv6"], updatedAt: at(10) },
      { tags: ["shop-web #42", "PR 42 review", "ipv6", "shop-web#42"], updatedAt: at(20) },
      { tags: ["shop-web#42", "修复"], updatedAt: at(30) },
    ];
    expect(tagVocabulary(conversations)).toEqual(["ipv6", "修复"]);
    expect(readSummary({ title: "t", tags: ["shop-web #42", "PR 42 review", "shop-web#42", "web3", "修复"], milestones: [], finished: false })?.tags).toEqual(["web3", "修复"]);
    // A leading "#" is dropped when a tag is cleaned: "#42 review" is a reference, looked at before that.
    expect(readSummary({ title: "t", tags: ["#42 review", "#shop-web"], milestones: [], finished: false })?.tags).toEqual(["shop-web"]);
  });

  it("has its answer kept to two tags, without numbers or versions", () => {
    expect(readSummary({ title: "t", tags: ["#shop-web", "shop-web", "PR #42", "v1.2.0", "修复", "docs"], milestones: [], finished: false })?.tags).toEqual(["shop-web", "修复"]);
    expect(readSummary({ title: "t", tags: [], milestones: [], finished: false })?.tags).toEqual([]);
    expect(readSummary({ title: "t", milestones: [], finished: false })?.tags).toEqual([]);
  });
});

describe("a new summary", () => {
  const record0 = { at: NOW, model: "m" };

  it("replaces the tags of earlier summaries, one-off ones too", () => {
    const state = stateOf(record("c", "修复登录页", ["登录页", "PR #42", "窄屏断点", "shop-web"]));
    applySummary(state, "c", { title: "修复登录页", tags: ["shop-web"], milestones: [], finished: false }, record0, { now: NOW });
    expect(state.conversations.c!.tags).toEqual(["shop-web"]);
    // No tag at all is an answer too.
    applySummary(state, "c", { title: "修复登录页", tags: [], milestones: [], finished: false }, record0, { now: NOW });
    expect(state.conversations.c!.tags).toEqual([]);
  });

  it("keeps the tags the user set by hand, all of them", () => {
    const state = stateOf(record("c", "修复登录页", ["私人清单", "登录页", "a", "b"], { pinned: { tags: true } }));
    applySummary(state, "c", { title: "修复登录页", tags: ["shop-web"], milestones: [], finished: false }, record0, { now: NOW });
    expect(state.conversations.c!.tags).toEqual(["私人清单", "登录页", "a", "b"]);
  });
});

describe("what an agent reads", () => {
  const options = { cli: "/x/mainline", policy: "ask" as const, locale: "zh-CN" as const };

  it("prints the shown tags only, in the context line and a draft's line", () => {
    const state = shop();
    expect(agentContextV2(conversationView("coupon", sourcesOf(state)), options).split("\n")[0]).toBe("【主线】本对话：「购物车加优惠券」 #shop-web #修复");
    expect(agentContextV2(conversationView("login", sourcesOf(state)), options).split("\n")[0]).toBe("【主线】本对话：「修复登录页在窄屏下错位」 #shop-web");
    expect(agentContextV2(conversationView("deploy", sourcesOf(state)), { ...options, locale: "en" }).split("\n")[0]).toBe('[Mainline] This conversation: "Update the shop-web deploy guide" #docs');
    // Without shown tags, no tags at all.
    state.conversations.google!.tags = ["Google"];
    expect(agentContextV2(conversationView("google", sourcesOf(state)), options).split("\n")[0]).toBe("【主线】本对话：「Fix the Google sign-in button」");
    const drafts = { fresh: { title: "首页加载太慢", workspace: "shop-web", refs: [] }, lonely: { title: "整理笔记", workspace: "notes-repo", refs: [] } };
    expect(agentContextV2(conversationView("fresh", sourcesOf(state, drafts)), options)).toContain("草稿：「首页加载太慢」 #shop-web\n");
    expect(agentContextV2(conversationView("lonely", sourcesOf(state, drafts)), options)).toContain("草稿：「整理笔记」\n");
    // The status line never had tags.
    expect(statusLineV2(conversationView("login", sourcesOf(state)), "zh-CN")).toBe("【主线】「修复登录页在窄屏下错位」");
  });

  it("is asked for 0 to 2 shared facets when it keeps the tags itself", () => {
    const view = conversationView("login", sourcesOf(shop()));
    const zh = agentRulesV2(view, options);
    const en = agentRulesV2(view, { ...options, locale: "en" });
    expect(zh).toContain('标签 0–2 个，用别的对话也在用的分面（项目或仓库、工作类型），不用标题里的词、编号、版本号和状态词：mainline tags "a,b"');
    expect(en).toContain("Tags: 0–2 facets other conversations use too (project or repository, kind of work), never words of the title, numbers, versions or state words");
    const draft = agentRulesV2(conversationView("nothing", sourcesOf(shop())), options);
    expect(draft).toContain('mainline new "具体标题" --tags "a,b"');
    expect(draft).toContain("标签 0–2 个，用别的对话也在用的分面");
    for (const text of [zh, en, draft]) expect(text).not.toMatch(/3–6|3-6|a,b,c/u);
  });

  it("finds the same rule in mainline --help", async () => {
    let out = "";
    expect(await run(["--help"], { env: {}, stdout: (text) => void (out += text), stderr: () => undefined })).toBe(0);
    expect(out).toContain('mainline tags "a,b" | tags add <t…> | tags remove <t…>');
    expect(out.replace(/\s+/gu, " ")).toContain(
      "Set the tags: 0–2 facets other conversations use too (project or repository, kind of work), never words of the title, numbers, versions or state words. Only tags another conversation shares are shown; mainline find finds every one",
    );
    expect(out).not.toMatch(/3–6|a,b,c/u);
  });
});

describe("search", () => {
  it("still finds a conversation by a tag it does not show", () => {
    const state = shop();
    const sources = sourcesOf(state);
    const [hit] = searchConversations({ sources, index: emptyIndex(), query: "优惠券接口" });
    expect(hit).toMatchObject({ threadId: "coupon", match: { field: "tag", text: "优惠券接口" }, shownTags: ["shop-web", "修复"] });
    expect(hit!.tags).toContain("优惠券接口");
    // An old one-off tag, such as a PR number, too.
    expect(searchConversations({ sources, index: emptyIndex(), query: "PR #42" })[0]).toMatchObject({ threadId: "login", match: { field: "tag" } });
  });
});
