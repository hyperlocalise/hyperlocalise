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

import { maxProjectTargetLocales } from "@/lib/i18n/locales";

import { CANVA_OAUTH_DEFAULT_TARGET_LOCALES } from "./connections";

describe("CANVA_OAUTH_DEFAULT_TARGET_LOCALES", () => {
  it("fits in one project", () => {
    expect(CANVA_OAUTH_DEFAULT_TARGET_LOCALES).toContain("de-DE");
    expect(CANVA_OAUTH_DEFAULT_TARGET_LOCALES).not.toContain("en-US");
    expect(CANVA_OAUTH_DEFAULT_TARGET_LOCALES.length).toBeLessThanOrEqual(maxProjectTargetLocales);
  });
});
