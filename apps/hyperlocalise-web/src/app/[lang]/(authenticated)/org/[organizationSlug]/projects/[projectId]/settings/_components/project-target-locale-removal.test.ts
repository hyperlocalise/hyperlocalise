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

import { removedTargetLocales } from "./project-target-locale-removal";

describe("removedTargetLocales", () => {
  it("lists saved locales the next value leaves out, in saved order", () => {
    expect(removedTargetLocales(["fr-FR", "de-DE", "ja-JP"], ["ja-JP", "es-ES"])).toEqual([
      "fr-FR",
      "de-DE",
    ]);
  });

  it("returns nothing when locales are only added or reordered", () => {
    expect(removedTargetLocales(["fr-FR", "de-DE"], ["de-DE", "fr-FR", "ja-JP"])).toEqual([]);
  });
});
