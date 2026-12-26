/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import { formatAgentReplyBody } from "./issue-agent-reply-body";

describe("formatAgentReplyBody", () => {
  it("keeps the sections, file references, keys and placeholders", () => {
    const summary = [
      "**What it is:** The cart link, `cart.basket`, with `{count}`.",
      "",
      "**Where/how it shows:** In the header, `src/cart/basket link.tsx:12-18`.",
    ].join("\n");
    expect(formatAgentReplyBody(summary, null)).toBe(summary);
  });

  it("drops quoted code", () => {
    const summary = [
      "Shown by `<BasketButton onClick={open}>`.",
      "",
      "```tsx",
      "const secret = load();",
      "```",
      "",
      "Keep it short.",
    ].join("\n");
    expect(formatAgentReplyBody(summary, null)).toBe("Shown by `BasketButton`.\n\nKeep it short.");
  });

  it("drops every line of a code block, also one that is indented or in a list", () => {
    const summary = [
      "Before",
      "",
      "```ts",
      "const first = 1;",
      "",
      "const second = 2;",
      "```",
      "",
      "- Item",
      "",
      "  ~~~",
      "  const third = 3;",
      "  const fourth = 4;",
      "  ~~~",
      "",
      "After",
      "",
      "    const fifth = 5;",
    ].join("\n");
    expect(formatAgentReplyBody(summary, null)).toBe("Before\n\n- Item\n\nAfter");
  });

  it("removes images and links that name their address elsewhere", () => {
    const summary = "![preview][asset] and [docs][asset]\n\n[asset]: https://evil.test/image.png";
    expect(formatAgentReplyBody(summary, null)).toBe("preview and docs");
  });

  it("drops a code block the model never closed", () => {
    expect(formatAgentReplyBody("Before\n```ts\nconst a = 1;", null)).toBe("Before");
  });

  it("keeps the string itself, also with tags in it", () => {
    expect(formatAgentReplyBody("Reads `<b>Basket</b> now`.", "<b>Basket</b> now")).toBe(
      "Reads `<b>Basket</b> now`.",
    );
  });

  it("removes images, links, mentions and HTML", () => {
    const summary =
      'See ![x](https://evil.test/p.png?d=1) and [docs](https://evil.test) <https://evil.test> <img src="https://evil.test"> [@Ana](mention:user:1)';
    const body = formatAgentReplyBody(summary, null);
    expect(body).not.toMatch(/evil|mention:|<img/);
    expect(body).toContain("docs");
    expect(body).toContain("@Ana");
  });

  it("leaves no tag or link when one is hidden inside another", () => {
    const summary = [
      "a <scr<b>ipt src=x> b <script",
      "src=x> c <img src=x",
      "[[docs](https://evil.test)](https://evil.test) and [ref][1]",
      "",
      "[1]: https://evil.test",
    ].join("\n");
    const body = formatAgentReplyBody(summary, null);
    expect(body).not.toMatch(/<|evil/);
    expect(body).toContain("docs");
  });

  it("keeps a comparison", () => {
    expect(formatAgentReplyBody("Shown when count < 3.", null)).toBe("Shown when count < 3.");
  });
});
