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
import { extractHtmlIngestEntries } from "@/lib/projects/files/html-ingest-entries";
import { unescapeHtml } from "@/lib/projects/files/html-copy-source";

import type { LoopsEmailSettings } from "./client";
import { LOOPS_FIELD_ATTR } from "./lmx-document";
import { lmxShape, mapLmxTexts, readLmxTexts } from "./lmx-text";

export type LoopsEmailTexts = { subject: string; previewText?: string; lmx: string };

type LoopsField = { key: string; text: string };

const FIELD_TAG = new RegExp(`<(div|img)\\b[^>]*\\b${LOOPS_FIELD_ATTR}="([^"]+)"[^>]*>`, "g");
const ALT_VALUE = /(\salt=")([^"]*)"/;

/**
 * The string key and text of each field of an imported document. Keys come from the place of a text in
 * the page, so this writes each field's name where its text is, and reads which key has it.
 */
export function readLoopsDocumentFields(html: string): Map<string, LoopsField> {
  const texts = new Map<string, string>();
  let marked = "";
  let end = 0;
  for (const match of html.matchAll(FIELD_TAG)) {
    const [tag, element, field = ""] = match;
    const afterTag = match.index + tag.length;
    const textEnd = element === "img" ? afterTag : html.indexOf("</div>", afterTag);
    const text =
      element === "img" ? (ALT_VALUE.exec(tag)?.[2] ?? "") : html.slice(afterTag, textEnd);
    marked += html.slice(end, match.index);
    if (!text.trim()) {
      marked += html.slice(match.index, textEnd);
    } else if (element === "img") {
      marked += tag.replace(ALT_VALUE, `$1${field}"`);
    } else {
      marked += `${tag}${field}`;
    }
    texts.set(field, unescapeHtml(text));
    end = textEnd;
  }
  marked += html.slice(end);

  const fields = new Map<string, LoopsField>();
  for (const [key, field] of Object.entries(extractHtmlIngestEntries(marked))) {
    const text = texts.get(field);
    if (text !== undefined) {
      fields.set(field, { key, text });
    }
  }
  return fields;
}

/** The copy with the approved translations, or why it cannot be written. */
export type LoopsTranslation =
  | { ok: true; texts: LoopsEmailTexts }
  /** The project has another version of the email than the last import read. */
  | { ok: false; reason: "outdated" }
  /** The copy in Loops was built from another version of the email, and some texts are not approved. */
  | { ok: false; reason: "incomplete"; unapproved: number };

/** Emails imported before December 2026 have these comments where Loops has `{contact.firstName}`. */
const OLD_VARIABLE = "HL_LOOPS_VAR_";

/**
 * Puts the approved translations into an email. An existing copy that is built like the email keeps its
 * own text where no translation is approved, and its own links and styles. One that is built otherwise
 * is written anew, once every text has an approved translation.
 */
export function translateLoopsEmail(input: {
  documentHtml: string;
  sourceLmx: string;
  copy: LoopsEmailTexts | null;
  approved: Record<string, string>;
}): LoopsTranslation {
  const { sourceLmx, copy, approved } = input;
  const fields = readLoopsDocumentFields(input.documentHtml);
  const source = readLmxTexts(sourceLmx);
  const segments = [...fields.keys()].filter((field) => field.startsWith("segment-"));
  if (segments.length !== source.segments.length || input.documentHtml.includes(OLD_VARIABLE)) {
    return { ok: false, reason: "outdated" };
  }

  let unapproved = 0;
  const translations = new Map<string, string>();
  for (const [field, { key }] of fields) {
    const translation = unescapeHtml(approved[key] ?? "").trim();
    if (translation) {
      translations.set(field, translation);
    } else {
      unapproved += 1;
    }
  }

  const keepsCopy = copy !== null && lmxShape(copy.lmx) === lmxShape(sourceLmx);
  if (copy && !keepsCopy && unapproved > 0) {
    return { ok: false, reason: "incomplete", unapproved };
  }
  const text = (field: string) => translations.get(field);
  const base = keepsCopy ? copy : null;
  return {
    ok: true,
    texts: {
      subject: text("subject") ?? base?.subject ?? fields.get("subject")?.text ?? "",
      previewText:
        text("previewText") ?? base?.previewText ?? fields.get("previewText")?.text ?? undefined,
      lmx: mapLmxTexts(base?.lmx ?? sourceLmx, (kind, index) => text(`${kind}-${index}`)),
    },
  };
}

const isMissing = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (typeof value === "object" && Object.keys(value).length === 0);

/**
 * What a copy still needs from the email that it translates: its sender, and what Loops writes where a
 * value such as the first name is not known. What somebody set on the copy stays.
 */
export function missingLoopsSettings(
  source: LoopsEmailSettings,
  copy: LoopsEmailSettings | null,
): LoopsEmailSettings {
  const settings: LoopsEmailSettings = {
    fromName: source.fromName,
    fromEmail: source.fromEmail,
    replyToEmail: source.replyToEmail,
    ccEmail: source.ccEmail,
    bccEmail: source.bccEmail,
    footerId: source.footerId,
    contactPropertiesFallbacks: source.contactPropertiesFallbacks,
    eventPropertiesFallbacks: source.eventPropertiesFallbacks,
    dataVariablesFallbacks: source.dataVariablesFallbacks,
    // Every email has a format, so a copy that exists has its own.
    ...(copy ? {} : { emailFormat: source.emailFormat }),
  };
  return Object.fromEntries(
    Object.entries(settings).filter(
      ([name, value]) =>
        !isMissing(value) && isMissing(copy?.[name as keyof LoopsEmailSettings] ?? undefined),
    ),
  );
}
