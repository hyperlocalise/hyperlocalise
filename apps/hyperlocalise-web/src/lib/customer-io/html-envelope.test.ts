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

import { extractHtmlIngestEntries } from "@/lib/projects/files/html-ingest-entries";

import {
  buildCustomerIoEmailSourcePath,
  hashCustomerIoEmailEnvelope,
  isCustomerIoHtmlActionType,
  parseCustomerIoEmailEnvelope,
  seedEntriesForCustomerIoEmailFields,
  serializeCustomerIoEmailEnvelope,
  translateCustomerIoHtml,
} from "./html-envelope";

function translated(input: Parameters<typeof translateCustomerIoHtml>[0]) {
  const result = translateCustomerIoHtml(input);
  if (!result.ok) {
    throw new Error(`${result.unapproved} texts are not approved`);
  }
  return result.map;
}

describe("customer-io email envelope", () => {
  it("round-trips subject, preheader, and raw body html", () => {
    const html = serializeCustomerIoEmailEnvelope({
      subject: "Hello <there>",
      preheader_text: "Preview & more",
      body: "<p>Hi {{name}}, welcome!</p>",
    });

    expect(html).toContain('data-hl-customer-io-field="subject"');
    expect(html).toContain("Hello &lt;there&gt;");
    expect(html).toContain("<p>Hi {{name}}, welcome!</p>");
    expect(parseCustomerIoEmailEnvelope(html)).toEqual({
      subject: "Hello <there>",
      preheader_text: "Preview & more",
      body: "<p>Hi {{name}}, welcome!</p>",
    });
  });

  it("omits an empty preheader on parse", () => {
    const html = serializeCustomerIoEmailEnvelope({ subject: "Hi", body: "<p>Body</p>" });

    expect(parseCustomerIoEmailEnvelope(html)).toEqual({
      subject: "Hi",
      preheader_text: undefined,
      body: "<p>Body</p>",
    });
  });

  it("keeps nested divs inside the body block", () => {
    const html = serializeCustomerIoEmailEnvelope({
      subject: "Hi",
      body: "<div><div>Nested</div></div>",
    });

    expect(parseCustomerIoEmailEnvelope(html).body).toBe("<div><div>Nested</div></div>");
  });

  it("hashes the serialized html", () => {
    const html = serializeCustomerIoEmailEnvelope({ subject: "Hi", body: "<p>Body</p>" });

    expect(hashCustomerIoEmailEnvelope(html)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("seeds single-text email fields on exact entry matches", () => {
    const sourceHtml = serializeCustomerIoEmailEnvelope({
      subject: "Hello",
      preheader_text: "Preview",
      body: "<p>Body text</p>",
    });
    const sourceMap = { subject: "Hello", preheader_text: "Preview", body: "<p>Body text</p>" };

    const seeded = seedEntriesForCustomerIoEmailFields({
      sourceHtml,
      sourceMap,
      remoteMap: { subject: "Bonjour", preheader_text: "Aperçu", body: "<p>Corps</p>" },
    });

    // Subject and preheader seed; the multi-node body never seeds.
    expect(Object.values(seeded)).toEqual(expect.arrayContaining(["Bonjour", "Aperçu"]));
    expect(Object.keys(seeded)).toHaveLength(2);
  });

  it("keeps remote copy for unapproved HTML nodes instead of source language", () => {
    const sourceHtml = serializeCustomerIoEmailEnvelope({
      subject: "Welcome",
      preheader_text: "Preview",
      body: "<p>Hello</p><p>World</p>",
    });
    const entries = extractHtmlIngestEntries(sourceHtml);
    const helloKey = Object.keys(entries).find((key) => entries[key] === "Hello");
    expect(helloKey).toBeDefined();

    const merged = translated({
      storedEnvelopeHtml: sourceHtml,
      remote: {
        subject: "Bienvenue",
        preheader_text: "Aperçu",
        body: "<p>Bonjour</p><p>Monde</p>",
      },
      approved: { [helloKey!]: "Salut" },
    });

    expect(merged.subject).toBe("Bienvenue");
    expect(merged.preheader_text).toBe("Aperçu");
    expect(merged.body).toContain("Salut");
    expect(merged.body).toContain("Monde");
    expect(merged.body).not.toContain("World");
    expect(merged.body).not.toContain("Welcome");
  });

  it("falls back to stored source fields when the remote variant has none", () => {
    const sourceHtml = serializeCustomerIoEmailEnvelope({
      subject: "Welcome",
      body: "<p>Hello</p>",
    });
    const entries = extractHtmlIngestEntries(sourceHtml);
    const helloKey = Object.keys(entries).find((key) => entries[key] === "Hello");
    expect(helloKey).toBeDefined();

    const merged = translated({
      storedEnvelopeHtml: sourceHtml,
      remote: {},
      approved: { [helloKey!]: "Salut" },
    });

    expect(merged.subject).toBe("Welcome");
    expect(merged.body).toContain("Salut");
  });

  it("skips seeding when the source text is ambiguous or missing remotely", () => {
    const sourceHtml = serializeCustomerIoEmailEnvelope({
      subject: "Hello",
      body: "<p>Hello</p>",
    });

    // "Hello" appears twice (subject block + body text): no unique match.
    expect(
      seedEntriesForCustomerIoEmailFields({
        sourceHtml,
        sourceMap: { subject: "Hello", body: "<p>Hello</p>" },
        remoteMap: { subject: "Bonjour", body: "<p>Bonjour</p>" },
      }),
    ).toEqual({});
  });
});

describe("translateCustomerIoHtml when the message changed", () => {
  const source = (body: string) => serializeCustomerIoEmailEnvelope({ subject: "Welcome", body });
  /** The approved translations of these source texts, by their keys. */
  const approve = (html: string, texts: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(extractHtmlIngestEntries(html)).flatMap(([key, text]) =>
        texts[text] ? [[key, texts[text]]] : [],
      ),
    );
  const remote = { subject: "Bienvenue", body: "<p>Bonjour</p><p>Au revoir</p>" };
  const texts = { Welcome: "Bienvenue", Hello: "Bonjour", Bye: "Au revoir", New: "Nouveau" };

  it("writes the variant anew once every text is approved", () => {
    const html = source("<p>New</p><p>Hello</p><p>Bye</p>");

    expect(
      translated({ storedEnvelopeHtml: html, remote, approved: approve(html, texts) }).body,
    ).toBe("<p>Nouveau</p><p>Bonjour</p><p>Au revoir</p>");
  });

  it("waits for the texts that the variant has no place for", () => {
    const html = source("<p>New</p><p>Hello</p><p>Bye</p>");
    const { New: _new, ...rest } = texts;

    expect(
      translateCustomerIoHtml({
        storedEnvelopeHtml: html,
        remote,
        approved: approve(html, rest),
      }),
    ).toEqual({ ok: false, unapproved: 1 });
  });

  it("does not write a text twice after the texts moved", () => {
    const html = source("<p>Bye</p><p>New</p>");
    const { New: _new, ...rest } = texts;

    expect(
      translateCustomerIoHtml({
        storedEnvelopeHtml: html,
        remote,
        approved: approve(html, rest),
      }),
    ).toEqual({ ok: false, unapproved: 1 });
  });

  it("leaves hidden texts in the source language", () => {
    const html = source("<p>New</p><p>Hello</p><p>Bye</p>");
    const { New: _new, ...rest } = texts;
    const hidden = Object.entries(extractHtmlIngestEntries(html)).find(
      ([, text]) => text === "New",
    );

    expect(
      translated({
        storedEnvelopeHtml: html,
        remote,
        approved: approve(html, rest),
        hiddenKeys: new Set([hidden![0]]),
      }).body,
    ).toBe("<p>New</p><p>Bonjour</p><p>Au revoir</p>");
  });

  it("fills a variant that has no body yet", () => {
    const html = source("<p>Hello</p>");

    expect(
      translated({
        storedEnvelopeHtml: html,
        remote: { subject: "", body: "" },
        approved: approve(html, texts),
      }),
    ).toEqual({ subject: "Bienvenue", body: "<p>Bonjour</p>" });
  });
});

describe("customer-io html action types", () => {
  it("treats email and in_app as html envelope actions", () => {
    expect(isCustomerIoHtmlActionType("email")).toBe(true);
    expect(isCustomerIoHtmlActionType("in_app")).toBe(true);
  });

  it("keeps text actions on the json map", () => {
    for (const type of ["push", "sms", "twilio", "slack", "whatsapp", "webhook"]) {
      expect(isCustomerIoHtmlActionType(type)).toBe(false);
    }
  });
});

describe("customer-io email design studio id", () => {
  it("round-trips the linked email id as a body attribute", () => {
    const html = serializeCustomerIoEmailEnvelope({
      subject: "Hi",
      body: "<x-base><x-paragraph>Body</x-paragraph></x-base>",
      designStudioEmailId: "31488f77-b1d5-4256-ad6e-c049deff19c5",
    });

    expect(html).toContain(
      '<body data-hl-customer-io-design-studio="31488f77-b1d5-4256-ad6e-c049deff19c5">',
    );
    expect(parseCustomerIoEmailEnvelope(html)).toEqual({
      subject: "Hi",
      preheader_text: undefined,
      body: "<x-base><x-paragraph>Body</x-paragraph></x-base>",
      designStudioEmailId: "31488f77-b1d5-4256-ad6e-c049deff19c5",
    });
  });

  it("parses envelopes without a linked email id", () => {
    const html = serializeCustomerIoEmailEnvelope({ subject: "Hi", body: "<p>Body</p>" });

    expect(parseCustomerIoEmailEnvelope(html).designStudioEmailId).toBeUndefined();
  });
});

describe("customer-io email source paths", () => {
  it("builds html paths per resource kind", () => {
    expect(
      buildCustomerIoEmailSourcePath({ kind: "broadcasts", resourceId: "2", actionId: "96" }),
    ).toBe("customer-io/broadcasts/2/actions/96.html");
    expect(
      buildCustomerIoEmailSourcePath({ kind: "campaigns", resourceId: "7", actionId: "42" }),
    ).toBe("customer-io/campaigns/7/actions/42.html");
    expect(
      buildCustomerIoEmailSourcePath({ kind: "newsletters", resourceId: "10", actionId: "101" }),
    ).toBe("customer-io/newsletters/10/contents/101.html");
    expect(
      buildCustomerIoEmailSourcePath({ kind: "transactional", resourceId: "5", actionId: "201" }),
    ).toBe("customer-io/transactional/5/contents/201.html");
  });
});
