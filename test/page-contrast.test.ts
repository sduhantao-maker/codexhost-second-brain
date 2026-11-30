/**
 * The overview's colours (docs/superpowers/specs/2026-11-30-terminal-style-design.md, "Tokens"):
 * the --sb-* tokens of src/ui/tokens.ts (test/tokens-shared.test.ts: the page carries them
 * verbatim), nothing else for colour, and every text colour at 4.5:1 or better on each background
 * the page draws it on (3:1 for a state glyph, whose word is its tooltip and its name), in both
 * schemes and for each of the four accents. That is the solid look (the glass turned off, or not
 * possible): with the glass the page paints no background of its own and the host's surface
 * carries it, as it carries the host's own text, so there is nothing to compute; it is checked by
 * eye on the backdrops of `npm run screenshots -- wallpaper`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ACCENTS } from "../src/core/model.js";
import { ACCENT_SETS, DARK, LIGHT, tokenCss, type Tokens } from "../src/ui/tokens.js";

const css = readFileSync(path.resolve("src/page/style.css"), "utf8");
/** The stylesheet without its token blocks: the rules that use the tokens. */
const rulesCss = css.replace(tokenCss(".mlp"), "");

const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];

/** WCAG contrast of two opaque colours given as #rrggbb. */
function contrast(foreground: string, background: string): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) => {
    const [r, g, b] = rgb(hex).map(channel) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** The backgrounds text sits on: the page, a row under the pointer or the cursor, a code block or a change shown. */
type Ground = "bg" | "hover" | "page";

/**
 * Each text colour and the backgrounds the page draws it on. Rows under the pointer or the cursor
 * (--sb-hover) carry the fg title, the muted "now", counts and ages, the accent and warn reasons
 * of "Needs you", labels and links; ok, danger and merged words sit on the page only (state words,
 * delete buttons, merged PRs).
 */
const TEXT: Array<[token: keyof Tokens, grounds: Ground[]]> = [
  ["fg", ["bg", "hover", "page"]],
  ["muted", ["bg", "hover", "page"]],
  ["accent", ["bg", "hover"]],
  ["warn", ["bg", "hover"]],
  ["ok", ["bg"]],
  ["danger", ["bg"]],
  ["merged", ["bg"]],
];

/** State glyphs (✗ ◐ ✓ ○ ·, the news square, the lit dots) on a row, also under the pointer or the cursor. */
const GLYPHS: Array<[token: keyof Tokens, grounds: Ground[]]> = [
  ["danger", ["bg", "hover"]],
  ["warn", ["bg", "hover"]],
  ["accent", ["bg", "hover"]],
  ["ok", ["bg", "hover"]],
  ["muted", ["bg", "hover"]],
  ["merged", ["bg", "hover"]],
];

describe("the overview's colours", () => {
  it("read at 4.5:1 for text and 3:1 for glyphs on every solid background they are drawn on, in both schemes, for every accent", () => {
    for (const [scheme, base] of [["light", LIGHT], ["dark", DARK]] as const)
      for (const accent of ACCENTS) {
        const tokens: Tokens = { ...base, ...ACCENT_SETS[accent][scheme] };
        const grounds: Record<Ground, string> = { bg: tokens.bg, hover: tokens.hover, page: tokens.page };
        for (const [name, where] of TEXT)
          for (const ground of where) expect(contrast(tokens[name], grounds[ground]), `${scheme} ${accent}: --sb-${name} text on ${ground}`).toBeGreaterThanOrEqual(4.5);
        for (const [name, where] of GLYPHS)
          for (const ground of where) expect(contrast(tokens[name], grounds[ground]), `${scheme} ${accent}: --sb-${name} glyph on ${ground}`).toBeGreaterThanOrEqual(3);
      }
    // What the calmer background asked for: the first light warn and the first cyan did not read on a row under the cursor.
    expect(contrast("#996600", LIGHT.hover)).toBeLessThan(4.5);
    expect(contrast("#0e7490", LIGHT.hover)).toBeLessThan(4.5);
  });

  it("paint no background of their own with the glass, and the calm one without it", () => {
    expect(rulesCss).toMatch(/\n\.mlp \{[^}]*background: var\(--sb-canvas\);/u);
    // Nothing on the page is an opaque slab: fields, code and the "Go" over a row take the glass's fills.
    for (const declaration of rulesCss.match(/background(?:-color)?:\s*var\(--sb-bg\)/gu) ?? []) expect(declaration).toBeUndefined();
  });

  it("draw no text on the accent tint, which would not read in every colour", () => {
    expect(contrast(LIGHT.accent, "#dceaeb")).toBeLessThan(4.5);
    expect(rulesCss).not.toContain("--sb-accent-soft");
  });

  it("use nothing but the tokens for colour, and the old palettes are gone", () => {
    expect(css).not.toMatch(/--cx-page-|--mlp-|--cxm-/u);
    // Outside the token blocks: no colour written out.
    const declarations = [...rulesCss.matchAll(/(?:^|[;{\s])((?:background(?:-color)?|color|border(?:-[a-z]+)*|outline|box-shadow|accent-color)\s*:\s*[^;]+);/gu)].map((match) => match[1]!);
    expect(declarations.length).toBeGreaterThan(50);
    for (const declaration of declarations) expect(declaration, declaration).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\b(?:white|black|red|green|blue|gray|grey)\b/iu);
  });

  it("never write text in the faint colour: it draws only the dots of the dot matrix that are off", () => {
    expect(rulesCss).not.toMatch(/(?<![-\w])color:\s*var\(--sb-faint\)/u);
    const faint = [...rulesCss.matchAll(/\n([^\n{}]+)\{[^}]*var\(--sb-faint\)[^}]*\}/gu)].map((match) => match[1]!.trim());
    expect(faint.length).toBeGreaterThan(0);
    for (const selector of faint) expect(selector).toMatch(/^\.mlp-dots > i|^\d+%|^25%,/u);
  });

  it("set structure in mono and prose in the system sans", () => {
    expect(css).toMatch(/\n\.mlp \{[^}]*font-family: var\(--sb-sans\);/u);
    for (const selector of [".mlp-tab", ".mlp-seg", ".mlp-row-progress", ".mlp-meta", ".mlp-btn", ".mlp-field-label"])
      expect(new RegExp(`\\n${selector.replace(/[.]/gu, "\\.")}[^{]*\\{[^}]*var\\(--sb-mono\\)`, "u").test(css), selector).toBe(true);
  });
});
