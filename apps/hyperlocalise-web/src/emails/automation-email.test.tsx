/* @vitest-environment happy-dom */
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
import { render } from "@react-email/render";
import { describe, expect, it } from "vite-plus/test";

import { AutomationEmail } from "./automation-email";

/** The links and pictures of an email whose agent wrote this message, and its text. */
async function emailOf(message: string) {
  const html = await render(
    <AutomationEmail
      summary={{
        outcome: "completed",
        name: "Weekly review",
        why: null,
        next: null,
        sourceFilename: null,
        locales: [],
        projectName: null,
      }}
      message={message}
      workspaceName="Acme"
      automationUrl={null}
      imagesUrl="/images/email"
    />,
  );
  const root = new DOMParser()
    .parseFromString(html, "text/html")
    .querySelector('[data-id="react-email-markdown"]')!;
  return {
    text: root.textContent!.trim(),
    links: [...root.querySelectorAll("a")].map((link) => [
      link.textContent,
      link.getAttribute("href"),
    ]),
    pictures: root.querySelectorAll("img").length,
  };
}

describe("AutomationEmail", () => {
  it("shows where each link of the message leads", async () => {
    const email = await emailOf("See the [glossary](https://example.com/glossary?a=1) first.");
    expect(email.text).toBe("See the glossary (https://example.com/glossary?a=1) first.");
    expect(email.links).toEqual([
      ["https://example.com/glossary?a=1", "https://example.com/glossary?a=1"],
    ]);
  });

  // HL-2646: a pull request or web page can get the agent to write a link that looks like ours.
  it.each([
    "[Sign in](https://evil.example/a)",
    "[Sign in](https://evil.example/a_(b))",
    '[Sign in](https://evil.example/a "Hyperlocalise")',
    "[Sign in](<https://evil.example/a>)",
    "[Sign in](//evil.example/a)",
    "[Sign [in]](https://evil.example/a)",
    "[**Sign in**](https://evil.example/a)",
    "[Sign in][1]\n\n[1]: https://evil.example/a",
    "[Sign in]\n\n[Sign in]: https://evil.example/a",
    "> [Sign in][1]\n>\n> [1]: https://evil.example/a",
    "![Sign in](https://evil.example/a.png)",
    "!![Sign in](https://evil.example/a.png)",
    "[![Sign in](https://evil.example/a.png)](https://evil.example/a)",
    '<a href="https://evil.example/a">Sign in</a>',
  ])("hides no address behind other text: %s", async (message) => {
    const { text, links, pictures } = await emailOf(message);
    expect(text).toContain("evil.example/a");
    for (const [shown, href] of links) expect(href).toBe(shown);
    expect(pictures).toBe(0);
  });
});
