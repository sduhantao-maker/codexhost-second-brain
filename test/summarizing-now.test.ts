// @vitest-environment jsdom
/**
 * A summary the backend started itself (after a reply, or the backfill) shows as one the user asked
 * for does: the snapshot's `summarizer.summarizing` names the conversations being summarized right
 * now (a short list, capped), and the card, the capsule and the overview's rows say 凝练中 for them.
 */
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiThread } from "../src/backend/external-api.js";
import { Summarizer } from "../src/backend/summarizer.js";
import { DEFAULT_SETTINGS } from "../src/core/model.js";
import { emptyIndex } from "../src/core/refs.js";
import { SUMMARIZING_LISTED, type SnapshotResultV2 } from "../src/core/rpc.js";
import type { PageApi } from "../src/host/types.js";
import { readState, storePaths } from "../src/node/store.js";
import { mount } from "../src/page/index.js";
import { Capsule } from "../src/ui/capsule.js";
import { startController, type LiveData, type SurfaceAdapter } from "../src/ui/controller.js";
import { NOW, sampleSnapshot, sampleView, T } from "./fixtures/v2.js";

const flush = async () => {
  for (let round = 0; round < 4; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

describe("the summarizer's status", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "mainline-summarizing-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("names the conversations being summarized right now, whoever asked, and none once they are done", async () => {
    const paths = storePaths(dir);
    /** Model calls under way: whose conversation (its title is in the prompt), and what lets the call answer. */
    const held: Array<{ threadId: string; answer: () => void }> = [];
    const thread = (threadId: string): ApiThread => ({ threadId, title: `对话 ${threadId}`, status: "idle", harnessId: "claude-code" });
    const summarizer = new Summarizer({
      api: {
        readThread: async (threadId) => thread(threadId),
        readTurns: async () => ({ totalTurns: 1, turns: [{ turnNumber: 1, status: "completed", messages: [{ role: "user", text: "修一下结算页" }, { role: "agent", text: "改好了" }] }] }),
        listThreads: async () => ({ threads: [], nextCursor: null }),
      },
      runModel: async (_engine, request) => {
        const threadId = /对话标题：对话 (a\d)/u.exec(request.prompt)?.[1] ?? "?";
        await new Promise<void>((resolve) => held.push({ threadId, answer: resolve }));
        return { model: "claude-haiku-test", value: { title: "修复结算页", tags: [], milestones: [], finished: false } };
      },
      paths,
      log: { info: () => undefined, error: () => undefined },
      state: () => readState(paths),
      index: async () => emptyIndex(),
      settings: async () => ({ ...DEFAULT_SETTINGS }),
      changed: () => undefined,
      now: () => NOW,
    });
    expect(summarizer.status().summarizing).toBeUndefined();
    // Two after a reply (automatic) and one more: two run at once, the third waits.
    for (const threadId of ["a1", "a2", "a3"]) summarizer.enqueue({ threadId, reason: "auto" });
    await vi.waitFor(() => expect(held).toHaveLength(2));
    expect(summarizer.status()).toMatchObject({ running: 2, queued: 1, summarizing: ["a1", "a2"] });
    expect(held.map((call) => call.threadId).sort()).toEqual(["a1", "a2"]);
    // Either may reach the model first: the one that answers first leaves the list, the third joins it.
    const first = held.shift()!;
    const other = first.threadId === "a1" ? "a2" : "a1";
    first.answer();
    await vi.waitFor(() => expect(summarizer.status().summarizing).toEqual([other, "a3"]));
    while (held.length || summarizer.status().running) {
      held.shift()?.answer();
      await flush();
    }
    expect(summarizer.status().summarizing).toBeUndefined();
    expect(SUMMARIZING_LISTED).toBeGreaterThanOrEqual(2);
  });
});

describe("the surfaces", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    document.documentElement.lang = "zh-CN";
    localStorage.clear();
  });

  it("the controller passes the list on, ids only and capped", async () => {
    const ids = Array.from({ length: SUMMARIZING_LISTED + 3 }, (_, index) => `${String(index).padStart(8, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`);
    const snapshot: SnapshotResultV2 = { ...sampleSnapshot(), summarizer: { running: 2, queued: 0, summarizing: [...ids, 42 as unknown as string], today: { count: 0, limit: 200, calls: { claude: { auto: 0, manual: 0, backfill: 0 }, codex: { auto: 0, manual: 0, backfill: 0 } } } } };
    const adapter: SurfaceAdapter = {
      surface: "web",
      doc: document,
      invoke: async (method, params) => (method === "conversation" ? sampleView((params as { threadId: string }).threadId) : snapshot),
      watchCurrentThread: (onChange) => {
        onChange(T.main);
        return () => undefined;
      },
      openThread: () => undefined,
      anchor: () => null,
      mount: () => undefined,
    };
    const controller = startController(adapter);
    const seen: LiveData[] = [];
    controller.subscribe((_version, data) => seen.push(data));
    await vi.waitFor(() => expect(seen.length).toBeGreaterThan(0));
    expect(seen[0]!.summarizing).toEqual(ids.slice(0, SUMMARIZING_LISTED));
    controller.dispose();
  });

  it("the capsule says 凝练中 for the open conversation the backend is summarizing", () => {
    const capsule = new Capsule({ doc: document, locale: "zh-CN", surface: "web", mutate: async () => undefined, openThread: () => undefined, anchor: () => ({ x: 400, top: 60 }) });
    document.body.append(capsule.host);
    const view = { ...sampleView(T.main), threadStatus: "idle" as const };
    const state = () => capsule.host.shadowRoot!.querySelector<HTMLElement>(".cap-state")!;
    capsule.update({ threadId: view.threadId, view, settings: DEFAULT_SETTINGS, offline: false, now: NOW });
    expect(state().getAttribute("data-state")).toBe("idle");
    capsule.update({ threadId: view.threadId, view, settings: DEFAULT_SETTINGS, offline: false, now: NOW, summarizing: true });
    expect(state().getAttribute("data-state")).toBe("summarizing");
    expect(state().getAttribute("title")).toBe("凝练中");
    capsule.destroy();
  });

  it("an overview row says 凝练中 for it, and goes back once the backend is done", async () => {
    let summarizing: string[] | undefined = [T.main];
    let version = 1;
    const invoke = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
      if (method === "snapshot") {
        const snapshot = sampleSnapshot();
        const base = snapshot.summarizer ?? { running: 0, queued: 0, today: { count: 0, limit: 200, calls: { claude: { auto: 0, manual: 0, backfill: 0 }, codex: { auto: 0, manual: 0, backfill: 0 } } } };
        return {
          ...snapshot,
          version: `v${version}`,
          info: { ...snapshot.info, [T.main]: { status: "idle" } },
          summarizer: { ...base, running: summarizing ? 1 : 0, ...(summarizing ? { summarizing } : {}) },
        };
      }
      if (method === "conversation") return sampleView((params as { threadId: string }).threadId);
      if (method === "favorites.list") return { items: [], titles: {}, total: 0 };
      if (method === "integration.status") return [];
      return { ok: true };
    });
    const api: PageApi = {
      id: "second-brain",
      apiVersion: 1,
      hostTarget: "desktop",
      locale: "zh-CN",
      onLocaleChange: () => () => undefined,
      colorScheme: "light",
      onColorSchemeChange: () => () => undefined,
      signal: new AbortController().signal,
      storage: { get: async () => ({}), set: async (values) => values, onChange: () => () => undefined },
      backend: { invoke },
    };
    const root = document.createElement("div");
    document.body.append(root);
    const dispose = await mount(root, api);
    const line = () => root.querySelector<HTMLElement>(`.mlp-node[data-thread-id="${T.main}"] > .mlp-row`);
    await vi.waitFor(() => expect(line()?.dataset.state).toBe("summarizing"));
    expect(line()!.querySelector(".mlp-row-current")?.textContent).toBe("凝练中…");
    expect(line()!.querySelector(".mlp-glyph")?.getAttribute("aria-label")).toBe("凝练中");
    summarizing = undefined;
    version += 1;
    await vi.waitFor(() => expect(line()?.dataset.state).toBe("idle"), { timeout: 6000 });
    dispose();
  });
});
