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
import type { OtaReleaseContents } from "@/lib/database/schema/ota";
import type { OtaPublicFormat } from "@/lib/database/schema/ota";

import { loadOtaReviewBaseline, otaWireKey, parseOtaFileEntries } from "./release-review";

/** Differences a comparison carries; the counts always cover every string. */
export const OTA_COMPARISON_MAX_ROWS = 500;

export type OtaPackDifference = {
  locale: string;
  /** The file apps load the string from. Two files can have the same key. */
  file: string;
  key: string;
  /** Null when this pack does not have the string. */
  base: string | null;
  other: string | null;
};

export type OtaPackSide = {
  releaseId: string;
  sequence: number;
  format: OtaPublicFormat;
  locales: string[];
};

export type OtaPackComparison = {
  /** Null while that distribution has nothing published. */
  base: OtaPackSide | null;
  other: OtaPackSide | null;
  locales: { locale: string; inBase: boolean; inOther: boolean; differences: number }[];
  differences: OtaPackDifference[];
  truncated: boolean;
};

type PackEntry = { file: string; key: string; text: string };

/** Every string a locale ships, by its file and the key both formats can write. */
function localeEntries(
  format: OtaPublicFormat,
  contents: OtaReleaseContents,
  locale: string,
  keyFormat: OtaPublicFormat,
): Map<string, PackEntry> {
  const entries = new Map<string, PackEntry>();
  for (const [file, body] of Object.entries(contents[locale] ?? {})) {
    for (const [savedKey, text] of parseOtaFileEntries(format, body)) {
      const key = otaWireKey(keyFormat, savedKey);
      entries.set(`${file}\0${key}`, { file, key, text });
    }
  }
  return entries;
}

/** Compares what two distributions have live, as the visitors of two variants would see it. */
export async function compareOtaPacks(
  baseDistributionId: string,
  otherDistributionId: string,
): Promise<OtaPackComparison> {
  const [base, other] = await Promise.all([
    loadOtaReviewBaseline(baseDistributionId),
    loadOtaReviewBaseline(otherDistributionId),
  ]);
  const baseLocales = new Set(base?.manifest.languages ?? []);
  const otherLocales = new Set(other?.manifest.languages ?? []);
  // Android renames keys, so a comparison with an Android pack uses its names on both sides.
  const keyFormat =
    base?.manifest.format === "android-xml" || other?.manifest.format === "android-xml"
      ? "android-xml"
      : "json";

  const differences: OtaPackDifference[] = [];
  let total = 0;
  const locales = [...new Set([...baseLocales, ...otherLocales])].sort().map((locale) => {
    const inBase = baseLocales.has(locale);
    const inOther = otherLocales.has(locale);
    let count = 0;
    if (base && other && inBase && inOther) {
      const left = localeEntries(base.manifest.format, base.contents, locale, keyFormat);
      const right = localeEntries(other.manifest.format, other.contents, locale, keyFormat);
      for (const id of [...new Set([...left.keys(), ...right.keys()])].sort()) {
        const before = left.get(id);
        const after = right.get(id);
        const entry = before ?? after;
        if (!entry || before?.text === after?.text) {
          continue;
        }
        count += 1;
        if (differences.length < OTA_COMPARISON_MAX_ROWS) {
          differences.push({
            locale,
            file: entry.file,
            key: entry.key,
            base: before?.text ?? null,
            other: after?.text ?? null,
          });
        }
      }
    }
    total += count;
    return { locale, inBase, inOther, differences: count };
  });

  const side = (pack: typeof base): OtaPackSide | null =>
    pack
      ? {
          releaseId: pack.releaseId,
          sequence: pack.sequence,
          format: pack.manifest.format,
          locales: [...pack.manifest.languages],
        }
      : null;
  return {
    base: side(base),
    other: side(other),
    locales,
    differences,
    truncated: total > differences.length,
  };
}
