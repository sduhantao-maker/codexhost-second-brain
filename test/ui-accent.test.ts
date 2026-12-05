// @vitest-environment jsdom
/**
 * One highlight colour per accent choice, and everything highlighted takes it
 * (docs/superpowers/specs/2026-11-30-terminal-style-design.md, "Tokens"): on the hover card, the
 * field labels, the current milestone after 现在, the running state (its word and its dot matrix),
 * "PR/Issue N" lit with its square, the news square of the band, the spin-off label, "+ 子对话" and
 * "↻ 凝练", a PR's number; beside the sidebar, the ■ N chip and the square on a row. Fills take
 * the accent's fill. Nothing highlighted is plain text colour in one choice and coloured in another:
 * each is walked in each of the four choices, light and dark, and must compute to that choice's
 * --sb-accent. The surfaces put the choice on their root from the settings the snapshot carries.
 *
 * jsdom applies the style sheet's rules and the custom properties, but leaves var() in a
 * property's value: `resolved` substitutes them the way a browser would.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { ConversationView } from "../src/core/conversation-view.js";
import { ACCENTS, type Accent } from "../src/core/model.js";
import { builder } from "../src/ui/dom.js";
import { cardNodes, COMPOSE_IDLE, type CardActions, type CardContext } from "../src/ui/hover/card.js";
import { hoverStrings } from "../src/ui/hover/strings.js";
import { HOVER_CSS } from "../src/ui/hover/styles.js";
import { ACCENT_SETS, applyLook } from "../src/ui/tokens.js";
import { NOW, ref42, sampleView, T } from "./fixtures/v2.js";

const actions: CardActions = {
  open: () => undefined,
  expand: () => undefined,
  disclose: () => undefined,
  clip: () => undefined,
  followed: () => undefined,
  compose: () => undefined,
  type: () => undefined,
  attach: () => undefined,
  detach: () => undefined,
  spawn: () => undefined,
  keep: () => undefined,
  dismiss: () => undefined,
  seen: () => undefined,
  summarize: () => undefined,
};

/** A property's value as a browser computes it: var() substituted from the custom properties the element has. */
function resolved(element: Element, property: string): string {
  const style = getComputedStyle(element);
  let value = style.getPropertyValue(property).trim();
  for (let round = 0; round < 8 && /var\(/u.test(value); round += 1) value = value.replace(/var\((--[\w-]+)\)/gu, (_, name: string) => style.getPropertyValue(name).trim());
  return value.toLowerCase();
}

/** The running conversation of the samples with a current milestone, a task in progress, a PR with news and an open spin-off. */
function liveView(): ConversationView {
  const view = sampleView(T.main);
  return {
    ...view,
    threadStatus: "running",
    refs: [{ ...ref42, activity: { at: NOW - 60_000, reason: "comment", unseen: true } }],
    spinoffs: [{ id: "s1", text: "注册页也有同样的错位", at: NOW - 120_000, state: "open" }],
    workspace: "shop-web",
  };
}

const mounted: HTMLElement[] = [];
afterEach(() => {
  for (const host of mounted.splice(0)) host.remove();
});

/** The hover card's overlay as startHover builds it: its shadow root, the card, the ■ N chip and a row's square. */
function overlay(accent: Accent | undefined, scheme: "light" | "dark", open: CardContext["open"] = null) {
  const h = builder(document);
  const host = document.createElement("div");
  document.body.append(host);
  mounted.push(host);
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = HOVER_CSS;
  const root = h("div", { class: "root", attrs: { "data-scheme": scheme } });
  applyLook(root, accent === undefined ? undefined : { accent });
  const card = h("div", { class: "card" });
  card.append(...cardNodes({ kind: "view", view: liveView() }, { h, t: hoverStrings("zh-CN"), now: NOW, expanded: new Set(), actions, compose: COMPOSE_IDLE, open }));
  const summary = h("button", { class: "summary", attrs: { type: "button" } }, h("span", { class: "pix" }), h("span", { text: "2" }));
  const marker = h("div", { class: "news-marker" });
  root.append(card, summary, marker);
  shadow.append(style, root);
  return { root, card, summary, marker };
}

describe("the highlight on the hover card and beside the sidebar", () => {
  it.each(ACCENTS.flatMap((accent) => (["light", "dark"] as const).map((scheme) => [accent, scheme] as const)))("is the one colour of %s (%s) for everything highlighted", (accent, scheme) => {
    const { root, card, summary, marker } = overlay(accent, scheme);
    const highlight = ACCENT_SETS[accent][scheme].accent;
    expect(root.getAttribute("data-accent")).toBe(accent);
    const one = (selector: string, scope: ParentNode = card) => {
      const element = scope.querySelector(selector);
      if (!element) throw new Error(`No ${selector}`);
      return element;
    };
    const colored: Array<[string, Element]> = [
      ...[...card.querySelectorAll(".glance dt")].map((label) => [`label ${label.textContent}`, label] as [string, Element]),
      ["the current milestone after 现在", one('[data-role="now"] .now-title')],
      ["the folder label", one(".folder-label")],
      ["the running state", one('.state[data-state="running"]')],
      ["the running state's word", one('.state[data-state="running"] .word')],
      ['"PR/Issue N" lit', one('button.disclose[data-disclose="refs"][data-news]')],
      ['"PR/Issue N" lit: its count', one('button.disclose[data-news] .count')],
      ["the spin-off label", one(".spinoff-label")],
      ['"+ 子对话"', one(".compose-open")],
      ['"↻ 凝练"', one(".resummarize")],
      ["the ■ N chip", summary],
    ];
    expect(colored.filter(([what]) => what.startsWith("label ")).length).toBeGreaterThanOrEqual(3);
    for (const [what, element] of colored) expect(resolved(element, "color"), `${accent} ${scheme}: ${what}`).toBe(highlight);
    // The folder's name is no highlight: it takes the text colour, as what a glance label labels.
    expect(resolved(one(".folder-text"), "color"), `${accent} ${scheme}: the folder name`).toBe(resolved(one('[data-role="next"] + dd, dd[data-role="next"]'), "color"));
    const filled: Array<[string, Element]> = [
      ['the square of "PR/Issue N" lit', one("button.disclose[data-news] .pix")],
      ["the news band's square", one(".news .pix")],
      ["a lit cell of the dot matrix", one('.state[data-state="running"] .dots i[data-i="0"]')],
      ["the ■ N chip's square", one(".pix", summary)],
      ["the square on a row", marker],
    ];
    for (const [what, element] of filled) expect(resolved(element, "background-color"), `${accent} ${scheme}: ${what}`).toBe(highlight);
    // The progress rail is a fill: the accent's own fill (ink: ink, not the violet).
    expect(resolved(one(".rail > b"), "background-color"), `${accent} ${scheme}: the rail`).toBe(ACCENT_SETS[accent][scheme]["accent-fill"]);
    // The task after the current milestone keeps the text colour, as the rows of the glance do.
    expect(resolved(one('dd[data-role="now"] .now-task'), "color")).toBe(resolved(one('dd[data-role="next"]'), "color"));
    expect(resolved(one('dd[data-role="next"]'), "color")).not.toBe(highlight);
  });

  it("lights a PR's number and its news square in the opened section too, and the current milestone of the tree, in every choice", () => {
    for (const accent of ACCENTS) {
      const { card } = overlay(accent, "light", "refs");
      const highlight = ACCENT_SETS[accent].light.accent;
      expect(resolved(card.querySelector('[data-section="refs"] .ref-number')!, "color"), accent).toBe(highlight);
      expect(resolved(card.querySelector('[data-section="refs"] .ref-news .pix')!, "background-color"), accent).toBe(highlight);
      const tree = overlay(accent, "dark", "milestones").card;
      expect(resolved(tree.querySelector('.ms[data-state="current"] .ms-title')!, "color"), accent).toBe(ACCENT_SETS[accent].dark.accent);
      expect(resolved(tree.querySelector('.ms[data-state="current"] > .mark')!, "color"), accent).toBe(ACCENT_SETS[accent].dark.accent);
    }
  });

  it("is cyan when the settings name no accent, or one this version does not know", () => {
    for (const settings of [undefined, { accent: "teal" as unknown as Accent }]) {
      const root = document.createElement("div");
      applyLook(root, settings);
      expect(root.getAttribute("data-accent")).toBe("cyan");
      expect(root.getAttribute("data-glass")).toBe("on");
    }
    const { card } = overlay(undefined, "dark");
    expect(resolved(card.querySelector(".glance dt")!, "color")).toBe(ACCENT_SETS.cyan.dark.accent);
    const off = document.createElement("div");
    applyLook(off, { accent: "amber", glass: false });
    expect([off.getAttribute("data-accent"), off.getAttribute("data-glass")]).toEqual(["amber", "off"]);
  });
});
