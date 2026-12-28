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
import type { ImageTextRegion } from "@/lib/projects/files/image-text-layers";

/** Where the wording of one text stands against the localised image. */
export type ImageTextState =
  /** The wording changed after the image was made. */
  | "outdated"
  /** The image was read again, and shows other words. */
  | "mismatch"
  /** The image was read again, and shows this wording. */
  | "matches"
  /** Somebody chose the wording, and nobody has read the image to see whether it is there. */
  | "unchecked"
  /** No wording was chosen, so the AI adapts the original. */
  | "adapted";

export function imageTextState(
  region: ImageTextRegion,
  locale: string,
  changed: boolean,
): ImageTextState {
  if (changed) return "outdated";
  const translation = region.translations[locale];
  if (translation?.status === "mismatch") return "mismatch";
  if (translation?.status === "verified") return "matches";
  return translation?.text.trim() ? "unchecked" : "adapted";
}

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/;
const NO_WIDTH = /[\p{Mark}\p{Cf}]/u;

/** About how much room a text needs, in letters. Characters such as 漢 take the room of two. */
function textWidth(text: string) {
  let width = 0;
  for (const character of text.trim()) {
    if (!NO_WIDTH.test(character)) width += WIDE.test(character) ? 2 : 1;
  }
  return width;
}

/**
 * How much longer the translation is than the original, such as 0.45, or null when it should fit.
 * The font in the image isn't known, so this only says where to look.
 */
export function longerThanOriginal(original: string, translation: string): number | null {
  const before = textWidth(original);
  const extra = textWidth(translation) - before;
  return before > 0 && extra >= 4 && extra / before >= 0.35 ? extra / before : null;
}
