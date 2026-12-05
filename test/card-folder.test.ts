// @vitest-environment jsdom
/**
 * The hover card names the folder a conversation works in, the way the sidebar groups it: in the
 * Recent list (or Pinned) a row does not say which folder it belongs to. A mono line under the
 * meta line: the label 文件夹 / Folder in the highlight, as the glance labels, then the name in the
 * text colour; none when the folder is not known.
 */
import { describe, expect, it } from "vitest";
import type { ConversationView } from "../src/core/conversation-view.js";
import { builder } from "../src/ui/dom.js";
import { cardNodes, COMPOSE_IDLE, type CardActions } from "../src/ui/hover/card.js";
import { hoverStrings } from "../src/ui/hover/strings.js";
import { NOW, sampleView, T } from "./fixtures/v2.js";

const noop = () => undefined;
const actions: CardActions = {
  open: noop,
  expand: noop,
  disclose: noop,
  clip: noop,
  followed: noop,
  compose: noop,
  type: noop,
  attach: noop,
  detach: noop,
  spawn: noop,
  keep: noop,
  dismiss: noop,
  seen: noop,
  summarize: noop,
};

function card(view: ConversationView, locale: "zh-CN" | "en" = "zh-CN"): HTMLElement {
  const h = builder(document);
  const element = h("div", { class: "card" });
  element.append(...cardNodes({ kind: "view", view }, { h, t: hoverStrings(locale), now: NOW, expanded: new Set(), actions, compose: COMPOSE_IDLE }));
  return element;
}

describe("the folder on the hover card", () => {
  it("shows the conversation's folder under the meta line: the label 文件夹, then its name", () => {
    const element = card({ ...sampleView(T.main), workspace: "shop-web" });
    const folder = element.querySelector<HTMLElement>(".head .folder");
    expect(folder?.querySelector(".folder-label")?.textContent).toBe("文件夹");
    expect(folder?.querySelector(".folder-text")?.textContent).toBe("shop-web");
    expect(folder?.title).toBe("文件夹：shop-web");
    // Title, then the meta line, then the folder.
    const order = [...element.querySelector(".head")!.children].map((child) => child.className);
    expect(order.indexOf("folder")).toBe(order.indexOf("meta") + 1);
  });

  it("says it in English too", () => {
    const folder = card({ ...sampleView(T.main), workspace: "shop-web" }, "en").querySelector<HTMLElement>(".folder");
    expect(folder?.querySelector(".folder-label")?.textContent).toBe("Folder");
    expect(folder?.title).toBe("Folder: shop-web");
  });

  it("comes before the computer of a conversation on another one", () => {
    const element = card({ ...sampleView(T.main), workspace: "deploy", host: { id: "remote-peer:x", name: "测试主机", state: "connected" } });
    const order = [...element.querySelector(".head")!.children].map((child) => child.className);
    expect(order.slice(-2)).toEqual(["folder", "host"]);
  });

  it("leaves the folder out of the footer's tags, which would only say it again", () => {
    const element = card({ ...sampleView(T.main), workspace: "shop-web", shownTags: ["Shop-Web", "修复"] });
    expect([...element.querySelectorAll(".foot .tag")].map((tag) => tag.textContent)).toEqual(["#修复"]);
    expect(card({ ...sampleView(T.main), shownTags: ["shop-web", "修复"] }).querySelectorAll(".foot .tag")).toHaveLength(2);
  });

  it("is not there when the folder is not known", () => {
    expect(card(sampleView(T.main)).querySelector(".folder")).toBeNull();
  });
});
