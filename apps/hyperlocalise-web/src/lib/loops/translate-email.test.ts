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

import { renderLoopsEmailDocument } from "./lmx-document";
import { missingLoopsSettings, translateLoopsEmail } from "./translate-email";

const email = {
  subject: "Welcome, {contact.firstName}",
  previewText: "Tea & cake inside",
  lmx: [
    '<Style themeId="t1" />',
    "<H1>Hello {contact.firstName}</H1>",
    "<Paragraph>{data.code}</Paragraph>",
    "<Paragraph>\n  Tea &amp; cake for <Text bold>two</Text>\n</Paragraph>",
    '<Image src="https://example.com/ferry.png" alt="A &quot;fast&quot; ferry" />',
    '<Component componentId="footer" />',
    "<UnorderedList><ListItem>First deck</ListItem></UnorderedList>",
    '<Button href="https://example.com/book?a=1&amp;b=2">Book</Button>',
  ].join(""),
};
const FRENCH: Record<string, string> = {
  "Welcome, {contact.firstName}": "Bienvenue, {contact.firstName}",
  "Tea &amp; cake inside": "Thé &amp; gâteau",
  "Hello {contact.firstName}": "Bonjour {contact.firstName}",
  "Tea &amp; cake for": "Thé & gâteau < 5 € pour",
  two: "deux",
  'A "fast" ferry': 'Un ferry "rapide"',
  "First deck": "Premier pont",
  Book: "Réserver",
};

const document = (source = email) =>
  renderLoopsEmailDocument({
    ...source,
    components: new Map([["footer", "<Paragraph>Harbour Ltd</Paragraph>"]]),
  });

/** The approved translations as the project has them, by string key. */
function approve(html: string, texts: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(extractHtmlIngestEntries(html)).flatMap(([key, text]) =>
      texts[text] === undefined ? [] : [[key, texts[text]]],
    ),
  );
}

function translate(
  texts: Record<string, string>,
  copy: typeof email | null = null,
  source: typeof email = email,
) {
  const documentHtml = document(source);
  const result = translateLoopsEmail({
    documentHtml,
    sourceLmx: source.lmx,
    copy,
    approved: approve(documentHtml, texts),
  });
  return result.ok ? (result.texts as typeof email) : result;
}

const french = translate(FRENCH) as typeof email;

describe("translateLoopsEmail", () => {
  it("offers only what a push can write", () => {
    expect(Object.values(extractHtmlIngestEntries(document())).toSorted()).toEqual(
      Object.keys(FRENCH).toSorted(),
    );
  });

  it("writes every approved text at its place, as valid LMX", () => {
    expect(french).toEqual({
      subject: "Bienvenue, {contact.firstName}",
      previewText: "Thé & gâteau",
      lmx: [
        '<Style themeId="t1" />',
        "<H1>Bonjour {contact.firstName}</H1>",
        "<Paragraph>{data.code}</Paragraph>",
        "<Paragraph>\n  Thé &amp; gâteau &lt; 5 € pour <Text bold>deux</Text>\n</Paragraph>",
        '<Image src="https://example.com/ferry.png" alt="Un ferry &quot;rapide&quot;" />',
        '<Component componentId="footer" />',
        "<UnorderedList><ListItem>Premier pont</ListItem></UnorderedList>",
        '<Button href="https://example.com/book?a=1&amp;b=2">Réserver</Button>',
      ].join(""),
    });
  });

  it("keeps the copy's own text and links where nothing is approved", () => {
    const copy = { ...french, lmx: french.lmx.replace("/book", "/fr/book") };
    expect(translate({ Book: "Réservez" }, copy)).toEqual({
      ...copy,
      lmx: copy.lmx.replace("Réserver", "Réservez"),
    });
  });

  it("updates a copy in a script other than Latin", () => {
    const greek = translate({ ...FRENCH, two: "δύο", Book: "Κράτηση" }) as typeof email;
    const again = translate({ Book: "Κλείστε θέση" }, greek) as typeof email;
    expect(again.lmx).toBe(greek.lmx.replace("Κράτηση", "Κλείστε θέση"));
  });

  it("builds a copy anew when the email changed, once every text is approved", () => {
    const changed = { ...email, lmx: `<Paragraph>Ahoy</Paragraph>${email.lmx}` };
    expect(translate({ Ahoy: "Ohé" }, french, changed)).toEqual({
      ok: false,
      reason: "incomplete",
      unapproved: 8,
    });
    expect(translate({ ...FRENCH, Ahoy: "Ohé" }, french, changed)).toEqual({
      ...french,
      lmx: `<Paragraph>Ohé</Paragraph>${french.lmx}`,
    });
  });

  it("asks for a new import of an email in an older form", () => {
    const outdated = { ok: false, reason: "outdated" };
    const documentHtml = document();
    const input = { sourceLmx: email.lmx, copy: null, approved: {} };
    expect(
      translateLoopsEmail({
        ...input,
        documentHtml: documentHtml.replace("{contact.firstName}", "&lt;!--HL_LOOPS_VAR_0--&gt;"),
      }),
    ).toEqual(outdated);
    expect(
      translateLoopsEmail({ ...input, documentHtml, sourceLmx: "<Paragraph>Hi</Paragraph>" }),
    ).toEqual(outdated);
  });

  it("reads the right strings of an email without a subject", () => {
    const untitled = { ...email, subject: "", previewText: "" };
    expect(translate(FRENCH, null, untitled)).toMatchObject({ subject: "", lmx: french.lmx });
  });
});

describe("missingLoopsSettings", () => {
  const source = {
    fromName: "Harbour",
    emailFormat: "plain" as const,
    replyToEmail: "",
    contactPropertiesFallbacks: { firstName: "there" },
  };

  it("gives a new copy the settings of its email", () => {
    expect(missingLoopsSettings(source, null)).toEqual({
      fromName: "Harbour",
      emailFormat: "plain",
      contactPropertiesFallbacks: { firstName: "there" },
    });
  });

  it("keeps what somebody set on the copy", () => {
    expect(
      missingLoopsSettings(source, {
        fromName: "Le port",
        emailFormat: "styled",
        contactPropertiesFallbacks: {},
      }),
    ).toEqual({ contactPropertiesFallbacks: { firstName: "there" } });
  });
});
