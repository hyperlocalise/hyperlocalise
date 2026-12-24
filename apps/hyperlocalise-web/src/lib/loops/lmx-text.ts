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
import { unescapeHtml } from "@/lib/projects/files/html-copy-source";

/** A comment, a tag with its attributes, or a run of text. LMX is XML. */
const LMX_TOKEN =
  /<!--[\s\S]*?-->|<\/?([A-Za-z][A-Za-z0-9]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)>|[^<>]+/g;
const ALT_ATTRIBUTE = /(\salt\s*=\s*)("[^"]*"|'[^']*')/i;
/** A value that Loops fills in, such as `{contact.firstName}`. */
const LOOPS_VARIABLE = /\{[a-z]+\.[^{}]*\}/gi;

export type LmxToken =
  | { kind: "text"; raw: string }
  | { kind: "comment"; raw: string }
  | { kind: "tag"; raw: string; tag: string; attributes: string; closes: boolean; empty: boolean };

export function readLmxTokens(lmx: string): LmxToken[] {
  return Array.from(lmx.matchAll(LMX_TOKEN), ([raw, tag, attributes = ""]): LmxToken => {
    if (raw.startsWith("<!--")) {
      return { kind: "comment", raw };
    }
    if (!tag) {
      return { kind: "text", raw };
    }
    const name = tag.toUpperCase();
    const closes = raw.startsWith("</");
    const empty = !closes && (raw.endsWith("/>") || name === "BR");
    return { kind: "tag", raw, tag: name, attributes, closes, empty };
  });
}

/** Whether a run has words of any script to translate, next to the values that Loops fills in. */
export function hasTranslatableText(raw: string): boolean {
  return /[\p{L}\p{N}]/u.test(unescapeHtml(raw).replace(LOOPS_VARIABLE, ""));
}

/** Text as LMX holds it. */
export function escapeLmxText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** The image's alternative text as LMX holds it, if it has words. */
export function lmxImageAlt({ attributes }: { attributes: string }): string | undefined {
  const alt = ALT_ATTRIBUTE.exec(attributes)?.[2]?.slice(1, -1);
  return alt && hasTranslatableText(alt) ? alt : undefined;
}

/**
 * Writes new texts into LMX. `translate` gets each run of text and each image's alternative text, in
 * order, and answers with plain text, or undefined to keep what is there.
 */
export function mapLmxTexts(
  lmx: string,
  translate: (kind: "segment" | "alt", index: number, text: string) => string | undefined,
): string {
  let segments = 0;
  let alts = 0;
  return readLmxTokens(lmx)
    .map((token) => {
      if (token.kind === "text" && hasTranslatableText(token.raw)) {
        const [, lead = "", text = "", trail = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(token.raw) ?? [];
        const next = translate("segment", segments, unescapeHtml(text));
        segments += 1;
        return next === undefined ? token.raw : `${lead}${escapeLmxText(next)}${trail}`;
      }
      const alt = token.kind === "tag" && token.tag === "IMAGE" ? lmxImageAlt(token) : undefined;
      if (alt === undefined) {
        return token.raw;
      }
      const next = translate("alt", alts, unescapeHtml(alt));
      alts += 1;
      return next === undefined
        ? token.raw
        : token.raw.replace(
            ALT_ATTRIBUTE,
            (_match, name: string) => `${name}"${escapeLmxText(next).replaceAll('"', "&quot;")}"`,
          );
    })
    .join("");
}

/** The texts of LMX as people read them: its runs of text, and its images' alternative texts. */
export function readLmxTexts(lmx: string): { segments: string[]; alts: string[] } {
  const texts = { segments: [] as string[], alts: [] as string[] };
  mapLmxTexts(lmx, (kind, _index, text) => {
    texts[kind === "alt" ? "alts" : "segments"].push(text);
    return undefined;
  });
  return texts;
}

/** The order of LMX's tags and texts, without what they say. Two copies of an email share it. */
export function lmxShape(lmx: string): string {
  return readLmxTokens(lmx)
    .flatMap((token) => {
      if (token.kind === "comment") return [];
      if (token.kind === "text") return hasTranslatableText(token.raw) ? ["text"] : [];
      if (token.tag === "STYLE") return [];
      const alt = token.tag === "IMAGE" && lmxImageAlt(token) !== undefined;
      return [`${token.closes ? "/" : ""}${token.tag}${alt ? " alt" : ""}`];
    })
    .join(" ");
}
