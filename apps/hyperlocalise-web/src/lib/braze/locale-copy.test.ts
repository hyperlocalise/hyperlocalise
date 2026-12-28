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

import { buildBrazeEnvelope } from "./html-envelope";
import { buildBrazeCopy, hashBrazeCopyTexts, readBrazeCopyTranslations } from "./locale-copy";

const SOURCE = {
  subject: "Welcome",
  preheader: "Your ticket",
  body: '<p>Hello</p><p>Sail <b>today</b> or <a href="/en">later</a></p>',
  plaintext_body: "",
};
const FRENCH = {
  subject: "Bienvenue",
  preheader: "Votre billet",
  body: '<p>Bonjour</p><p><a href="/fr">Plus tard</a> ou <b>aujourd\'hui</b></p>',
  plaintext_body: "",
};
const envelope = (fields: Record<string, string>) => buildBrazeEnvelope("email_template", fields);

/** Reads a copy's translations by source text. */
function readBySource(source: typeof SOURCE, copy: Record<string, string>) {
  const texts = extractHtmlIngestEntries(envelope(source));
  const { entries, ...rest } = readBrazeCopyTranslations("email_template", envelope(source), copy);
  return {
    ...rest,
    texts: Object.fromEntries(
      Object.entries(entries).map(([key, translation]) => [texts[key], translation]),
    ),
  };
}

function build(
  source: typeof SOURCE,
  copy: Record<string, string> | null,
  approvedTexts: Record<string, string>,
  mayRebuild = true,
) {
  const approved = Object.fromEntries(
    Object.entries(extractHtmlIngestEntries(envelope(source))).flatMap(([key, text]) =>
      approvedTexts[text] ? [[key, approvedTexts[text]]] : [],
    ),
  );
  return buildBrazeCopy({
    kind: "email_template",
    sourceEnvelope: envelope(source),
    approved,
    copy,
    mayRebuild,
  });
}

describe("readBrazeCopyTranslations", () => {
  it("matches texts field by field, so a copy without preview text shifts nothing", () => {
    expect(readBySource(SOURCE, { ...FRENCH, preheader: "" })).toMatchObject({
      texts: { Welcome: "Bienvenue", Hello: "Bonjour" },
      otherFields: [],
    });
  });

  it("leaves out a body with other paragraphs, and text that is still the source's", () => {
    expect(
      readBySource(SOURCE, { ...FRENCH, subject: "Welcome", body: `<p>Neuf</p>${FRENCH.body}` }),
    ).toEqual({ texts: { "Your ticket": "Votre billet" }, keyCount: 4, otherFields: ["body"] });
  });
});

describe("buildBrazeCopy", () => {
  const { entries } = readBrazeCopyTranslations("email_template", envelope(SOURCE), FRENCH);

  it("gives a copy back as it was with the translations read from it, its own links included", () => {
    const input = {
      kind: "email_template" as const,
      sourceEnvelope: envelope(SOURCE),
      approved: entries,
      mayRebuild: true,
    };
    expect(buildBrazeCopy({ ...input, copy: FRENCH })).toEqual({ fields: FRENCH, keptFields: [] });
    expect(buildBrazeCopy({ ...input, copy: null }).fields.body).toBe(
      FRENCH.body.replace("/fr", "/en"),
    );
  });

  it("keeps the copy's own text where nothing is approved", () => {
    expect(build(SOURCE, FRENCH, { Hello: "Salut" }).fields).toEqual({
      ...FRENCH,
      body: FRENCH.body.replace("Bonjour", "Salut"),
    });
  });

  it("makes a body with other paragraphs again once all of it is approved", () => {
    const source = { ...SOURCE, body: "<p>Hello</p><p>New</p><p>Bye</p>" };
    const texts = { Welcome: "Salut", Hello: "Bonjour", New: "Nouveau" };
    expect(build(source, FRENCH, texts)).toEqual({
      fields: { ...FRENCH, subject: "Salut" },
      keptFields: ["body"],
    });
    const all = { ...texts, Bye: "Au revoir" };
    expect(build(source, FRENCH, all)).toEqual({
      fields: {
        ...FRENCH,
        subject: "Salut",
        body: "<p>Bonjour</p><p>Nouveau</p><p>Au revoir</p>",
      },
      keptFields: [],
    });
    expect(build(source, FRENCH, all, false).keptFields).toEqual(["body"]);
  });

  it("fills a field that the copy does not have yet", () => {
    expect(
      build(SOURCE, { ...FRENCH, preheader: "" }, { "Your ticket": "Billet" }).fields.preheader,
    ).toBe("Billet");
  });
});

describe("hashBrazeCopyTexts", () => {
  it("changes with the text of a copy, not with its layout", () => {
    const hash = (fields: Record<string, string>) => hashBrazeCopyTexts("email_template", fields);
    expect(hash({ ...FRENCH, body: FRENCH.body.replace("<p>", '<p style="margin:0">') })).toBe(
      hash(FRENCH),
    );
    expect(hash({ ...FRENCH, subject: "Salut" })).not.toBe(hash(FRENCH));
  });
});
