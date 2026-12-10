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

function formatAttrs(node: OoxmlNode): string[] {
  return node.attrs
    .filter(
      (attr) =>
        attr.prefix !== "xmlns" &&
        !(attr.prefix === "" && attr.local === "xmlns") &&
        !INVISIBLE_FORMAT_ATTRS.has(attr.local),
    )
    .map((attr) => `${attr.local}=${attr.value}`)
    .sort(compareCodePoints);
}

function formatChildren(node: OoxmlNode): string[] {
  const children: string[] = [];
  for (const child of node.children) {
    if (INVISIBLE_FORMAT_ELEMENTS.has(child.local)) continue;
    const attrs = formatAttrs(child);
    const grandchildren = formatChildren(child);
    // rFonts with only a hint left names no font.
    if (attrs.length === 0 && grandchildren.length === 0 && child.attrs.length > 0) continue;
    children.push(formatNodeKey(child.local, attrs, grandchildren));
  }
  return children.sort(compareCodePoints);
}

function formatNodeKey(local: string, attrs: string[], children: string[]): string {
  return `${local}[${attrs.join(",")}]{${children.join("")}}`;
}

/**
 * The visible formatting of a run's properties element: equal keys look the same on the page.
 * Spans compare keys, and each span still writes its first run's markup.
 */
export function ooxmlFormatKey(props: string): string {
  if (props === "") return "";
  const root = parseOoxmlTree(props);
  if (isErr(root) || root.value.children.length !== 1) return props;
  const element = root.value.children[0]!;
  const attrs = formatAttrs(element);
  const children = formatChildren(element);
  if (attrs.length === 0 && children.length === 0) return "";
  return formatNodeKey(element.local, attrs, children);
}
