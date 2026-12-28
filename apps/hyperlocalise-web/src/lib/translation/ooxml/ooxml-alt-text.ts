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
  OOXML_NAMESPACE_MARKUP,
  OOXML_NAMESPACE_WORD,
  decodeOoxmlText,
  escapeOoxmlText,
  nodeAttr,
  nodeIs,
  nodeQualified,
  type OoxmlNode,
  type OoxmlPart,
  type OoxmlRenderer,
} from "./ooxml-tree";
import {
  normalizeOoxmlText,
  ooxmlEntryKey,
  ooxmlHasLetter,
  ooxmlPartEntries,
  type OoxmlEntry,
  type OoxmlEntryFilter,
  type OoxmlParagraph,
} from "./ooxml-paragraph";

// Mirrors internal/i18n/translationfileparser/ooxml-alt-text.go; keep both in sync. Pictures,
// shapes, charts, and tables can carry alternative text, which screen readers read aloud. It is
// an attribute, so it is read apart from the paragraphs:
//
//   <p:cNvPr id="4" name="Picture 3" descr="A map of the office"/>
//
// Each text is one entry, keyed by its part and the position of its element among all elements
// of the part that can have one, for example "ppt/slides/slide3.xml#alt:5". The title that older
// Office versions ask for is "ppt/slides/slide3.xml#alt:5:title".
//
// Word repeats a picture's text on its inner elements and on the copy for old versions. Texts
// that are the same within one drawing share the first one's entry.
//
// Alternative text is read only when the import settings ask for it, and written whenever a
// translation names it.

const NAMESPACE_VML = "urn:schemas-microsoft-com:vml";
const KEY_INFIX = "#alt:";
const TITLE_SUFFIX = ":title";
const HINT_LINE = "Read aloud to people who cannot see it.";
const ATTRIBUTE_PATTERN = /\s([^\s=/>]+)\s*=\s*("[^"]*"|'[^']*')/g;
/** Old Office versions fill in the name of the inserted file, which is not a description. */
const IMAGE_FILENAME_PATTERN = /^[^\n]*\.(?:png|jpe?g|gif|bmp|tiff?|emf|wmf|svg|webp)$/i;
const VML_SHAPES = new Set([
  "shape",
  "group",
  "rect",
  "roundrect",
  "oval",
  "line",
  "polyline",
  "arc",
  "curve",
  "image",
]);
const WORD_DRAWINGS = new Set(["drawing", "pict", "object"]);

type AltText = {
  node: OoxmlNode;
  /** Where the attribute's value is, with its quotes. */
  valueStart: number;
  valueEnd: number;
  key: string;
  text: string;
  object: string;
  /** Set when an earlier text of the same drawing has this entry. */
  isCopy: boolean;
};

type AltAttribute = { name: string; isTitle: boolean };

/** Where an element keeps its alternative text; null when it has none. */
function altAttributes(node: OoxmlNode): AltAttribute[] | null {
  if (node.local === "docPr" || node.local === "cNvPr") {
    return [
      { name: "descr", isTitle: false },
      { name: "title", isTitle: true },
    ];
  }
  if (node.space === NAMESPACE_VML && VML_SHAPES.has(node.local)) {
    return [
      { name: "alt", isTitle: false },
      { name: "title", isTitle: true },
    ];
  }
  if (nodeIs(node, OOXML_NAMESPACE_WORD, "tblDescription")) {
    return [{ name: nodeQualified(node, "val"), isTitle: false }];
  }
  if (nodeIs(node, OOXML_NAMESPACE_WORD, "tblCaption")) {
    return [{ name: nodeQualified(node, "val"), isTitle: true }];
  }
  return null;
}

function isDrawing(node: OoxmlNode): boolean {
  return (
    nodeIs(node, OOXML_NAMESPACE_MARKUP, "AlternateContent") ||
    (node.space === OOXML_NAMESPACE_WORD && WORD_DRAWINGS.has(node.local))
  );
}

function findAttribute(content: string, node: OoxmlNode, name: string) {
  const tag = content.slice(node.start, node.startTagEnd);
  for (const match of tag.matchAll(ATTRIBUTE_PATTERN)) {
    if (match[1] === name) {
      const end = node.start + match.index + match[0].length;
      return { start: end - match[2]!.length, end };
    }
  }
  return null;
}

/**
 * XML turns line breaks written as they are into spaces; the ones Office keeps are written as
 * character references.
 */
function decodeAltText(raw: string): string {
  return normalizeOoxmlText(decodeOoxmlText(raw.replace(/\r\n|[\r\n\t]/g, " "))).trim();
}

function isTranslatable(text: string): boolean {
  return ooxmlHasLetter(text) && !IMAGE_FILENAME_PATTERN.test(text);
}

function scanAltTexts(content: string, root: OoxmlNode, partName: string): AltText[] {
  const found: AltText[] = [];
  let count = 0;
  const walk = (node: OoxmlNode, drawing: Map<string, string> | null) => {
    for (const child of node.children) {
      const inner = drawing ?? (isDrawing(child) ? new Map<string, string>() : null);
      const attributes = altAttributes(child);
      if (attributes) {
        const index = count++;
        for (const attribute of attributes) {
          const value = findAttribute(content, child, attribute.name);
          if (!value) continue;
          const text = decodeAltText(content.slice(value.start + 1, value.end - 1));
          if (text === "") continue;
          const shared = inner?.get(text);
          const key =
            shared ?? `${partName}${KEY_INFIX}${index}${attribute.isTitle ? TITLE_SUFFIX : ""}`;
          if (shared === undefined) inner?.set(text, key);
          found.push({
            node: child,
            valueStart: value.start,
            valueEnd: value.end,
            key,
            text,
            object:
              child.space === OOXML_NAMESPACE_WORD ? "table" : (nodeAttr(child, "name") ?? ""),
            isCopy: shared !== undefined,
          });
        }
      }
      walk(child, inner);
    }
  };
  walk(root, null);
  return found;
}

/** A part's paragraphs and alternative texts, in file order. */
export function ooxmlPartEntriesWithAltText(input: {
  part: OoxmlPart;
  root: OoxmlNode;
  paragraphs: OoxmlParagraph[];
  /** The part in words, for the texts' context. */
  location: string;
  include?: OoxmlEntryFilter;
}): OoxmlEntry[] {
  const { part, root, paragraphs, location, include } = input;
  const paragraphStarts = new Map(
    paragraphs
      .filter((paragraph) => !paragraph.isFallback)
      .map((paragraph) => [ooxmlEntryKey(part.name, paragraph.index), paragraph.node.start]),
  );
  const positioned: { start: number; entry: OoxmlEntry }[] = ooxmlPartEntries(
    part.name,
    paragraphs,
    include,
  ).map((entry) => ({ start: paragraphStarts.get(entry.key) ?? 0, entry }));
  for (const alt of scanAltTexts(part.content, root, part.name)) {
    if (alt.isCopy || !(include ?? isTranslatable)(alt.text)) continue;
    const place = [location, alt.object, "alternative text"].filter(Boolean).join(", ");
    positioned.push({
      start: alt.node.start,
      entry: { key: alt.key, text: alt.text, context: `${place}\n${HINT_LINE}` },
    });
  }
  return positioned.toSorted((a, b) => a.start - b.start).map(({ entry }) => entry);
}

function quoteAttribute(value: string): string {
  const escaped = escapeOoxmlText(value)
    .replaceAll('"', "&quot;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\t", "&#9;");
  return `"${escaped}"`;
}

/**
 * Puts translated alternative texts into the renderer. Returns whether any differs from its
 * source text.
 */
export function applyOoxmlAltTexts(input: {
  renderer: OoxmlRenderer;
  root: OoxmlNode;
  partName: string;
  values: Readonly<Record<string, string>>;
}): boolean {
  const prefix = `${input.partName}${KEY_INFIX}`;
  if (!Object.keys(input.values).some((key) => key.startsWith(prefix))) {
    return false;
  }
  let changed = false;
  for (const alt of scanAltTexts(input.renderer.content, input.root, input.partName)) {
    const value = normalizeOoxmlText(input.values[alt.key] ?? "").trim();
    if (value === "" || value === alt.text || !isTranslatable(alt.text)) continue;
    input.renderer.replaceAttribute(alt.node, {
      start: alt.valueStart,
      end: alt.valueEnd,
      text: quoteAttribute(value),
    });
    changed = true;
  }
  return changed;
}
