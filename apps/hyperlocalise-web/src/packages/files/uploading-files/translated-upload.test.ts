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
import { describe, expect, it } from "vite-plus/test";

import { translatedUpload } from "./translated-upload";

const catalog = (targets: Array<[locale: string | null, translatedUnits: number]>) => ({
  format: "xcstrings" as const,
  sourceLocale: "en",
  totalUnits: 150,
  targets: targets.map(([locale, translatedUnits]) => ({ locale, translatedUnits })),
});

describe("translatedUpload", () => {
  it("pairs the file's locales with the project's, and names those it doesn't have", () => {
    const upload = translatedUpload(
      catalog([
        ["de", 98],
        ["pt-BR", 40],
        ["fr", 0],
      ]),
      ["de-DE", "fr-FR"],
      true,
    );
    expect(upload).toMatchObject({
      locales: [{ locale: "de-DE", translatedUnits: 98 }],
      skippedLocales: ["pt-BR"],
      include: true,
    });
  });

  it("imports nothing when the project has none of the file's locales", () => {
    expect(translatedUpload(catalog([["pt-BR", 40]]), ["de-DE"], true).include).toBe(false);
  });
});
