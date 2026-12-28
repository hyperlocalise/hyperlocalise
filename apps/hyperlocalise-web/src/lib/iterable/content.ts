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

import { createHash } from "node:crypto";

import { hasSameStrings, withSourceTags } from "@/lib/marketing-emails/html-strings";
import {
  applyHtmlIngestTranslations,
  extractHtmlIngestEntries,
  htmlPlaceholdersMatch,
} from "@/lib/projects/files/html-ingest-entries";

import { protectIterableHandlebars, restoreIterableHandlebars } from "./handlebars";
import type { IterableResourceKind } from "./types";

const FIELD_ATTR = "data-hl-iterable-field";
const DOCUMENT_START = "<!doctype html><html><body>";
const DOCUMENT_END = "</body></html>";

/** `lines` is plain text whose line breaks matter. */
type FieldFormat = "text" | "html" | "lines";

/** The fields of an HTML file, in the order in which the file has them. */
const HTML_FIELDS = {
  email: { subject: "text", preheaderText: "text", html: "html", plainText: "lines" },
  in_app: { title: "text", subtitle: "text", icon: "text", html: "html" },
  snippet: { content: "html" },
} as const satisfies Record<string, Record<string, FieldFormat>>;

/** The fields of a JSON file. A field's name is its string key. */
const JSON_FIELDS = {
  push: ["title", "message"],
  sms: ["message"],
} as const;

type IterableHtmlKind = keyof typeof HTML_FIELDS;
/** What people read of a template or snippet, by field. */
export type IterableFields = Readonly<Record<string, string>>;
export type IterableTokens = Readonly<Record<string, readonly string[]>>;

function isHtmlKind(kind: IterableResourceKind): kind is IterableHtmlKind {
  return kind in HTML_FIELDS;
}

function htmlFields(kind: IterableHtmlKind): Array<[string, FieldFormat]> {
  return Object.entries(HTML_FIELDS[kind]);
}

function jsonFields(kind: IterableResourceKind): readonly string[] {
  return isHtmlKind(kind) ? [] : JSON_FIELDS[kind];
}

export function iterableContentType(kind: IterableResourceKind): "text/html" | "application/json" {
  return isHtmlKind(kind) ? "text/html" : "application/json";
}

export function hashIterableContent(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function unescapeHtml(value: string): string {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&gt;", ">")
    .replaceAll("&lt;", "<")
    .replaceAll("&amp;", "&");
}

function encodeField(format: FieldFormat, value: string): string {
  switch (format) {
    case "html":
      return value;
    case "text":
      return escapeHtml(value);
    case "lines":
      return value
        ? value
            .split(/\r?\n/)
            .map((line) => `<p>${escapeHtml(line)}</p>`)
            .join("")
        : "";
  }
}

function decodeField(format: FieldFormat, value: string): string {
  // Files imported by earlier versions have plain text without paragraphs.
  if (format === "lines" && value.startsWith("<p>")) {
    return unescapeHtml(value.slice("<p>".length, -"</p>".length).replaceAll("</p><p>", "\n"));
  }
  return format === "html" ? value : unescapeHtml(value);
}

function fieldStart(name: string): string {
  return `<div ${FIELD_ATTR}="${name}">`;
}

/** The HTML inside a field. The template's own tags may not be balanced. */
function readFieldHtml(kind: IterableHtmlKind, documentHtml: string, name: string): string {
  const names = htmlFields(kind).map(([field]) => field);
  const start = documentHtml.indexOf(fieldStart(name));
  if (start < 0) {
    return "";
  }
  const next = names[names.indexOf(name) + 1];
  const end = documentHtml.lastIndexOf(`</div>${next ? fieldStart(next) : DOCUMENT_END}`);
  return documentHtml.slice(start + fieldStart(name).length, end < 0 ? undefined : end);
}

/** A document with these fields. The HTML in `fieldsHtml` is ready to use. */
function buildDocument(
  kind: IterableHtmlKind,
  fieldsHtml: Readonly<Record<string, string>>,
): string {
  const blocks = htmlFields(kind).map(
    ([name]) => `${fieldStart(name)}${fieldsHtml[name] ?? ""}</div>`,
  );
  return `${DOCUMENT_START}${blocks.join("")}${DOCUMENT_END}`;
}

/** The file for a template or snippet, and the Handlebars tags that are not in it. */
export function serializeIterableContent(
  kind: IterableResourceKind,
  fields: IterableFields,
): { content: string; tokens: Record<string, string[]> } {
  if (!isHtmlKind(kind)) {
    const values = jsonFields(kind).map((name) => [name, fields[name] ?? ""]);
    return { content: JSON.stringify(Object.fromEntries(values), null, 2), tokens: {} };
  }
  const tokens: Record<string, string[]> = {};
  const fieldsHtml: Record<string, string> = {};
  for (const [name, format] of htmlFields(kind)) {
    let value = fields[name] ?? "";
    if (format === "html") {
      const taken = protectIterableHandlebars(value);
      value = taken.text;
      tokens[name] = taken.tokens;
    }
    fieldsHtml[name] = encodeField(format, value);
  }
  return { content: buildDocument(kind, fieldsHtml), tokens };
}

/** Reads a file back into the fields that Iterable has. */
export function parseIterableContent(
  kind: IterableResourceKind,
  content: string,
  tokens: IterableTokens,
): IterableFields {
  if (!isHtmlKind(kind)) {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    return Object.fromEntries(
      jsonFields(kind).map((name) => [name, typeof parsed[name] === "string" ? parsed[name] : ""]),
    );
  }
  return Object.fromEntries(
    htmlFields(kind).map(([name, format]) => [
      name,
      restoreIterableHandlebars(
        decodeField(format, readFieldHtml(kind, content, name)),
        tokens[name] ?? [],
      ),
    ]),
  );
}

type FieldStrings = {
  /** The strings of the field alone, whatever the other fields hold. */
  strings: Record<string, string>;
  /** The keys that these strings have in the whole file. */
  fileKeys: string[];
};

/**
 * The strings of each field. String keys are positions in the whole file, so an empty preheader or one
 * block more moves the keys of all that follow. Field by field, only the field that differs is lost.
 */
function readFieldStrings(kind: IterableHtmlKind, content: string): Record<string, FieldStrings> {
  const allKeys = Object.keys(extractHtmlIngestEntries(content));
  const result: Record<string, FieldStrings> = {};
  let position = 0;
  for (const [name] of htmlFields(kind)) {
    const strings = extractHtmlIngestEntries(
      buildDocument(kind, { [name]: readFieldHtml(kind, content, name) }),
    );
    const count = Object.keys(strings).length;
    result[name] = { strings, fileKeys: allKeys.slice(position, position + count) };
    position += count;
  }
  if (position !== allKeys.length) {
    // Tags that are not balanced can join two fields. Then no string has a sure place.
    return {};
  }
  return result;
}

/**
 * Puts approved translations into a template.
 *
 * With `remote`, the text that Iterable has in that language, a string that is not approved keeps that text
 * instead of going back to the source language. A field comes from the source when the source has other
 * blocks, or other links in an approved sentence: it has changed since.
 */
export function translateIterableContent(input: {
  kind: IterableResourceKind;
  sourceContent: string;
  sourceTokens: IterableTokens;
  approved: Readonly<Record<string, string>>;
  remote: IterableFields | null;
}): IterableFields {
  const { kind, sourceContent, sourceTokens, approved, remote } = input;
  if (!isHtmlKind(kind)) {
    const source = parseIterableContent(kind, sourceContent, {});
    return Object.fromEntries(
      jsonFields(kind).map((name) => [
        name,
        approved[name]?.trim() ? approved[name] : remote?.[name] || source[name] || "",
      ]),
    );
  }
  const translated: Record<string, string> = {
    ...parseIterableContent(
      kind,
      applyHtmlIngestTranslations(sourceContent, { ...approved }),
      sourceTokens,
    ),
  };
  if (!remote) {
    return translated;
  }
  const remoteFile = serializeIterableContent(kind, remote);
  const sourceStrings = readFieldStrings(kind, sourceContent);
  const remoteStrings = readFieldStrings(kind, remoteFile.content);
  for (const [name] of htmlFields(kind)) {
    const source = sourceStrings[name];
    const current = remoteStrings[name];
    if (!remote[name]?.trim() || !source || !current) {
      continue;
    }
    const approvedStrings: Record<string, string> = {};
    Object.keys(source.strings).forEach((key, index) => {
      const text = approved[source.fileKeys[index]!];
      if (text?.trim()) {
        approvedStrings[key] = restoreIterableHandlebars(text, sourceTokens[name] ?? []);
      }
    });
    if (Object.keys(approvedStrings).length === 0 && Object.keys(source.strings).length > 0) {
      translated[name] = remote[name];
      continue;
    }
    const fitsRemote =
      hasSameStrings(current.strings, source.strings) &&
      Object.entries(approvedStrings).every(([key, text]) =>
        htmlPlaceholdersMatch(current.strings[key]!, text),
      );
    if (fitsRemote) {
      const fieldDocument = buildDocument(kind, {
        [name]: readFieldHtml(kind, remoteFile.content, name),
      });
      translated[name] = parseIterableContent(
        kind,
        applyHtmlIngestTranslations(fieldDocument, approvedStrings),
        remoteFile.tokens,
      )[name]!;
    }
  }
  return translated;
}

/**
 * The translations that Iterable has in a language, under the keys of the source file. A string that is
 * still in the source language is left out, and so is a field with other blocks than the source.
 */
export function iterableCopyTranslations(input: {
  kind: IterableResourceKind;
  sourceContent: string;
  remote: IterableFields;
}): Record<string, string> {
  const { kind, sourceContent, remote } = input;
  const translations: Record<string, string> = {};
  if (!isHtmlKind(kind)) {
    const source = parseIterableContent(kind, sourceContent, {});
    for (const name of jsonFields(kind)) {
      const text = remote[name];
      if (source[name]?.trim() && text?.trim() && text !== source[name]) {
        translations[name] = text;
      }
    }
    return translations;
  }
  const sourceStrings = readFieldStrings(kind, sourceContent);
  const remoteStrings = readFieldStrings(kind, serializeIterableContent(kind, remote).content);
  for (const [name] of htmlFields(kind)) {
    const source = sourceStrings[name];
    const copy = remoteStrings[name];
    if (!source || !copy || !hasSameStrings(source.strings, copy.strings)) {
      continue;
    }
    Object.entries(source.strings).forEach(([key, sourceText], index) => {
      const text = withSourceTags(sourceText, copy.strings[key]!);
      if (text.trim() && text !== sourceText && htmlPlaceholdersMatch(sourceText, text)) {
        translations[source.fileKeys[index]!] = text;
      }
    });
  }
  return translations;
}

const TEXT_HASH_PREFIX = "text:";

/** Tells whether the text in a language changed in Iterable since it was imported or pushed. */
export function hashIterableText(kind: IterableResourceKind, fields: IterableFields): string {
  const { content } = serializeIterableContent(kind, fields);
  const text = isHtmlKind(kind)
    ? JSON.stringify(Object.values(extractHtmlIngestEntries(content)))
    : content;
  return `${TEXT_HASH_PREFIX}${hashIterableContent(text)}`;
}

/** Earlier versions kept a hash of the HTML, which says nothing about the text. */
export function isIterableTextHash(hash: string | undefined): hash is string {
  return hash?.startsWith(TEXT_HASH_PREFIX) ?? false;
}

export function isIterableContentEmpty(fields: IterableFields): boolean {
  return Object.values(fields).every((value) => !value.trim());
}
