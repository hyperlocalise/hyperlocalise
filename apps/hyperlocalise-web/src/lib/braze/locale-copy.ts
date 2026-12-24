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
import {
  applyHtmlIngestTranslations,
  extractHtmlIngestEntriesInOrder,
  HTML_PLACEHOLDER_TOKEN,
} from "@/lib/projects/files/html-ingest-entries";

import { htmlInlineTagsForTexts } from "@/lib/projects/files/html-inline-tags";

import {
  type BrazeTemplateFields,
  type BrazeTemplateKind,
  buildBrazeEnvelope,
  hashBrazeContent,
  readBrazeEnvelope,
  splitBrazeEnvelope,
} from "./html-envelope";

type Text = {
  /** Names the text in the whole file. */
  key: string;
  /** Names the text in its section. */
  sectionKey: string;
  text: string;
};
type Section = { name: string; html: string; texts: Text[] };

/**
 * The texts of an envelope, field by field. A key counts the texts before it in the file, so a copy
 * without preview text has other keys than its source. In a section the keys are the same.
 */
function readSections(kind: BrazeTemplateKind, envelope: string): Section[] {
  const whole = extractHtmlIngestEntriesInOrder(envelope);
  let count = 0;
  const sections = splitBrazeEnvelope(kind, envelope).map(({ name, html }) => ({
    name,
    html,
    texts: extractHtmlIngestEntriesInOrder(html).map(({ key: sectionKey, text }) => {
      const key = whole[count]?.key ?? "";
      count += 1;
      return { key, sectionKey, text };
    }),
  }));
  const isSame =
    count === whole.length &&
    sections.flatMap(({ texts }) => texts).every(({ text }, index) => text === whole[index]?.text);
  // HTML too broken to read a field by itself is one section.
  return isSame
    ? sections
    : [
        {
          name: "text",
          html: envelope,
          texts: whole.map(({ key, text }) => ({ key, sectionKey: key, text })),
        },
      ];
}

function readTokens(text: string): string[] {
  return text.match(HTML_PLACEHOLDER_TOKEN) ?? [];
}

/** Whether two sections have the same paragraphs, whatever their language. */
function hasSameShape(left: Section, right: Section): boolean {
  return (
    left.texts.length === right.texts.length &&
    left.texts.every(({ sectionKey, text }, index) => {
      const other = right.texts[index]!;
      return (
        sectionKey === other.sectionKey && readTokens(text).length === readTokens(other.text).length
      );
    })
  );
}

/** The placeholders of a text, in order, with the tags they stand for. */
function readTags(section: Section, text: string): Array<{ token: string; tag: string }> {
  const tags = htmlInlineTagsForTexts(section.html, new Map([["text", text]])).get("text");
  return readTokens(text).map((token) => ({ token, tag: tags?.[token.slice(1, -1)] ?? "" }));
}

function tagName(tag: string): string {
  return /^<\/?[^\s/>]*/.exec(tag)?.[0].toLowerCase() ?? "";
}

/**
 * Rewrites a translation of `from` for the same text elsewhere, `to`. Each tag becomes the one that
 * is the same there, or else one with the same name: a copy's links may lead elsewhere.
 */
function moveTags(
  translation: string,
  from: { section: Section; text: string },
  to: { section: Section; text: string },
): string {
  const free = readTags(to.section, to.text);
  const wanted = readTags(from.section, from.text);
  const moved = new Map<string, string>();
  for (const isMatch of [
    (left: string, right: string) => left === right,
    (left: string, right: string) => tagName(left) === tagName(right),
    () => true,
  ]) {
    for (const { token, tag } of wanted) {
      const index = moved.has(token) ? -1 : free.findIndex((other) => isMatch(tag, other.tag));
      if (index >= 0) {
        moved.set(token, free.splice(index, 1)[0]!.token);
      }
    }
  }
  return translation.replace(HTML_PLACEHOLDER_TOKEN, (token) => moved.get(token) ?? token);
}

/** Tells whether the text of a copy changed in Braze since it was imported or pushed. */
export function hashBrazeCopyTexts(kind: BrazeTemplateKind, copy: BrazeTemplateFields): string {
  const texts = readSections(kind, buildBrazeEnvelope(kind, copy)).map((section) =>
    section.texts.map(({ text }) => text),
  );
  return hashBrazeContent(JSON.stringify(texts));
}

/**
 * The translations in a copy, by the keys of its source. Text that is the same as the source is not
 * a translation. A field with other paragraphs than the source is left out, and named in
 * `otherFields`, because its texts can't be told apart.
 */
export function readBrazeCopyTranslations(
  kind: BrazeTemplateKind,
  sourceEnvelope: string,
  copy: BrazeTemplateFields,
): { entries: Record<string, string>; keyCount: number; otherFields: string[] } {
  const source = readSections(kind, sourceEnvelope);
  const copied = readSections(kind, buildBrazeEnvelope(kind, copy));
  const entries: Record<string, string> = {};
  const otherFields: string[] = [];
  for (const section of source) {
    const other = copied.find(({ name }) => name === section.name);
    if (section.texts.length === 0) {
      continue;
    }
    if (!other || !hasSameShape(section, other)) {
      if (!other || other.texts.length > 0) {
        otherFields.push(section.name);
      }
      continue;
    }
    for (const [index, { key, text }] of section.texts.entries()) {
      const copiedText = other.texts[index]!.text;
      const translation = moveTags(
        copiedText,
        { section: other, text: copiedText },
        { section, text },
      );
      if (translation.trim() && translation !== text) {
        entries[key] = translation;
      }
    }
  }
  return {
    entries,
    keyCount: source.reduce((sum, { texts }) => sum + texts.length, 0),
    otherFields,
  };
}

/**
 * What a copy should say. Text that is not approved keeps what the copy has. A field of the copy with
 * other paragraphs than the source is made again from the source, but only once all its texts are
 * approved and only when `mayRebuild`. Otherwise it stays as it is, and `keptFields` names it.
 */
export function buildBrazeCopy(input: {
  kind: BrazeTemplateKind;
  sourceEnvelope: string;
  approved: Record<string, string>;
  /** The copy as Braze has it, or null for a new one. */
  copy: BrazeTemplateFields | null;
  mayRebuild: boolean;
}): { fields: BrazeTemplateFields; keptFields: string[] } {
  const { kind, sourceEnvelope, approved, copy } = input;
  const copied = copy ? readSections(kind, buildBrazeEnvelope(kind, copy)) : [];
  const fields: BrazeTemplateFields = { ...copy };
  const keptFields: string[] = [];
  for (const section of readSections(kind, sourceEnvelope)) {
    const other = copied.find(({ name }) => name === section.name);
    let base = section;
    if (copy) {
      const isApproved = section.texts.every(({ key }) => approved[key]?.trim());
      if (other && hasSameShape(section, other)) {
        base = other;
      } else if (other?.texts.length !== 0 && !(input.mayRebuild && isApproved)) {
        keptFields.push(section.name);
        continue;
      }
    }
    const translations = section.texts.flatMap(({ key, text }, index) => {
      const translation = approved[key];
      const { sectionKey, text: baseText } = base.texts[index]!;
      return translation?.trim()
        ? [
            [
              sectionKey,
              moveTags(translation, { section, text }, { section: base, text: baseText }),
            ],
          ]
        : [];
    });
    const html = applyHtmlIngestTranslations(base.html, Object.fromEntries(translations));
    const translated = readBrazeEnvelope(kind, html);
    Object.assign(
      fields,
      section.name in translated ? { [section.name]: translated[section.name] } : translated,
    );
  }
  return { fields, keptFields };
}
