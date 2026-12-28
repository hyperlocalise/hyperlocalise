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
import { describe, expect, it, vi } from "vite-plus/test";

vi.hoisted(() => {
  process.env.DATABASE_URL ??= "postgres://test:test@localhost:5432/hyperlocalise_test";
});

import { extractHtmlIngestEntries } from "@/lib/projects/files/html-ingest-entries";

import { buildBrazeEnvelope, buildBrazeSourcePath, readBrazeEnvelope } from "./html-envelope";
import { hasNumberedBrazeLiquid } from "./liquid";

const textsOf = (kind: "email_template" | "content_block", fields: Record<string, string>) =>
  Object.values(extractHtmlIngestEntries(buildBrazeEnvelope(kind, fields)));

describe("Braze envelope", () => {
  it.each([
    [
      "Liquid in sentences, around paragraphs and in tags",
      `<!doctype html><html><head><style>p{color:red}</style></head><body>{% if {{custom_attribute.\${a}}} > 3 %}<p {% if x %}class="a"{% endif %}>Hello {{\${first_name}}}, sail <b>today</b> &amp; save.</p>{% endif %}<a href="https://a.test/?u={{\${user_id} | default: "me > you"}}">Book</a>{{content_blocks.\${footer}}}</body></html>`,
    ],
    ["tags that are never closed", "<div><div>Hello</div><p>World"],
    ["tags that were never opened", "Hello</div></div><p>World</p></body>"],
    ["a comment, and a lone bracket", "<!-- {{x}} > --><p>1 < 2 { and } {{ a</p>"],
  ])("gives back a body as it was, with %s", (_name, body) => {
    const fields = {
      subject: 'Hi {{${first_name} | default: "you"}} & <all>',
      preheader: "",
      body,
      plaintext_body: "Hello {{${first_name}}},\n{% if x > 1 %}\n\nBye &amp; thanks\n",
    };
    expect(
      readBrazeEnvelope("email_template", buildBrazeEnvelope("email_template", fields)),
    ).toEqual(fields);
    expect(
      readBrazeEnvelope("content_block", buildBrazeEnvelope("content_block", { content: body })),
    ).toEqual({ content: body });
  });

  it("shows translators the Liquid of a sentence, and hides Liquid that has no words around it", () => {
    expect(
      textsOf("email_template", {
        subject: "Welcome, {{${first_name}}}",
        body: "{% if vip %}<p>Hello {{${first_name}}}, sail today.</p>{% endif %}<p>{{${city}}}</p>{% if a %}Bye{% endif %}",
        plaintext_body: "Hello {{${first_name}}},\n{% if vip %}\nsail today.",
      }),
    ).toEqual([
      "Welcome, {{${first_name}}}",
      "Hello {{${first_name}}}, sail today.",
      "{% if a %}Bye{% endif %}",
      "Hello {{${first_name}}},",
      "sail today.",
    ]);
  });

  it("knows files from before the Liquid was kept in them", () => {
    expect(hasNumberedBrazeLiquid("<p>Hi <!--HL_BRAZE_LIQUID_0--></p>")).toBe(true);
    expect(hasNumberedBrazeLiquid("Hi &lt;!--HL_BRAZE_LIQUID_0--&gt;")).toBe(true);
    expect(
      hasNumberedBrazeLiquid(buildBrazeEnvelope("content_block", { content: "<p>{{x}}</p>" })),
    ).toBe(false);
  });

  it("keeps items of one name in different files", () => {
    const path = (id: string) => buildBrazeSourcePath("email_template", { id, name: "Welcome" });
    expect(path("a")).toMatch(/^braze\/templates\/welcome-[a-f0-9]{8}\.html$/);
    expect(path("a")).not.toBe(path("b"));
    expect(buildBrazeSourcePath("content_block", { id: "a", name: "Hero" })).toMatch(
      /^braze\/content-blocks\/hero-/,
    );
  });
});
