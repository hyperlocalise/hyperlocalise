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

import { dictionaryVariantGroups } from "./dictionary-variants";

const localeCounts = [
  { locale: "en-US", count: 5 },
  { locale: "en-GB", count: 2 },
  { locale: "fr-FR", count: 1 },
];

describe("dictionaryVariantGroups", () => {
  it("offers the locale with most words as the base and skips locales without variants", () => {
    expect(
      dictionaryVariantGroups({
        localeCounts,
        projectLocales: ["en-AU", "de-DE", "de-AT"],
        sharedLocales: [],
        selectedLocale: "fr-FR",
      }),
    ).toEqual([
      expect.objectContaining({ base: "en-US", variants: ["en-AU", "en-GB"], shared: false }),
    ]);
  });

  it("prefers the selected locale until another one is shared", () => {
    const input = { localeCounts, projectLocales: [], selectedLocale: "en-GB" };
    expect(dictionaryVariantGroups({ ...input, sharedLocales: [] })[0]?.base).toBe("en-GB");
    expect(dictionaryVariantGroups({ ...input, sharedLocales: ["en-US"] })[0]).toMatchObject({
      base: "en-US",
      shared: true,
    });
  });

  it("keeps a shared locale in the list when it has no variants or words left", () => {
    expect(
      dictionaryVariantGroups({
        localeCounts: [],
        projectLocales: [],
        sharedLocales: ["en-US"],
        selectedLocale: "en-US",
      }),
    ).toEqual([expect.objectContaining({ base: "en-US", variants: [], shared: true })]);
  });
});
