/**
 * The colors of src/ui (the hover card and its markers, the capsule, the ★ button): one set of
 * `--sb-*` tokens (docs/superpowers/specs/2026-11-30-terminal-style-design.md, "Tokens"), defined by
 * every surface for light and dark, for each of the four highlight colors, and for the glass, and
 * the only colors they use. Every text color reads at 4.5:1 or more on each background it is drawn
 * on, glyphs at 3:1: on the solid look, and over the frosted glass composited on a host-like
 * surface; with the worst backdrop behind the glass (black behind light glass, white behind dark
 * glass) the text color still reads at 7:1 and every other at 3:1. No emoji, nor the old `--cxm-*`
 * palette, anywhere in src/ui.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ACCENTS, type Accent } from "../src/core/model.js";
import { FAVORITES_CSS } from "../src/ui/favorites/index.js";
import { CARD_CSS, HOVER_CSS } from "../src/ui/hover/styles.js";
import { ACCENT_SETS, DARK, GLASS, LIGHT, MONO, tokenCss, type Tokens } from "../src/ui/tokens.js";

const root = path.resolve(import.meta.dirname, "..");
const capsuleCss = readFileSync(path.join(root, "src/ui/styles.css"), "utf8");
/** What each surface adopts into its shadow root (the capsule: capsule.ts puts these together). */
const SURFACES: Record<string, string> = {
  hover: HOVER_CSS,
  capsule: `${tokenCss(".root")}${CARD_CSS}\n${capsuleCss}`,
  favorites: FAVORITES_CSS,
};

// ---------------------------------------------------------------------------------------------
// Colors as WCAG measures them

const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];

function luminance(hex: string): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = rgb(hex).map(channel) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** A tint (rgba) painted over an opaque color; an opaque color stays as it is. */
function over(tint: string, base: string): string {
  if (tint.startsWith("#")) return tint;
  const [r, g, b, a] = /rgba\(([^)]+)\)/u.exec(tint)![1]!.split(",").map(Number) as [number, number, number, number];
  const below = rgb(base);
  return `#${[r, g, b].map((value, index) => Math.round(value * a + below[index]! * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
}

/** Every file under src/ui. */
function uiFiles(dir = path.join(root, "src/ui")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? uiFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
}

/** The rules of a style sheet: selector and declarations, at-rules unwrapped. */
function rules(css: string): Array<{ selector: string; body: string }> {
  const flat = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  return [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((match) => ({ selector: match[1]!.trim().replace(/^@media[^{]*/u, "").trim(), body: match[2]! }));
}

type Scheme = "light" | "dark";
const SCHEMES: Record<Scheme, Tokens> = { light: LIGHT, dark: DARK };
/** The set of tokens a surface has with this accent chosen. */
const withAccent = (scheme: Scheme, accent: Accent): Tokens => ({ ...SCHEMES[scheme], ...ACCENT_SETS[accent][scheme] });
/** A host-like surface behind the glass, and the worst one. */
const HOST: Record<Scheme, string> = { light: "#ffffff", dark: "#1b1b1f" };
const WORST: Record<Scheme, string> = { light: "#000000", dark: "#ffffff" };

// ---------------------------------------------------------------------------------------------

describe("the design's tokens", () => {
  it("are the values of the design's table: the calm solid look, the four accents and the glass", () => {
    expect(LIGHT).toEqual({
      bg: "#f4f4f1",
      page: "#ebebe7",
      fg: "#1f2328",
      muted: "#5b6673",
      faint: "#97a0ab",
      line: "#dad9d3",
      hover: "#e9e9e4",
      accent: "#0e728e",
      "accent-fill": "#0891b2",
      "accent-soft": "rgba(8,145,178,.10)",
      ok: "#2f7d4f",
      warn: "#8f5f00",
      danger: "#b3403a",
      merged: "#7d56c2",
      shadow: "0 8px 24px rgba(15,23,42,.10)",
      surface: "#f4f4f1",
      canvas: "#f4f4f1",
      field: "#f4f4f1",
      blur: "none",
    });
    expect(DARK).toEqual({
      bg: "#21252b",
      page: "#282c34",
      fg: "#dcdfe4",
      muted: "#9aa2b1",
      faint: "#6b7280",
      line: "#3a3f4b",
      hover: "#2c313a",
      accent: "#5cc8d6",
      "accent-fill": "#3c9fb0",
      "accent-soft": "rgba(60,159,176,.14)",
      ok: "#98c379",
      warn: "#e5c07b",
      danger: "#e06c75",
      merged: "#c678dd",
      shadow: "0 8px 24px rgba(0,0,0,.35)",
      surface: "#21252b",
      canvas: "#21252b",
      field: "#21252b",
      blur: "none",
    });
    // The highlight and the fill of each choice; ink highlights in violet and fills in ink.
    expect(Object.fromEntries(ACCENTS.map((accent) => [accent, [ACCENT_SETS[accent].light.accent, ACCENT_SETS[accent].light["accent-fill"], ACCENT_SETS[accent].dark.accent, ACCENT_SETS[accent].dark["accent-fill"]]]))).toEqual({
      cyan: ["#0e728e", "#0891b2", "#5cc8d6", "#3c9fb0"],
      blue: ["#2a5db0", "#3b78d8", "#7fb2f5", "#5a94e0"],
      ink: ["#6a4fb3", "#2b3037", "#b69cf0", "#c9cdd4"],
      amber: ["#a04a12", "#c8611b", "#f0a56b", "#d98545"],
    });
    // Cyan is the default set's own.
    for (const scheme of ["light", "dark"] as const) expect(ACCENT_SETS.cyan[scheme]).toEqual({ accent: SCHEMES[scheme].accent, "accent-fill": SCHEMES[scheme]["accent-fill"], "accent-soft": SCHEMES[scheme]["accent-soft"] });
    // The soft tint is the fill at 10% (light) and 14% (dark); ink's comes from its violet.
    for (const accent of ACCENTS)
      for (const [scheme, alpha] of [["light", ".10"], ["dark", ".14"]] as const) {
        const set = ACCENT_SETS[accent][scheme];
        const from = accent === "ink" ? set.accent : set["accent-fill"];
        expect(set["accent-soft"], `${accent} ${scheme}`).toBe(`rgba(${rgb(from).join(",")},${alpha})`);
      }
    // The glass: the background at 82% and 92%, blurred; the page paints nothing; fills from the text color.
    expect(GLASS.light).toEqual({ surface: "rgba(244,244,241,.82)", canvas: "transparent", field: "rgba(31,35,40,.04)", blur: "blur(20px) saturate(1.4)", hover: "rgba(31,35,40,.05)", line: "rgba(31,35,40,.12)", page: "rgba(31,35,40,.05)" });
    expect(GLASS.dark).toEqual({ surface: "rgba(33,37,43,.92)", canvas: "transparent", field: "rgba(220,223,228,.05)", blur: "blur(20px) saturate(1.4)", hover: "rgba(220,223,228,.06)", line: "rgba(220,223,228,.12)", page: "rgba(220,223,228,.06)" });
    expect(GLASS.light.surface).toBe(`rgba(${rgb(LIGHT.bg).join(",")},.82)`);
    expect(GLASS.dark.surface).toBe(`rgba(${rgb(DARK.bg).join(",")},.92)`);
    expect(MONO).toBe('ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace');
  });

  it("are defined by every surface: light, dark, each accent in both, the glass where it can be, solid again for reduced transparency", () => {
    const css = tokenCss(".root");
    for (const [surface, sheet] of Object.entries(SURFACES)) expect(sheet.includes(css), surface).toBe(true);
    for (const accent of ACCENTS.filter((item) => item !== "cyan")) {
      expect(css).toContain(`.root[data-accent="${accent}"] {`);
      expect(css).toContain(`.root[data-scheme="dark"][data-accent="${accent}"] {`);
    }
    expect(css).toMatch(/@supports \(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\) \{\n {2}\.root:not\(\[data-glass="off"\]\) \{/u);
    expect(css).toMatch(/@media \(prefers-reduced-transparency: reduce\) \{\n {2}\.root:not\(\[data-glass="off"\]\) \{\n {4}--sb-surface: #f4f4f1;/u);
  });

  it("are the only colors the surfaces use, and every token they name exists", () => {
    const names = new Set([...Object.keys(LIGHT), "mono", "sans", "card-max"]);
    for (const [surface, css] of Object.entries(SURFACES)) {
      // The token blocks themselves left out, nothing names a color but by its token.
      const rest = css.replace(tokenCss(".root"), "").replace(/\/\*[\s\S]*?\*\//gu, "");
      expect(rest.match(/#[0-9a-fA-F]{3,8}\b/gu) ?? [], surface).toEqual([]);
      expect(rest.match(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gu) ?? [], surface).toEqual([]);
      expect(rest.match(/:\s*(?:white|black|red|green|blue|gray|grey|yellow|orange|purple)\b/gu) ?? [], surface).toEqual([]);
      for (const [, name] of css.matchAll(/var\(--sb-([\w-]+)/gu)) expect(names.has(name!), `${surface}: --sb-${name}`).toBe(true);
    }
  });

  it("make what floats frosted glass: the card, the capsule and its popover, the ■ N chip and its list, the ★ button and its toast", () => {
    const frosted = (css: string, selector: string) => {
      const rule = rules(css).find((item) => item.selector.split(",").map((part) => part.trim()).includes(selector) && /background:/u.test(item.body));
      expect(rule, selector).toBeDefined();
      expect(rule!.body, selector).toMatch(/background: var\(--sb-surface\);/u);
      expect(rule!.body, selector).toMatch(/-webkit-backdrop-filter: var\(--sb-blur\);/u);
      expect(rule!.body, selector).toMatch(/(?:^|;)\s*backdrop-filter: var\(--sb-blur\);/u);
    };
    frosted(CARD_CSS, ".card");
    frosted(HOVER_CSS, ".summary");
    frosted(HOVER_CSS, ".news-list");
    frosted(capsuleCss, ".capsule");
    frosted(FAVORITES_CSS, ".fav");
    frosted(FAVORITES_CSS, ".toast");
  });

  it("leave no trace of the old --cxm-* palette, and no emoji, anywhere in src/ui", () => {
    for (const file of uiFiles()) {
      const text = readFileSync(file, "utf8");
      const name = path.relative(root, file);
      expect(text.includes("--cxm-"), name).toBe(false);
      expect(text.match(/\p{Extended_Pictographic}/gu) ?? [], name).toEqual([]);
    }
  });
});

describe("text and glyphs, for every accent, in both schemes", () => {
  it("reach 4.5:1 for text and 3:1 for glyphs on each solid background they are drawn on", () => {
    for (const scheme of ["light", "dark"] as const)
      for (const accent of ACCENTS) {
        const t = withAccent(scheme, accent);
        const where = `${scheme} ${accent}`;
        // The card, a hovered or selected row, the news band (the soft accent over the card), a page.
        const grounds = { bg: t.bg, hover: t.hover, band: over(t["accent-soft"], t.bg), page: t.page };
        const text: Array<[keyof Tokens, Array<keyof typeof grounds>]> = [
          ["fg", ["bg", "hover", "band", "page"]],
          ["muted", ["bg", "hover", "band", "page"]],
          ["accent", ["bg", "hover"]],
          ["ok", ["bg"]],
          ["warn", ["bg", "hover"]],
          ["danger", ["bg"]],
          ["merged", ["bg"]],
        ];
        for (const [name, on] of text) for (const ground of on) expect(contrast(t[name], grounds[ground]), `${where}: ${name} text on ${ground}`).toBeGreaterThanOrEqual(4.5);
        // Glyphs beside the words they repeat (✓, ●, ◐, ✕, ○, the news square), the square on the band too.
        for (const name of ["accent", "ok", "warn", "danger", "merged", "muted"] as const)
          for (const ground of ["bg", "hover"] as const) expect(contrast(t[name], grounds[ground]), `${where}: ${name} glyph on ${ground}`).toBeGreaterThanOrEqual(3);
        expect(contrast(t.accent, grounds.band), `${where}: news square on the band`).toBeGreaterThanOrEqual(3);
        expect(contrast(t.fg, t.bg)).toBeGreaterThanOrEqual(7);
      }
  });

  /**
   * What the glass must hold, at a given opacity of the floating layers: every text and glyph over a
   * host-like surface, and the worst backdrop. The failures, as words, for the message.
   */
  function glassFailures(scheme: Scheme, surface: string): string[] {
    const failures: string[] = [];
    for (const accent of ACCENTS) {
      const t = withAccent(scheme, accent);
      const glass = GLASS[scheme];
      for (const [backdrop, worst] of [[HOST[scheme], false], [WORST[scheme], true]] as const) {
        const card = over(surface, backdrop);
        const grounds = { card, hover: over(glass.hover, card), band: over(t["accent-soft"], card) };
        const text: Array<[keyof Tokens, Array<keyof typeof grounds>]> = [
          ["fg", ["card", "hover", "band"]],
          ["muted", ["card", "hover", "band"]],
          ["accent", ["card", "hover"]],
          ["ok", ["card"]],
          ["warn", ["card"]],
          ["danger", ["card"]],
          ["merged", ["card"]],
        ];
        for (const [name, on] of text)
          for (const ground of on) {
            const need = worst ? (name === "fg" ? 7 : 3) : 4.5;
            const value = contrast(t[name], grounds[ground]);
            if (value < need) failures.push(`${scheme} ${accent} over ${backdrop}: ${name} on ${ground} ${value.toFixed(2)} < ${need}`);
          }
        if (!worst)
          for (const name of ["accent", "ok", "warn", "danger", "merged", "muted"] as const)
            for (const ground of ["card", "hover"] as const) {
              const value = contrast(t[name], grounds[ground]);
              if (value < 3) failures.push(`${scheme} ${accent}: ${name} glyph on glass ${ground} ${value.toFixed(2)} < 3`);
            }
      }
    }
    return failures;
  }

  it("read over the frosted glass: 4.5:1 (glyphs 3:1) on a host-like surface; behind the worst one, the text color 7:1 and every other 3:1", () => {
    for (const scheme of ["light", "dark"] as const) expect(glassFailures(scheme, GLASS[scheme].surface), scheme).toEqual([]);
  });

  it("needed the glass this opaque: 2% less and some text misses its mark over one backdrop or the other", () => {
    for (const [scheme, alpha] of [["light", 0.8], ["dark", 0.9]] as const) {
      const thinner = `rgba(${rgb(SCHEMES[scheme].bg).join(",")},${alpha})`;
      expect(glassFailures(scheme, thinner).length, scheme).toBeGreaterThan(0);
    }
  });

  it("keeps the faint grey off text, colored text off the news band, and the fill to bars", () => {
    for (const [surface, css] of Object.entries(SURFACES))
      for (const { selector, body } of rules(css)) {
        // Faint reaches no 3:1 in the light scheme: only the separators' middle dots, which say nothing.
        if (/(?:^|;)\s*color:\s*var\(--sb-faint\)/u.test(body)) expect(selector, `${surface}: faint text`).toBe(".card .sep");
        // The news band: in its colors accent, ok, merged and danger text miss 4.5:1 in one scheme or the other.
        if (/\.news(?!-list|-item|-marker)/u.test(selector)) expect(body, `${surface}: ${selector}`).not.toMatch(/(?:^|;)\s*color:\s*var\(--sb-(?:accent|ok|warn|danger|merged)\)/u);
        if (/var\(--sb-accent-fill\)/u.test(body)) expect(body, `${surface}: ${selector}`).toMatch(/(?:^|;)\s*background(?:-color)?:\s*var\(--sb-accent-fill\);/u);
      }
  });
});

describe("motion", () => {
  it("is the dot matrix only, and none under prefers-reduced-motion", () => {
    for (const [surface, css] of Object.entries(SURFACES)) {
      const flat = css.replace(/\/\*[\s\S]*?\*\//gu, "");
      // No transitions, and the only animation is the dot matrix, set inside a no-preference block.
      expect(flat.match(/\btransition\s*:/gu) ?? [], surface).toEqual([]);
      const animated = [...flat.matchAll(/([^{}]+)\{[^{}]*\banimation\s*:\s*(?!none)[^;]+;/gu)].map((match) => match[1]!.trim());
      for (const selector of animated) expect(selector, surface).toMatch(/^\.dots i/u);
      if (animated.length) expect(flat, surface).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.dots i \{\s*animation:/u);
    }
  });
});
