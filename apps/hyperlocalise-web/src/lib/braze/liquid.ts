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
  HTML_BLOCK_ELEMENTS,
  HTML_STRUCTURAL_ELEMENTS,
} from "@/lib/projects/files/html-ingest-entries";

/** One Liquid tag. Braze's own attributes end in three braces: `{{${first_name}}}`. */
const LIQUID = /\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}+/g;
const LIQUID_HERE = new RegExp(LIQUID.source, "y");
const TAG_START = /<(?:!--|\/?([a-z][^\s/>]*)|[!?])/iy;
/** Liquid as a word that no HTML parser stumbles over, with its text in hex. */
const PROTECTED = /<!--hlbrazeliquid_([0-9a-f]+)_-->|hlbrazeliquid_([0-9a-f]+)_/g;
/** What files hold that were imported before the Liquid itself was kept in them. */
const NUMBERED_PLACEHOLDER = /(?:<|&lt;)!--HL_BRAZE_LIQUID_\d+--(?:>|&gt;)/;

type Piece = { kind: "liquid" | "text" | "inline" | "block"; raw: string };

function protectedWord(liquid: string): string {
  return `hlbrazeliquid_${Buffer.from(liquid, "utf8").toString("hex")}_`;
}

function hiddenLiquid(liquid: string): string {
  return `<!--${protectedWord(liquid)}-->`;
}

function readAt(pattern: RegExp, value: string, index: number): RegExpExecArray | null {
  pattern.lastIndex = index;
  return pattern.exec(value);
}

/** Liquid inside a tag that would end the tag, or its attribute, too early. */
function protectInTag(liquid: string): string {
  return liquid.startsWith("{%") || /["<>]/.test(liquid) ? protectedWord(liquid) : liquid;
}

/** Reads one tag from its `<`. A `>` in a quoted attribute or in Liquid does not end it. */
function readTag(html: string, start: number): { raw: string; end: number } {
  let raw = "<";
  let quote = "";
  let index = start + 1;
  while (index < html.length) {
    const liquid = readAt(LIQUID_HERE, html, index);
    if (liquid) {
      raw += protectInTag(liquid[0]);
      index += liquid[0].length;
      continue;
    }
    const char = html[index]!;
    raw += char;
    index += 1;
    if (quote) {
      quote = char === quote ? "" : quote;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      break;
    }
  }
  return { raw, end: index };
}

function readPieces(html: string): Piece[] {
  const pieces: Piece[] = [];
  let index = 0;
  while (index < html.length) {
    const liquid = readAt(LIQUID_HERE, html, index);
    if (liquid) {
      pieces.push({ kind: "liquid", raw: liquid[0] });
      index += liquid[0].length;
      continue;
    }
    const tag = readAt(TAG_START, html, index);
    if (tag?.[0] === "<!--") {
      const close = html.indexOf("-->", index);
      const end = close < 0 ? html.length : close + 3;
      pieces.push({ kind: "inline", raw: html.slice(index, end) });
      index = end;
      continue;
    }
    if (tag) {
      const name = tag[1]?.toLowerCase() ?? "";
      const { raw, end } = readTag(html, index);
      const isBlock = !name || HTML_BLOCK_ELEMENTS.has(name) || HTML_STRUCTURAL_ELEMENTS.has(name);
      pieces.push({ kind: isBlock ? "block" : "inline", raw });
      index = end;
      continue;
    }
    const start = index;
    do {
      index += 1;
    } while (index < html.length && !"<{".includes(html[index]!));
    pieces.push({ kind: "text", raw: html.slice(start, index) });
  }
  return pieces;
}

function hasWords(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text.replace(/&[a-z0-9#]+;/gi, ""));
}

/**
 * Liquid in a sentence stays in it, so that translators can move it, and a translation that lost it
 * is flagged. Liquid with no words around it, such as `{% if vip %}` between two paragraphs, is
 * hidden from them.
 */
export function protectBrazeLiquid(html: string): string {
  const out: string[] = [];
  let sentence: Piece[] = [];
  const flush = () => {
    const isLayout = !sentence.some(({ kind, raw }) => kind === "text" && hasWords(raw));
    for (const { kind, raw } of sentence) {
      if (kind !== "liquid") {
        out.push(raw);
      } else if (isLayout) {
        out.push(hiddenLiquid(raw));
      } else {
        out.push(/<[a-z/!?]/i.test(raw) ? protectedWord(raw) : raw);
      }
    }
    sentence = [];
  };
  for (const piece of readPieces(html)) {
    if (piece.kind === "block") {
      flush();
      out.push(piece.raw);
    } else {
      sentence.push(piece);
    }
  }
  flush();
  return out.join("");
}

/** The same for one line of plain text, which `escape` turns into HTML. */
export function protectBrazeLiquidLine(line: string, escape: (text: string) => string): string {
  return hasWords(line.replace(LIQUID, ""))
    ? escape(line)
    : line
        .split(new RegExp(`(${LIQUID.source})`))
        .map((part, index) => (index % 2 === 1 ? hiddenLiquid(part) : escape(part)))
        .join("");
}

export function restoreBrazeLiquid(html: string): string {
  return html.replace(PROTECTED, (_match, hidden?: string, inTag?: string) =>
    Buffer.from(hidden ?? inTag ?? "", "hex").toString("utf8"),
  );
}

export function hasNumberedBrazeLiquid(html: string): boolean {
  return NUMBERED_PLACEHOLDER.test(html);
}
