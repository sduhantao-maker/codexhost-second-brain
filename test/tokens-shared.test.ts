/**
 * One set of token values on every surface (docs/superpowers/specs/2026-11-30-terminal-style-design.md,
 * "Tokens"): the overview's --sb-* tokens in src/page/style.css are those of src/ui/tokens.ts, which
 * the hover card, the sidebar markers, the capsule and the ★ button use: light and dark, the four
 * accents, the glass and the solid look for reduced transparency. The page carries the very blocks
 * tokenCss(".mlp") writes, between two markers, so a change is made in tokens.ts and copied over.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ACCENTS } from "../src/core/model.js";
import { ACCENT_SETS, DARK, GLASS, LIGHT, MONO, SANS, tokenCss } from "../src/ui/tokens.js";

const css = readFileSync(path.resolve(import.meta.dirname, "../src/page/style.css"), "utf8");
const BEGIN = '/* tokens: begin (tokenCss(".mlp") of src/ui/tokens.ts, verbatim) */\n';
const END = "/* tokens: end */";

/** The --sb-* tokens a block of the page's stylesheet defines. */
function tokensIn(pattern: RegExp): Record<string, string> {
  const block = pattern.exec(css)?.[1];
  if (!block) throw new Error(`No block ${pattern}`);
  return Object.fromEntries([...block.matchAll(/--sb-([\w-]+):\s*([^;]+);/gu)].map((match) => [match[1]!, match[2]!.trim()]));
}

describe("the token values", () => {
  it("are the same on the overview page as on the card, the markers, the capsule and the ★ button: every block, verbatim", () => {
    const start = css.indexOf(BEGIN);
    const end = css.indexOf(END);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(css.slice(start + BEGIN.length, end)).toBe(tokenCss(".mlp"));
    // Nowhere else does the page define a token.
    const rest = css.slice(0, start) + css.slice(end);
    expect(rest.match(/--sb-[\w-]+:/gu) ?? []).toEqual([]);
  });

  it("are read the way a browser reads them: light, dark, each accent, the glass", () => {
    const light = tokensIn(/\n\.mlp \{([\s\S]*?)\n\}/u);
    const dark = tokensIn(/\n\.mlp\[data-scheme="dark"\] \{([\s\S]*?)\n\}/u);
    expect(light).toMatchObject({ ...LIGHT, mono: MONO, sans: SANS });
    expect(dark).toMatchObject(DARK);
    for (const accent of ACCENTS.filter((item) => item !== "cyan")) {
      expect(tokensIn(new RegExp(`\\n\\.mlp\\[data-accent="${accent}"\\] \\{([\\s\\S]*?)\\n\\}`, "u"))).toEqual(ACCENT_SETS[accent].light);
      expect(tokensIn(new RegExp(`\\n\\.mlp\\[data-scheme="dark"\\]\\[data-accent="${accent}"\\] \\{([\\s\\S]*?)\\n\\}`, "u"))).toEqual(ACCENT_SETS[accent].dark);
    }
    expect(tokensIn(/\n {2}\.mlp:not\(\[data-glass="off"\]\) \{([\s\S]*?)\n {2}\}/u)).toEqual(GLASS.light);
    expect(tokensIn(/\n {2}\.mlp\[data-scheme="dark"\]:not\(\[data-glass="off"\]\) \{([\s\S]*?)\n {2}\}/u)).toEqual(GLASS.dark);
  });

  it("darken the light warn and the cyan highlight by what the calmer background takes, hue kept", () => {
    expect(LIGHT.warn).toBe("#8f5f00");
    expect(ACCENT_SETS.cyan.light.accent).toBe("#0e728e");
  });
});
