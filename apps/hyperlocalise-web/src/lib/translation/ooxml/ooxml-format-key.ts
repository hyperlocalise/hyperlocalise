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
import { isErr } from "@/lib/primitives/result/results";

import { parseOoxmlTree, type OoxmlNode } from "./ooxml-tree";

// Mirrors internal/i18n/translationfileparser/ooxml_format_key.go. Run properties that change
// nothing a reader sees. Word and PowerPoint write them unevenly across runs (proofing
// language, spell-check state, kerning, font hints), so two copies of a paragraph that look
// identical can carry different bytes.
const INVISIBLE_FORMAT_ELEMENTS = new Set([
  "lang",
  "noProof",
  "kern",
  "webHidden",
  "specVanish",
  "rPrChange",
]);
const INVISIBLE_FORMAT_ATTRS = new Set([
  "hint",
  "lang",
  "altLang",
  "dirty",
  "err",
  "noProof",
  "smtClean",
  "smtId",
  "bmk",
  "kern",
]);

/** Orders strings by code point, as Go orders UTF-8 bytes. */
function compareCodePoints(a: string, b: string): number {
  const left = Array.from(a);
  const right = Array.from(b);
  const length = Math.min(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const diff = left[i]!.codePointAt(0)! - right[i]!.codePointAt(0)!;
    if (diff !== 0) return diff;
  }
  return left.length - right.length;
}

/** Quotes a value that would otherwise blur the word it sits in. */
function formatValue(value: string): string {
  if (value !== "" && !/[ ,()=<>"\t\n]/.test(value)) return value;
  return `"${value.replaceAll('"', "'")}"`;
}

function formatAttrs(node: OoxmlNode): string[] {
  return node.attrs
    .filter(
      (attr) =>
        attr.prefix !== "xmlns" &&
        !(attr.prefix === "" && attr.local === "xmlns") &&
        !INVISIBLE_FORMAT_ATTRS.has(attr.local),
    )
    .map((attr) => `${attr.local}=${formatValue(attr.value)}`)
    .sort(compareCodePoints);
}

function formatChildren(node: OoxmlNode): string[] {
  const children: string[] = [];
  for (const child of node.children) {
    if (INVISIBLE_FORMAT_ELEMENTS.has(child.local)) continue;
    const attrs = formatAttrs(child);
    const grandchildren = formatChildren(child);
    if (attrs.length === 0 && grandchildren.length === 0) {
      // rFonts with only a hint left names no font.
      if (child.attrs.length === 0) children.push(child.local);
    } else if (grandchildren.length === 0 && attrs.length === 1 && attrs[0]!.startsWith("val=")) {
      children.push(child.local + attrs[0]!.slice("val".length));
    } else {
      children.push(`${child.local}(${[...attrs, ...grandchildren].join(",")})`);
    }
  }
  return children.sort(compareCodePoints);
}

/**
 * A run's visible formatting as sorted words such as "b", "i=0", "color=C00000" or
 * "solidFill(srgbClr=FF0000)". Null when props cannot be read.
 */
export function ooxmlFormatWords(props: string): string[] | null {
  if (props === "") return [];
  const root = parseOoxmlTree(props);
  if (isErr(root) || root.value.children.length !== 1) return null;
  const element = root.value.children[0]!;
  return [...formatAttrs(element), ...formatChildren(element)].sort(compareCodePoints);
}

/**
 * The visible formatting of a run's properties element: equal keys look the same on the page.
 * Spans compare keys, and each span still writes its first run's markup.
 */
export function ooxmlFormatKey(props: string): string {
  const words = ooxmlFormatWords(props);
  return words === null ? props : words.join(" ");
}
