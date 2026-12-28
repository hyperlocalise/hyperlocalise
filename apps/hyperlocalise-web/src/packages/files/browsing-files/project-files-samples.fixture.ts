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
import type { BrowsedFile } from "./browsed-file";
import { createBrowsedFile } from "./browsed-file.fixture";

type SampleFile = readonly [path: string, total: number, translated: number, approved: number];

export const TYPICAL_FILES: readonly SampleFile[] = [
  ["marketing/home.json", 48, 48, 48],
  ["marketing/pricing.json", 36, 26, 14],
  ["marketing/partners.docx", 60, 60, 41],
  ["app/mobile/en.xcstrings", 120, 0, 0],
];

/** Long and look-alike names, every kind of file, other scripts, deep folders, tiny and huge files. */
export const HIDDEN_SAMPLE_PATH = "apps/storefront/src/modules/account/locales/en/account.json";
export const UNREADABLE_SAMPLE_PATH = "Kampagnen 2026/Q3/Pr\u00e9isentatioun.pptx";
export const WORST_FILES: readonly SampleFile[] = [
  [
    "apps/storefront/src/modules/checkout/locales/en/checkout-payment-confirmation-errors.json",
    1284,
    1271,
    0,
  ],
  [
    "apps/storefront/src/modules/checkout/locales/en/checkout-payment-confirmation-emails.json",
    3,
    3,
    2,
  ],
  [HIDDEN_SAMPLE_PATH, 1, 0, 0],
  [
    "Kampagnen 2026/Q3/Benachrichtigungseinstellungen und Datenschutzerkl\u00e4rung (\u00fcberarbeitet) v12-final.docx",
    312,
    140,
    31,
  ],
  [
    "Kampagnen 2026/Q3/Benachrichtigungseinstellungen und Datenschutzerkl\u00e4rung (\u00fcberarbeitet) v13-final.docx",
    312,
    312,
    312,
  ],
  [UNREADABLE_SAMPLE_PATH, 60, 7, 0],
  ["mobile/ios/en.lproj/Localizable.strings", 940, 752, 188],
  ["mobile/ios/en.lproj/Localizable.stringsdict", 22, 22, 18],
  ["mobile/android/app/src/main/res/values/strings.xml", 880, 528, 528],
  ["web/messages/en.po", 73, 73, 29],
  ["web/messages/messages.en.xliff", 73, 36, 0],
  ["java/messages_en.properties", 9000, 0, 0],
  ["legal/\u738b\u79c0\u82f1 \u5951\u7d04\u66f8.pdf", 40, 0, 0],
  [
    "legal/\u0633\u064a\u0627\u0633\u0629 \u0627\u0644\u062e\u0635\u0648\u0635\u064a\u0629.md",
    12,
    12,
    12,
  ],
  ["video/onboarding-walkthrough-2026-08-14.srt", 140, 126, 126],
  ["images/hero-banner@2x.png", 1, 0, 0],
  ["prices.xlsx", 210, 210, 0],
  ["newsletter.html", 18, 18, 18],
  ["a.md", 1, 0, 0],
];

/** The files and how much of each is translated, for a story. */
const WORDS_IN_STRING = 7;

const countIn = (times: number, total: number, translated: number, approved: number) => ({
  total: total * times,
  translated: translated * times,
  approved: approved * times,
});

export function projectFilesSample(
  samples: readonly SampleFile[],
  overrides: Readonly<Record<string, Partial<BrowsedFile>>> = {},
  /** More than one adds the work of that many languages up. */
  languages = 1,
) {
  return {
    files: samples.map(([sourcePath]) =>
      createBrowsedFile({
        sourcePath,
        isHidden: sourcePath === HIDDEN_SAMPLE_PATH,
        ...(sourcePath === UNREADABLE_SAMPLE_PATH
          ? { ingestState: "failed" as const, ingestError: "The file is protected by a password" }
          : {}),
        ...overrides[sourcePath],
      }),
    ),
    fileProgress: samples.map(([sourcePath, total, translated, approved]) => ({
      sourcePath,
      translationProgress: Math.floor((translated / total) * 100),
      approvalProgress: Math.floor((approved / total) * 100),
      phrases: countIn(languages, total, translated, approved),
      words: countIn(languages * WORDS_IN_STRING, total, translated, approved),
      ...(languages > 1 ? { source: { phrases: total, words: total * WORDS_IN_STRING } } : {}),
    })),
    selectedSourcePath: samples[0]?.[0] ?? null,
  };
}
