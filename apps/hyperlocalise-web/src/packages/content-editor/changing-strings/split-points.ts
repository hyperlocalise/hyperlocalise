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
const RS = String.fromCharCode(0x1e);
const US = String.fromCharCode(0x1f);
// A join point: where one paragraph of a joined segment ends (go `segmentedit.JoinMarker`).
const JOIN_MARKER_PATTERN = new RegExp(`${RS}HLJNPH_0_\\d+${US}`, "gu");
const PLACEHOLDER_PATTERN = new RegExp(`${RS}[^${RS}${US}]*${US}`, "gu");
// Scripts written without spaces end a sentence with these, so a split may follow one.
const SPACELESS_SENTENCE_END = /[。！？]/u;

/** Source files whose segments can be split and joined (go `segmentEditSupportedPath`). */
const SEGMENT_EDIT_EXTENSIONS = [".docx", ".pptx", ".html", ".htm", ".md", ".mdx"];

export function segmentEditSupportedPath(sourcePath: string | null | undefined): boolean {
  const path = sourcePath?.trim().toLowerCase() ?? "";
  return SEGMENT_EDIT_EXTENSIONS.some((extension) => path.endsWith(extension));
}

/** A segment made by joining paragraphs: it holds a join point between each two. */
export function isJoinedSegmentSource(sourceText: string): boolean {
  JOIN_MARKER_PATTERN.lastIndex = 0;
  const joined = JOIN_MARKER_PATTERN.test(sourceText);
  JOIN_MARKER_PATTERN.lastIndex = 0;
  return joined;
}

/** True when text has nothing but space and placeholders, so it cannot stand as a segment. */
function isBlank(text: string): boolean {
  return text.replace(PLACEHOLDER_PATTERN, "").trim() === "";
}

/**
 * Where the segment can be split, as UTF-16 offsets of its source, in order. A joined segment
 * splits only at its join points, back into the paragraphs it joins. Any other splits before a
 * word, outside a placeholder, leaving text on both sides, as go-svc allows.
 */
export function segmentSplitPoints(sourceText: string): number[] {
  const markers = [...sourceText.matchAll(JOIN_MARKER_PATTERN)];
  if (markers.length > 0) {
    return markers.map((match) => match.index);
  }
  const points: number[] = [];
  let insidePlaceholder = false;
  for (let index = 0; index < sourceText.length; index += 1) {
    const char = sourceText[index]!;
    const previous = sourceText[index - 1];
    const startsWord =
      index > 0 &&
      !insidePlaceholder &&
      !/\s/u.test(char) &&
      previous !== undefined &&
      (/\s/u.test(previous) || SPACELESS_SENTENCE_END.test(previous));
    if (startsWord && !isBlank(sourceText.slice(0, index)) && !isBlank(sourceText.slice(index))) {
      points.push(index);
    }
    if (char === RS) {
      insidePlaceholder = true;
    } else if (char === US) {
      insidePlaceholder = false;
    }
  }
  return points;
}

/** The source cut at the given points: one more piece than points. */
export function segmentSourcePieces(sourceText: string, points: readonly number[]): string[] {
  const pieces: string[] = [];
  let start = 0;
  for (const point of points) {
    pieces.push(sourceText.slice(start, point));
    start = point;
  }
  pieces.push(sourceText.slice(start));
  return pieces;
}
