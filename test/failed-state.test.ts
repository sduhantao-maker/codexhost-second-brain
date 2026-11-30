// @vitest-environment jsdom
/**
 * A conversation whose last turn failed (docs/superpowers/specs/2026-11-30-terminal-style-design.md,
 * the merged state): codexhost says `failed`, the extension keeps it as its own thread state rather
 * than folding it into idle, and every surface says it first. A turn the user interrupted is no
 * failure. The thread facts, the card, the overview page and their tests are elsewhere
 * (threads-refresh, hover, page-terminal); here the words and the capsule.
 */
import { afterEach, describe, expect, it } from "vitest";
import { conversationView, type ViewSources } from "../src/core/conversation-view.js";
import { DEFAULT_SETTINGS } from "../src/core/model.js";
import { agentContextV2 } from "../src/core/protocol-v2.js";
import { normalizeStatus } from "../src/node/external-api.js";
import { Capsule } from "../src/ui/capsule.js";
import { NOW, sampleState, sampleView, T } from "./fixtures/v2.js";

describe("codexhost's thread states", () => {
  it("keep a failed last turn; a turn the user interrupted, a completed one and one being created are idle", () => {
    expect(normalizeStatus("failed")).toBe("failed");
    expect(normalizeStatus("FAILED")).toBe("failed");
    expect(normalizeStatus("interrupted")).toBe("idle");
    expect(normalizeStatus("completed")).toBe("idle");
    expect(normalizeStatus("creating")).toBe("idle");
    expect(normalizeStatus("running")).toBe("running");
    // A question waiting for the user's answer wins over anything else codexhost says.
    expect(normalizeStatus("failed", [{ interactionId: "q" }])).toBe("waiting");
    expect(normalizeStatus(undefined)).toBe("unknown");
  });
});

describe("what an agent reads of a child conversation", () => {
  it("names a child whose last turn failed, in both languages", () => {
    const state = sampleState();
    const sources: ViewSources = { state, info: { [T.main]: { status: "running" }, [T.child]: { status: "failed" } }, parents: { [T.child]: T.main } };
    const view = conversationView(T.main, sources);
    expect(view.children.map((child) => child.threadStatus)).toEqual(["failed"]);
    const options = { cli: "/x/mainline", policy: "ask" as const, locale: "zh-CN" as const };
    expect(agentContextV2(view, options)).toMatch(/子对话：「[^」]+」上一轮失败/u);
    expect(agentContextV2(view, { ...options, locale: "en" })).toMatch(/Child conversations: "[^"]+" last turn failed/u);
  });
});

describe("the capsule", () => {
  const made: Capsule[] = [];
  afterEach(() => {
    for (const capsule of made.splice(0)) capsule.destroy();
    document.body.replaceChildren();
  });

  it("shows ✗ for a failed last turn, its word in the tooltip and the accessible name", () => {
    const capsule = new Capsule({ doc: document, locale: "zh-CN", surface: "web", mutate: async () => undefined, openThread: () => undefined, anchor: () => ({ x: 400, top: 60 }) });
    document.body.append(capsule.host);
    made.push(capsule);
    const view = { ...sampleView(T.main), threadStatus: "failed" as const };
    capsule.update({ threadId: view.threadId, view, settings: DEFAULT_SETTINGS, offline: false, now: NOW });
    const pill = capsule.host.shadowRoot!.querySelector<HTMLElement>(".capsule")!;
    const state = pill.querySelector<HTMLElement>(".cap-state")!;
    expect([state.getAttribute("data-state"), state.textContent, state.getAttribute("title")]).toEqual(["failed", "✗", "失败"]);
    expect(pill.getAttribute("title")!.split("\n")).toContain("失败");
    expect(pill.getAttribute("aria-label")).toContain("失败");
  });
});
