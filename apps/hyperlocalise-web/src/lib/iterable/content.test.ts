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
  hashIterableText,
  type IterableFields,
  iterableCopyTranslations,
  parseIterableContent,
  serializeIterableContent,
  translateIterableContent,
} from "./content";

const email = (fields: Partial<IterableFields> = {}) => ({
  subject: "Hi {{firstName}}",
  preheaderText: "Your ticket",
  html: '<p>Hello {{firstName}}, welcome.</p>{{#if vip}}<p>Lounge</p>{{/if}}<p><a href="https://x.test/{{id}}">Book</a></p>',
  plainText: "Hello\nWelcome & enjoy",
  ...fields,
});
const french = (fields: Partial<IterableFields> = {}) =>
  email({
    subject: "Salut {{firstName}}",
    preheaderText: "Votre billet",
    html: '<p>Bonjour {{firstName}}, bienvenue.</p>{{#if vip}}<p>Salon</p>{{/if}}<p><a href="https://x.test/{{id}}">Réservez</a></p>',
    plainText: "Bonjour\nBienvenue",
    ...fields,
  });
const file = serializeIterableContent("email", email());
const keyOf = (text: string) =>
  Object.entries(extractHtmlIngestEntries(file.content)).find(([, value]) => value === text)![0];

describe("iterable content", () => {
  it.each([
    ["email", email({ html: "</div><p>Loose</p><div>" })],
    ["in_app", { title: "Hi", subtitle: "", icon: "", html: "<p>Hi {{firstName}}</p>" }],
    ["snippet", { content: "Hello {{firstName}}" }],
    ["push", { title: "Hi", message: "Hello {{firstName}}" }],
    ["sms", { message: "Hello" }],
  ] as const)("reads back what it wrote (%s)", (kind, fields) => {
    const { content, tokens } = serializeIterableContent(kind, fields);
    expect(parseIterableContent(kind, content, tokens)).toEqual(fields);
  });

  it("shows variables in their sentence, and no strings for tags alone", () => {
    const strings = Object.values(extractHtmlIngestEntries(file.content));
    expect(strings).toEqual(
      expect.arrayContaining(["Hi {{firstName}}", "Hello {{firstName}}, welcome.", "Lounge"]),
    );
    expect(strings.join()).not.toContain("#if");
  });

  it("matches a language's text by field, also when a field is empty or has other blocks", () => {
    const read = (remote: IterableFields) =>
      iterableCopyTranslations({ kind: "email", sourceContent: file.content, remote });
    const all = read(french());
    expect(all[keyOf("Hi {{firstName}}")]).toBe("Salut {{firstName}}");
    expect(all[keyOf("Hello {{firstName}}, welcome.")]).toBe("Bonjour {{firstName}}, bienvenue.");

    const others = read(french({ preheaderText: "", html: "<p>Promo</p><p>Bonjour</p>" }));
    expect(others).toEqual({
      [keyOf("Hi {{firstName}}")]: "Salut {{firstName}}",
      [keyOf("Hello")]: "Bonjour",
      [keyOf("Welcome &amp; enjoy")]: "Bienvenue",
    });
  });

  it("keeps what Iterable has for strings that are not approved", () => {
    const approved = { [keyOf("Your ticket")]: "Billet" };
    const translate = (remote: IterableFields | null) =>
      translateIterableContent({
        kind: "email",
        sourceContent: file.content,
        sourceTokens: file.tokens,
        approved,
        remote,
      });
    expect(translate(null)).toEqual(email({ preheaderText: "Billet" }));
    expect(translate(french())).toEqual(french({ preheaderText: "Billet" }));
  });

  it("translates the fields of a push notification", () => {
    const source = { title: "Hi", message: "Hello" };
    const { content } = serializeIterableContent("push", source);
    expect(
      translateIterableContent({
        kind: "push",
        sourceContent: content,
        sourceTokens: {},
        approved: { title: "Salut" },
        remote: null,
      }),
    ).toEqual({ title: "Salut", message: "Hello" });
    expect(
      iterableCopyTranslations({
        kind: "push",
        sourceContent: content,
        remote: { title: "Salut", message: "Hello" },
      }),
    ).toEqual({ title: "Salut" });
  });

  it("sees a change of text, not of markup", () => {
    const hash = hashIterableText("email", french());
    expect(hashIterableText("email", french({ html: `<div>${french().html}</div>` }))).toBe(hash);
    expect(hashIterableText("email", french({ preheaderText: "Billet" }))).not.toBe(hash);
  });
});
