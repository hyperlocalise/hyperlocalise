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

/** What a hidden character is. `globals.css` draws a mark for each (`data-hidden-character`). */
export type HiddenCharacterKind =
  | "noBreakSpace"
  | "narrowNoBreakSpace"
  | "otherSpace"
  | "tab"
  | "softHyphen"
  | "zeroWidthSpace"
  | "zeroWidthNoBreak"
  | "directionMark"
  | "space"
  | "fullWidthSpace"
  | "joiner"
  | "lineBreak";

export type HiddenCharacterRange = { start: number; end: number; kind: HiddenCharacterKind };

export type HiddenCharacterOptions = {
  /** Also marks what is in nearly every text: ordinary spaces and line breaks. */
  showSpaces: boolean;
  /** The language of the text. Some languages use zero-width spaces all the time. */
  locale?: string;
};

/** These look like an ordinary space, or like nothing, so they are always marked. */
const ALWAYS_MARKED =
  /[\t\u00a0\u00ad\u061c\u1680\u2000-\u200b\u200e\u200f\u202a-\u202f\u205f\u2060\u2066-\u2069\ufeff]/g;
const ALL = new RegExp(`[ \\n\\u200c\\u200d\\u3000]|${ALWAYS_MARKED.source}`, "g");

/** Written without spaces between words, so a zero-width space says where a line may break. */
const ZERO_WIDTH_SPACE_LANGUAGES = new Set(["bo", "dz", "km", "lo", "my", "th"]);

/** An emoji of several parts, such as a family, is held together by joiners: a mark breaks it. */
const EMOJI_PART = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f]/u;

/** Not with `$` at the end of the expression: V8 of Node 26 then misses a lone emoji. */
function followsEmoji(text: string, index: number) {
  const before = Array.from(text.slice(Math.max(0, index - 2), index)).at(-1);
  return before !== undefined && EMOJI_PART.test(before);
}

const KINDS: Record<string, HiddenCharacterKind> = {
  " ": "space",
  "\n": "lineBreak",
  "\t": "tab",
  "\u00a0": "noBreakSpace",
  "\u00ad": "softHyphen",
  "\u200b": "zeroWidthSpace",
  "\u200c": "joiner",
  "\u200d": "joiner",
  "\u202f": "narrowNoBreakSpace",
  "\u2060": "zeroWidthNoBreak",
  "\u3000": "fullWidthSpace",
  "\ufeff": "zeroWidthNoBreak",
};

function kindOf(char: string): HiddenCharacterKind {
  return KINDS[char] ?? (/\s/.test(char) ? "otherSpace" : "directionMark");
}

/** The characters of a text that people can't see, one range each, in the order of the text. */
export function hiddenCharacterRanges(
  text: string,
  { showSpaces, locale }: HiddenCharacterOptions,
): HiddenCharacterRange[] {
  const skipZeroWidthSpaces =
    !showSpaces && ZERO_WIDTH_SPACE_LANGUAGES.has(locale?.split(/[-_]/)[0]?.toLowerCase() ?? "");
  const ranges: HiddenCharacterRange[] = [];
  for (const { 0: char, index } of text.matchAll(showSpaces ? ALL : ALWAYS_MARKED)) {
    const kind = kindOf(char);
    if (kind === "zeroWidthSpace" && skipZeroWidthSpaces) continue;
    if (kind === "joiner" && followsEmoji(text, index)) continue;
    ranges.push({ start: index, end: index + 1, kind });
  }
  return ranges;
}
