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
  OOXML_TOKEN_MARKER,
  normalizeOoxmlText,
  stripLeakedOoxmlTokenNames,
} from "@/lib/translation/ooxml/ooxml-paragraph";

import {
  ATTRIBUTE_BODY,
  attributeValue,
  decodeXmlEntities,
  escapeXmlCharacters,
} from "./xlsx-parts";

// Mirrors internal/i18n/translationfileparser/xlsx-headers-footers.go; keep both in sync.
//
// Excel stores a page header as one string with the left, center and right part, and codes for
// what it fills in or how it looks: `&L&"Arial,Bold"Annual report&CPage &P of &N`. Each part
// with a letter in it is one entry, keyed by its place, such as `Sheet1!header:left`.
// Formatting codes and spaces around the text stay out of the entry. Codes inside it are
// placeholders of the Office family, where <hex> is the code and <n> its rank among the part's
// codes in sorted order, so a translation that moves a code reads back the same.

export type XlsxHeaderFooterEntry = {
  key: string;
  text: string;
  sheet: string;
  comment: string;
  maxLength: number;
  inlineTags?: Record<string, string>;
};

/** The most UTF-16 characters Excel opens in one header or footer, codes included. */
const MAX_LENGTH = 255;
const PRESERVE_PLACEHOLDERS_LINE =
  "Preserve every placeholder token matching \\x1eHLOXPH_…\\x1f exactly (do not translate, remove, or rename them). Each one stands for something Excel fills in or for formatting, such as the page number.";
const LETTER_PATTERN = /\p{L}/u;
const TOKEN_PATTERN = new RegExp(`${OOXML_TOKEN_MARKER}[A-F0-9]+_[0-9]+\x1f`, "g");
const CODE_PATTERN =
  /&(?:"[^"]*"|[0-9]{1,3}|[Kk](?:[0-9]{2}[+-][0-9]{3}|[0-9A-Fa-f]{6})|[PpNn](?:[+-][0-9]+)?|[\s\S])|_x[0-9A-Fa-f]{4}_/gu;
/** Codes that only change how the text after them looks. */
const FORMAT_CODE_PATTERN = /^&["0-9BbIiUuEeSsXxYyKkOoHh]/;
const LEADING_SPACE = /^[ \t\r\n]*/;
const TRAILING_SPACE = /[ \t\r\n]*$/;

type Section = "left" | "center" | "right";
type Piece = { text: string; code: boolean };
type Part = {
  /** The whole part as written, its section code included. */
  raw: string;
  /** The section code as written, empty for text before the first one, printed in the center. */
  marker: string;
  section: Section;
  /** Formatting codes and spaces around the body, as written. */
  lead: string;
  trail: string;
  body: Piece[];
  /** The placeholder of each code in the body, in order. */
  tokens: string[];
};

const FIELDS = [
  { element: "oddHeader", id: "header", name: "Page header" },
  { element: "oddFooter", id: "footer", name: "Page footer" },
  { element: "evenHeader", id: "even-header", name: "Header of even pages" },
  { element: "evenFooter", id: "even-footer", name: "Footer of even pages" },
  { element: "firstHeader", id: "first-header", name: "Header of the first page" },
  { element: "firstFooter", id: "first-footer", name: "Footer of the first page" },
] as const;
type Field = (typeof FIELDS)[number];

const SECTIONS: Readonly<Record<string, Section>> = { L: "left", C: "center", R: "right" };

const TAG_NAMES: Readonly<Record<string, string>> = {
  '"': "font",
  P: "page",
  N: "pages",
  D: "date",
  T: "time",
  Z: "path",
  F: "file",
  A: "sheet",
  G: "picture",
  B: "b",
  I: "i",
  U: "u",
  E: "u",
  S: "strike",
  X: "sup",
  Y: "sub",
  K: "color",
};

function tagName(code: string): string {
  if (code.startsWith("_")) {
    return "break";
  }
  const letter = code.slice(1, 2);
  return /[0-9]/.test(letter) ? "size" : (TAG_NAMES[letter.toUpperCase()] ?? "code");
}

function codeHex(code: string): string {
  return Array.from(new TextEncoder().encode(code), (byte) =>
    byte.toString(16).toUpperCase().padStart(2, "0"),
  ).join("");
}

function parseHeaderFooter(value: string): Part[] {
  const parts: Part[] = [];
  let marker = "";
  let section: Section = "center";
  let pieces: Piece[] = [];
  let start = 0;
  const flush = (end: number) => {
    if (end > start) {
      parts.push(headerFooterPart(value.slice(start, end), marker, section, pieces));
    }
    pieces = [];
    start = end;
  };
  const addText = (text: string) => {
    const last = pieces.at(-1);
    if (!text) return;
    if (last && !last.code) last.text += text;
    else pieces.push({ text, code: false });
  };
  let position = 0;
  for (const match of value.matchAll(CODE_PATTERN)) {
    const code = match[0];
    addText(value.slice(position, match.index));
    position = match.index + code.length;
    const next = code.length === 2 ? SECTIONS[code.slice(1).toUpperCase()] : undefined;
    if (code === "&&") {
      addText("&");
    } else if (next) {
      flush(match.index);
      marker = code;
      section = next;
    } else {
      pieces.push({ text: code, code: true });
    }
  }
  // A single ampersand at the end is not a code, and Excel prints nothing for it.
  addText(value.slice(position).replace(/&$/, ""));
  flush(value.length);
  return parts;
}

function headerFooterPart(raw: string, marker: string, section: Section, pieces: Piece[]): Part {
  const body = [...pieces];
  let lead = "";
  let trail = "";
  for (let first = body[0]; first; first = body[0]) {
    if (first.code && !FORMAT_CODE_PATTERN.test(first.text)) break;
    const outside = first.code ? first.text : (LEADING_SPACE.exec(first.text)?.[0] ?? "");
    lead += outside;
    if (outside.length < first.text.length) {
      body[0] = { text: first.text.slice(outside.length), code: false };
      break;
    }
    body.shift();
  }
  for (let last = body.at(-1); last; last = body.at(-1)) {
    if (last.code && !FORMAT_CODE_PATTERN.test(last.text)) break;
    const outside = last.code ? last.text : (TRAILING_SPACE.exec(last.text)?.[0] ?? "");
    trail = outside + trail;
    if (outside.length < last.text.length) {
      const text = last.text.slice(0, last.text.length - outside.length);
      body[body.length - 1] = { text, code: false };
      break;
    }
    body.pop();
  }

  const codes = body.filter((piece) => piece.code).map((piece) => codeHex(piece.text));
  // Hex sorts as the bytes do, which is how Go ranks them.
  const ranked = codes.toSorted();
  const used = new Map<string, number>();
  const tokens = codes.map((hex) => {
    const count = used.get(hex) ?? 0;
    used.set(hex, count + 1);
    return `${OOXML_TOKEN_MARKER}${hex}_${ranked.indexOf(hex) + count}\x1f`;
  });
  return { raw, marker, section, lead, trail, body, tokens };
}

function partText(part: Part): string {
  let token = 0;
  return part.body.map((piece) => (piece.code ? part.tokens[token++] : piece.text)).join("");
}

function visibleText(part: Part): string {
  return part.body
    .filter((piece) => !piece.code)
    .map((piece) => piece.text)
    .join("");
}

function codesByToken(part: Part): Map<string, string> {
  const codes = part.body.filter((piece) => piece.code);
  return new Map(part.tokens.map((token, index) => [token, codes[index]!.text]));
}

function inlineTags(part: Part): Record<string, string> | undefined {
  if (part.tokens.length === 0) {
    return undefined;
  }
  return Object.fromEntries(
    Array.from(codesByToken(part), ([token, code]) => [token.slice(1, -1), `<${tagName(code)}/>`]),
  );
}

/**
 * The part's body with `text` in place of its own. Placeholders the part does not have are
 * dropped, and missing ones are added at the end.
 */
function translatedBody(part: Part, text: string): Piece[] {
  const codes = codesByToken(part);
  const pieces: Piece[] = [];
  const addText = (raw: string) => {
    const clean = normalizeOoxmlText(stripLeakedOoxmlTokenNames(raw));
    if (clean) pieces.push({ text: clean, code: false });
  };
  let position = 0;
  for (const match of text.matchAll(TOKEN_PATTERN)) {
    addText(text.slice(position, match.index));
    position = match.index + match[0].length;
    const code = codes.get(match[0]);
    if (code !== undefined) {
      pieces.push({ text: code, code: true });
      codes.delete(match[0]);
    }
  }
  addText(text.slice(position));
  for (const code of codes.values()) {
    pieces.push({ text: code, code: true });
  }
  return pieces;
}

function translatedPart(part: Part, text: string): string {
  let out = part.marker + part.lead;
  let previous = part.lead;
  for (const piece of translatedBody(part, text)) {
    if (piece.code) {
      out += piece.text;
      previous = piece.text;
      continue;
    }
    if (runsOn(previous, piece.text)) out += " ";
    out += piece.text.replaceAll("&", "&&");
    previous = "";
  }
  return out + part.trail;
}

/**
 * Whether Excel would read the start of `text` as a part of the code before it: `&12` and
 * `2027` as size 122. Excel puts a space there as well.
 */
function runsOn(code: string, text: string): boolean {
  if (/&[0-9]{1,3}$/.test(code)) {
    return /^[0-9]/.test(text);
  }
  return /&[PpNn]$/.test(code) && /^[+-][0-9]/.test(text);
}

/** Each part's key: the section it prints in, numbered when a header names a section again. */
function partKeys(sheet: string, field: Field, parts: readonly Part[]): string[] {
  const seen = new Map<Section, number>();
  return parts.map(({ section }) => {
    const count = (seen.get(section) ?? 0) + 1;
    seen.set(section, count);
    return `${sheet}!${field.id}:${section}${count > 1 ? `#${count}` : ""}`;
  });
}

type HeaderFooterElement = { prefix: string; attributes: string; inner: string; start: number };

/** The sheet's own element. Saved custom views come before it and have theirs. */
function headerFooterElement(xml: string): HeaderFooterElement | null {
  const viewsEnd = /<\/(?:[\w.-]+:)?customSheetViews>/.exec(xml);
  const pattern = new RegExp(
    String.raw`(<((?:[\w.-]+:)?)headerFooter\b(${ATTRIBUTE_BODY})>)([\s\S]*?)<\/\2headerFooter>`,
    "g",
  );
  pattern.lastIndex = viewsEnd?.index ?? 0;
  const match = pattern.exec(xml);
  if (!match) {
    return null;
  }
  const [, open = "", prefix = "", attributes = "", inner = ""] = match;
  return { prefix, attributes, inner, start: match.index + open.length };
}

function fieldPattern(prefix: string, field: Field): RegExp {
  return new RegExp(
    String.raw`(<${prefix}${field.element}\b${ATTRIBUTE_BODY}>)([\s\S]*?)(<\/${prefix}${field.element}>)`,
  );
}

function decodeFieldText(raw: string): string {
  return decodeXmlEntities(raw.replace(/\r\n?/g, "\n"));
}

/**
 * The headers and footers a sheet prints. Even and first pages have their own only when the
 * sheet says so; Excel keeps the text of the others unused.
 */
function printedFields(attributes: string): Field[] {
  const isOn = (name: string) => ["1", "true"].includes(attributeValue(attributes, name) ?? "");
  const evenPages = isOn("differentOddEven");
  const firstPage = isOn("differentFirst");
  return FIELDS.filter(
    ({ id }) => (evenPages || !id.startsWith("even-")) && (firstPage || !id.startsWith("first-")),
  );
}

/** The page headers and footers of a worksheet part that have text to translate. */
export function readXlsxHeadersFooters(xml: string, sheet: string): XlsxHeaderFooterEntry[] {
  const element = headerFooterElement(xml);
  if (!element) {
    return [];
  }
  const { prefix, attributes, inner } = element;
  return printedFields(attributes).flatMap((field) => {
    const value = decodeFieldText(fieldPattern(prefix, field).exec(inner)?.[2] ?? "");
    const parts = parseHeaderFooter(value);
    const keys = partKeys(sheet, field, parts);
    return parts.flatMap((part, index) => {
      const visible = visibleText(part);
      if (!LETTER_PATTERN.test(visible)) {
        return [];
      }
      const place = `${field.name}, ${part.section} part, on sheet ${JSON.stringify(sheet)}.`;
      const tags = inlineTags(part);
      return [
        {
          key: keys[index]!,
          text: partText(part),
          sheet,
          comment: tags ? `${place}\n${PRESERVE_PLACEHOLDERS_LINE}` : place,
          maxLength: Math.max(visible.length + MAX_LENGTH - value.length, 0),
          ...(tags ? { inlineTags: tags } : {}),
        },
      ];
    });
  });
}

/**
 * The worksheet part with its translated headers and footers in place of the source text. One
 * that would be longer than Excel opens keeps its source text.
 */
export function translateXlsxHeadersFooters(
  xml: string,
  sheet: string,
  values: Readonly<Record<string, string>>,
): string {
  const element = headerFooterElement(xml);
  if (!element) {
    return xml;
  }
  const { prefix, attributes, inner, start } = element;
  let translatedInner = inner;
  for (const field of printedFields(attributes)) {
    translatedInner = translatedInner.replace(
      fieldPattern(prefix, field),
      (match, open: string, raw: string, close: string) => {
        const parts = parseHeaderFooter(decodeFieldText(raw));
        const keys = partKeys(sheet, field, parts);
        let changed = false;
        const text = parts
          .map((part, index) => {
            const value = values[keys[index]!];
            if (
              !value?.trim() ||
              value === partText(part) ||
              !LETTER_PATTERN.test(visibleText(part))
            ) {
              return part.raw;
            }
            changed = true;
            return translatedPart(part, value);
          })
          .join("");
        return changed && text.length <= MAX_LENGTH
          ? `${open}${escapeXmlCharacters(text)}${close}`
          : match;
      },
    );
  }
  if (translatedInner === inner) {
    return xml;
  }
  return xml.slice(0, start) + translatedInner + xml.slice(start + inner.length);
}
