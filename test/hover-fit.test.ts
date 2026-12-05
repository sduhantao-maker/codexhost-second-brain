// @vitest-environment jsdom
/**
 * The hover card's polish (docs/superpowers/specs/2026-11-30-terminal-style-design.md, "The hover
 * card"): the footer never wraps, and its tags take what room is left, cut as a whole (their list in
 * a tooltip then) or left out below about six characters; "PR/Issue N" lights up while any of them
 * has unseen news, and the opened section shows that news with "Got it"; a cut parent's title opens
 * in full beside the row that opens the parent; closed and reopened are said in both languages.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConversationView } from "../src/core/conversation-view.js";
import { pageStrings } from "../src/page/strings.js";
import { builder } from "../src/ui/dom.js";
import { cardNodes, COMPOSE_IDLE, fitCard, TAGS_MIN_WIDTH, type CardActions, type CardContext } from "../src/ui/hover/card.js";
import { hoverStrings } from "../src/ui/hover/strings.js";
import { CARD_CSS } from "../src/ui/hover/styles.js";
import { strings } from "../src/ui/i18n.js";
import { NOW, ref42, sampleView, T } from "./fixtures/v2.js";

function actionsSpy(): CardActions & { calls: Array<[string, unknown]> } {
  const calls: Array<[string, unknown]> = [];
  const record = (name: string) => (value?: unknown) => void calls.push([name, value]);
  return {
    calls,
    open: record("open"),
    expand: record("expand"),
    disclose: record("disclose"),
    clip: record("clip"),
    followed: record("followed"),
    compose: record("compose"),
    type: record("type"),
    attach: record("attach"),
    detach: record("detach"),
    spawn: record("spawn"),
    keep: record("keep"),
    dismiss: record("dismiss"),
    seen: record("seen"),
    summarize: record("summarize"),
  };
}

function render(view: ConversationView, extra: Partial<CardContext> = {}, locale: "zh-CN" | "en" = "zh-CN") {
  const actions = actionsSpy();
  const h = builder(document);
  const card = h("div", { class: "card" });
  const ctx: CardContext = { h, t: hoverStrings(locale), now: NOW, expanded: new Set(), actions, compose: COMPOSE_IDLE, ...extra };
  card.append(...cardNodes({ kind: "view", view }, ctx));
  document.body.append(card);
  return { card, actions, ctx };
}

const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore();
  document.body.replaceChildren();
});

/** Lays the card out as `sizes` say, per element: what a browser would measure. */
function layout(sizes: (element: HTMLElement) => Partial<Record<"clientWidth" | "scrollWidth" | "clientHeight" | "scrollHeight", number>>): void {
  for (const property of ["clientWidth", "scrollWidth", "clientHeight", "scrollHeight"] as const)
    spies.push(vi.spyOn(HTMLElement.prototype, property, "get").mockImplementation(function (this: HTMLElement) {
      return sizes(this)[property] ?? 0;
    }));
}

const withTags = (tags: string[]): ConversationView => ({ ...sampleView(T.main), shownTags: tags });

describe("the footer", () => {
  it("keeps + 子对话 and ↻ 凝练 on one line each, and never wraps", () => {
    const { card } = render(withTags(["shop-web", "bugfix"]));
    const foot = card.querySelector(".foot")!;
    expect([...foot.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["+ 子对话", "↻ 凝练"]);
    expect(CARD_CSS).toMatch(/\n\.card \.foot \{[^}]*flex-wrap: nowrap;/u);
    expect(CARD_CSS).toMatch(/\n\.card \.foot > button \{\s*flex: none;\s*white-space: nowrap;\s*\}/u);
    expect(CARD_CSS).toMatch(/\n\.card \.foot \.tags \{[^}]*min-width: 0;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/u);
  });

  it("gives the tags what room is left: in full without a tooltip, cut with their whole list in one, left out below about six characters", () => {
    const { card, ctx } = render(withTags(["shop-web", "bugfix"]));
    const tags = () => card.querySelector<HTMLElement>(".foot .tags")!;
    expect(tags().dataset.full).toBe("#shop-web #bugfix");
    let room = 200;
    layout((element) => (element.classList.contains("foot") ? { clientWidth: 312 } : element.classList.contains("tags") ? { clientWidth: Math.min(room, 140), scrollWidth: 140 } : {}));
    fitCard(card, ctx);
    expect([tags().hidden, tags().title]).toEqual([false, ""]);
    room = 90;
    fitCard(card, ctx);
    expect([tags().hidden, tags().title]).toEqual([false, "#shop-web #bugfix"]);
    room = TAGS_MIN_WIDTH - 1;
    fitCard(card, ctx);
    expect(tags().hidden).toBe(true);
    // More room again (a wider window): they come back.
    room = 200;
    fitCard(card, ctx);
    expect([tags().hidden, tags().title]).toEqual([false, ""]);
  });

  it("keeps one short tag that fits in full, though it is narrower than six characters", () => {
    const { card, ctx } = render(withTags(["修复"]));
    const tags = () => card.querySelector<HTMLElement>(".foot .tags")!;
    // "#修复" takes 30 px and has all of it: nothing is cut, so nothing is left out.
    layout((element) => (element.classList.contains("foot") ? { clientWidth: 312 } : element.classList.contains("tags") ? { clientWidth: 30, scrollWidth: 30 } : {}));
    fitCard(card, ctx);
    expect([tags().hidden, tags().title]).toEqual([false, ""]);
  });

  it("measures nothing where nothing is laid out", () => {
    const { card, ctx } = render(withTags(["shop-web"]));
    fitCard(card, ctx);
    expect(card.querySelector<HTMLElement>(".foot .tags")!.hidden).toBe(false);
    expect(card.querySelector("button.clip, .clip-more")).toBeNull();
  });
});

describe('"PR/Issue N"', () => {
  const news = { ...ref42, activity: { at: NOW - 8 * 60_000, reason: "closed", unseen: true } };
  const quiet = { ...ref42, key: "acme/widgets#7", number: 7, title: "docs", activity: { at: NOW - 3_600_000, reason: "comment", unseen: false } };

  it("lights up with the news square while any PR or issue the card lists has unseen news, and says so to screen readers", () => {
    const lit = render({ ...sampleView(T.main), refs: [quiet, news] }).card.querySelector<HTMLElement>('button[data-disclose="refs"]')!;
    expect(lit.hasAttribute("data-news")).toBe(true);
    expect(lit.querySelector(".g + .pix + .label")?.textContent).toBe("PR/Issue");
    expect(lit.querySelector(".count")?.textContent).toBe("2");
    expect(lit.querySelector(".sr-only")?.textContent).toBe("有新动态");
    const dim = render({ ...sampleView(T.main), refs: [quiet] }).card.querySelector<HTMLElement>('button[data-disclose="refs"]')!;
    expect(dim.hasAttribute("data-news")).toBe(false);
    expect(dim.querySelector(".pix, .sr-only")).toBeNull();
  });

  it("opened, puts the one with news first, with its square, what happened, its age and Got it", () => {
    const { card, actions } = render({ ...sampleView(T.main), refs: [quiet, news] }, { open: "refs" });
    const rows = [...card.querySelectorAll<HTMLElement>('[data-section="refs"] .ref')];
    expect(rows.map((row) => row.dataset.ref)).toEqual([news.key, quiet.key]);
    const line = rows[0]!.querySelector(".ref-news")!;
    expect([line.querySelector(".pix") !== null, line.querySelector(".ref-what")?.textContent, line.querySelector(".ref-age")?.textContent, line.querySelector("button")?.textContent]).toEqual([
      true,
      "已关闭",
      "8m",
      "知道了",
    ]);
    expect(rows[1]!.querySelector(".ref-news")).toBeNull();
    line.querySelector<HTMLButtonElement>("button.seen")!.click();
    expect(actions.calls).toContainEqual(["seen", news.key]);
    // Following the link marks it seen too.
    rows[0]!.querySelector<HTMLAnchorElement>("a.ref-link")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(actions.calls.filter(([name]) => name === "seen")).toHaveLength(2);
  });
});

describe("a cut parent's title", () => {
  it("opens in full from a small button beside the row, which itself still opens the parent", () => {
    const view: ConversationView = { ...sampleView(T.child) };
    expect(view.parent).toBeDefined();
    const { card, ctx, actions } = render(view);
    layout((element) => (element.dataset.clamp === "parent" ? { clientHeight: 40, scrollHeight: 80 } : {}));
    fitCard(card, ctx);
    const more = card.querySelector<HTMLButtonElement>('[data-role="parent"] .clip-more')!;
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(more.getAttribute("aria-label")).toBe(`来自：${view.parent!.title}（显示全部）`);
    more.click();
    expect(actions.calls).toContainEqual(["clip", "parent"]);
    card.querySelector<HTMLButtonElement>("button.rel")!.click();
    expect(actions.calls).toContainEqual(["open", view.parent!.threadId]);
    // Opened: the whole title, and the same button closes it.
    const open = render(view, { opened: new Set(["parent"]) }).card;
    expect(open.querySelector('[data-role="parent"] .rel-title')!.classList.contains("open")).toBe(true);
    expect(open.querySelector('[data-role="parent"] .clip-more')!.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("closed and reopened", () => {
  it("are said wherever a reason is, in both languages", () => {
    for (const [locale, closed, reopened] of [
      ["zh-CN", "已关闭", "重新打开"],
      ["en", "Closed", "Reopened"],
    ] as const) {
      expect([hoverStrings(locale).reason("closed"), hoverStrings(locale).reason("reopened")]).toEqual([closed, reopened]);
      expect([pageStrings(locale).reason("closed"), pageStrings(locale).reason("reopened")]).toEqual([closed, reopened]);
      expect([strings(locale).reason("closed"), strings(locale).reason("reopened")]).toEqual([closed, reopened]);
    }
  });
});
