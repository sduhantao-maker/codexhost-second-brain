// @vitest-environment jsdom
/**
 * The overview's one highlight per accent choice (docs/superpowers/specs/2026-11-30-terminal-style-design.md,
 * "Tokens"): the active tab's underline and the keyboard cursor's bar, section and field labels, the
 * running state, news (the reason in "Needs you", the lit count of the PR tab and its square, the
 * heading of an expanded row's PRs and issues), the current milestone of an expanded row, links and
 * actions ("Go", "Summarize again", a conversation's link), a PR's number, the chosen swatch: each
 * computes to the chosen accent's --sb-accent, in each of the four choices, light and dark. The page
 * takes the choice from its settings and follows a change at once. Fills take the accent's fill.
 *
 * jsdom applies the style sheet's rules and the custom properties, but leaves var() in a value:
 * `resolved` substitutes them the way a browser would.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ACCENTS, type Accent } from "../src/core/model.js";
import type { PageApi } from "../src/host/types.js";
import { mount as mountPage } from "../src/page/index.js";
import { ACCENT_SETS } from "../src/ui/tokens.js";
import { ref42, refWidgets, sampleSnapshot, sampleView, T } from "./fixtures/v2.js";

const css = readFileSync(path.resolve(import.meta.dirname, "../src/page/style.css"), "utf8");

beforeAll(() => {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
});

function resolved(element: Element, property: string): string {
  const style = getComputedStyle(element);
  let value = style.getPropertyValue(property).trim();
  for (let round = 0; round < 8 && /var\(/u.test(value); round += 1) value = value.replace(/var\((--[\w-]+)\)/gu, (_, name: string) => style.getPropertyValue(name).trim());
  return value.toLowerCase();
}

const disposers: Array<() => void> = [];
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.replaceChildren();
});

async function flush(): Promise<void> {
  for (let round = 0; round < 4; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** The page with this accent in its settings; `changeTo` hands a new set of settings to the page, as the host does. */
async function page(accent: Accent | undefined, scheme: "light" | "dark") {
  let onChange: ((values: Record<string, unknown>) => void) | undefined;
  const api: PageApi = {
    id: "second-brain",
    apiVersion: 1,
    hostTarget: "desktop",
    locale: "zh-CN",
    onLocaleChange: () => () => undefined,
    colorScheme: scheme,
    onColorSchemeChange: () => () => undefined,
    signal: new AbortController().signal,
    storage: {
      get: async () => (accent ? { accent } : {}),
      set: async (values) => values,
      onChange: (listener) => {
        onChange = listener;
        return () => undefined;
      },
    },
    backend: {
      invoke: vi.fn(async (method: string, params?: unknown) => {
        if (method === "snapshot") return sampleSnapshot();
        if (method === "conversation") return sampleView((params as { threadId: string }).threadId);
        if (method === "refs.list")
          return { status: { conversations: { scanned: 2, listed: 2, done: true, unreadable: 0 }, refs: 2, github: { enabled: true, lastPollAt: Date.now() } }, refs: [ref42, refWidgets] };
        if (method === "integration.status") return [];
        return { ok: true };
      }),
    },
  };
  const root = document.createElement("div");
  document.body.append(root);
  disposers.push(await mountPage(root, api));
  await flush();
  return { root, changeTo: (values: Record<string, unknown>) => onChange?.(values) };
}

const one = (scope: ParentNode, selector: string) => {
  const element = scope.querySelector(selector);
  if (!element) throw new Error(`No ${selector}`);
  return element;
};

const click = async (element: Element) => {
  (element as HTMLElement).click();
  await flush();
};

describe("the overview's highlight", () => {
  it.each(ACCENTS.flatMap((accent) => (["light", "dark"] as const).map((scheme) => [accent, scheme] as const)))("is the one colour of %s (%s) for everything highlighted", async (accent, scheme) => {
    const { root } = await page(accent, scheme);
    const highlight = ACCENT_SETS[accent][scheme].accent;
    const container = one(root, ".mlp");
    expect(container.getAttribute("data-accent")).toBe(accent);

    // Conversations: the cursor on the first row of "Needs you" (j), a row opened.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true, cancelable: true }));
    await click(one(root, `.mlp-node[data-thread-id="${T.main}"] > .mlp-row`));
    const detail = one(root, `.mlp-node[data-thread-id="${T.main}"] > .mlp-detail`);
    const colored: Array<[string, Element]> = [
      ['"Needs you"', one(root, ".mlp-sec-needs .mlp-sec-name")],
      ["a group's heading", one(root, ".mlp-bucket-title")],
      ["the news in Needs you", one(root, '.mlp-why[data-need="news"]')],
      ["the running state", one(root, '.mlp-row .mlp-glyph[data-state="running"]')],
      ["the lit count of the PR tab", one(root, '.mlp-tab[data-news] .mlp-tab-count')],
      ["Go on a row", one(root, ".mlp-row-open")],
      ["the heading of the expanded row's milestones", one(detail, "h3")],
      ["the current milestone", one(detail, '.mlp-ms[data-state="current"] .mlp-ms-title')],
      ["a field label (最近请求)", one(detail, ".mlp-field-label")],
      ["Go in the details", one(detail, ".mlp-primary")],
      ["Summarize again", one(detail, '[data-key^="resummarize:"]')],
      ["the status label", one(detail, ".mlp-detail-foot > .mlp-label")],
      ["the heading of its PRs and issues, lit", one(detail, "h3[data-news]")],
    ];
    for (const [what, element] of colored) expect(resolved(element, "color"), `${accent} ${scheme}: ${what}`).toBe(highlight);
    const lines: Array<[string, Element, string]> = [
      ["the active tab's underline", one(root, '.mlp-tab[aria-selected="true"]'), "border-bottom-color"],
      ["the cursor's bar", one(root, "[data-cursor]"), "border-left-color"],
    ];
    for (const [what, element, property] of lines) expect(resolved(element, property), `${accent} ${scheme}: ${what}`).toBe(highlight);
    for (const [what, element] of [["the PR tab's square", one(root, ".mlp-tab[data-news] .mlp-pix")], ["the square of the lit heading", one(detail, "h3[data-news] .mlp-pix")]] as const)
      expect(resolved(element, "background-color"), `${accent} ${scheme}: ${what}`).toBe(highlight);
    // A bar is a fill: the accent's fill (ink: ink).
    expect(resolved(one(root, ".mlp-bar > i"), "background-color")).toBe(ACCENT_SETS[accent][scheme]["accent-fill"]);

    // PRs and issues: the news group, a PR's number, its labels, the way to its conversation, Go, the order's arrow.
    await click(one(root, '[data-tab="refs"]'));
    const item = one(root, ".mlp-ref");
    const refs: Array<[string, Element]> = [
      ["the news group", one(root, '.mlp-seg[data-ref-group="news"]')],
      ["the order's direction", one(root, ".mlp-sort-dir")],
      ["a PR's number", one(item, ".mlp-ref-num")],
      ["来源对话", one(item, ".mlp-ref-from .mlp-field-label")],
      ["the conversation it came from", one(item, ".mlp-from-link")],
      ["当时的问题", one(item, ".mlp-field-row .mlp-field-label")],
      ["Go", one(item, ".mlp-go")],
    ];
    for (const [what, element] of refs) expect(resolved(element, "color"), `${accent} ${scheme}: ${what}`).toBe(highlight);

    // Settings: section and field labels, the chosen swatch.
    await click(one(root, '[data-tab="settings"]'));
    for (const [what, element] of [
      ["the integration's heading", one(root, ".mlp-integrations h2")],
      ["the look's heading", one(root, ".mlp-look-title")],
      ["a field label", one(root, ".mlp-settings .mlp-label")],
      ["the chosen swatch", one(root, '.mlp-swatch[aria-checked="true"]')],
    ] as const)
      expect(resolved(element, "color"), `${accent} ${scheme}: ${what}`).toBe(highlight);
    expect(one(root, '.mlp-swatch[aria-checked="true"]').getAttribute("data-accent")).toBe(accent);
  });

  it("follows the settings at once: a swatch or a change elsewhere repaints the page, and an unknown accent reads as cyan", async () => {
    const { root, changeTo } = await page(undefined, "light");
    const container = one(root, ".mlp");
    expect([container.getAttribute("data-accent"), container.getAttribute("data-glass")]).toEqual(["cyan", "on"]);
    await click(one(root, '[data-tab="settings"]'));
    // The swatches: one per choice, named, the chosen one checked; selecting one applies it.
    const swatches = [...root.querySelectorAll<HTMLElement>(".mlp-swatch")];
    expect(swatches.map((swatch) => [swatch.dataset.accent, swatch.textContent, swatch.getAttribute("aria-checked")])).toEqual([
      ["cyan", "青蓝", "true"],
      ["blue", "蓝", "false"],
      ["ink", "墨色", "false"],
      ["amber", "橙棕", "false"],
    ]);
    expect(one(root, ".mlp-swatches").getAttribute("role")).toBe("radiogroup");
    await click(swatches[2]!);
    expect(container.getAttribute("data-accent")).toBe("ink");
    expect(resolved(one(root, ".mlp-look-title"), "color")).toBe(ACCENT_SETS.ink.light.accent);
    // The glass, turned off: solid at once.
    const glass = one(root, 'input[name="glass"]') as HTMLInputElement;
    expect(glass.checked).toBe(true);
    glass.checked = false;
    glass.dispatchEvent(new Event("change"));
    await flush();
    expect(container.getAttribute("data-glass")).toBe("off");
    // Changed elsewhere (the host's own settings dialog): the page follows.
    changeTo({ accent: "amber", glass: true });
    await flush();
    expect([container.getAttribute("data-accent"), container.getAttribute("data-glass")]).toEqual(["amber", "on"]);
    changeTo({ accent: "teal" });
    await flush();
    expect(container.getAttribute("data-accent")).toBe("cyan");
  });
});
