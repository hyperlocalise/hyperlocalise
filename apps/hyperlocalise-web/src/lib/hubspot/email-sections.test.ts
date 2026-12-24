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

import { applyApprovedHubspotHtmlTranslations } from "./apply-approved-translations";
import {
  buildEmailHtmlDocument,
  flattenHubspotDocument,
  readEmailHtmlDocument,
  unflattenHubspotDocument,
} from "./document";
import { localeStringsBySourceKey } from "./email-sections";

const html = (flat: Record<string, string>) =>
  buildEmailHtmlDocument(unflattenHubspotDocument(flat));

const SOURCE = html({
  "widgets.a.html": "<p>First</p>",
  "widgets.b.html": "<p>Second</p><p>Third</p>",
  "widgets.c.html": "<p>Fourth</p>",
});

/** The translations of a copy, by source text. */
function bySourceText(localeFlat: Record<string, string>) {
  const sources = extractHtmlIngestEntries(SOURCE);
  return Object.fromEntries(
    Object.entries(localeStringsBySourceKey(SOURCE, localeFlat)).map(([key, text]) => [
      sources[key],
      text,
    ]),
  );
}

describe("localeStringsBySourceKey", () => {
  it("keeps each translation on its own source text when the copy lacks a field", () => {
    expect(
      bySourceText({ "widgets.a.html": "<p>First</p>", "widgets.c.html": "<p>Quatrième</p>" }),
    ).toEqual({ Fourth: "Quatrième" });
  });

  it("leaves out a field with other paragraphs, and keeps the fields after it", () => {
    expect(
      bySourceText({
        "widgets.a.html": "<p>Premier</p><p>Encore</p>",
        "widgets.b.html": "<p>Deuxième</p><p>Troisième</p>",
      }),
    ).toEqual({ Second: "Deuxième", Third: "Troisième" });
  });
});

describe("applyApprovedHubspotHtmlTranslations", () => {
  it("writes a translation in its own field when the copy has other paragraphs", () => {
    const [key] = Object.entries(extractHtmlIngestEntries(SOURCE)).find(
      ([, text]) => text === "Fourth",
    )!;
    const applied = applyApprovedHubspotHtmlTranslations({
      storedEnvelopeHtml: SOURCE,
      remoteEnvelopeHtml: html({
        "widgets.a.html": "<p>Premier</p><p>Encore</p>",
        "widgets.b.html": "<p>Deuxième</p><p>Troisième</p>",
        "widgets.c.html": "<p>Ancien</p>",
      }),
      approved: { [key]: "Quatrième" },
    });
    expect(flattenHubspotDocument(readEmailHtmlDocument(applied))).toEqual({
      "widgets.a.html": "<p>First</p>",
      "widgets.b.html": "<p>Deuxième</p><p>Troisième</p>",
      "widgets.c.html": "<p>Quatrième</p>",
    });
  });
});
