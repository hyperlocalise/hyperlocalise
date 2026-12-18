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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DEFAULT_APP_LOCALE, SUPPORTED_APP_LOCALES } from "@/lib/app-i18n/locales";

import { marketingPrerenderLocales } from "./prerender-locales";

describe("marketingPrerenderLocales", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders every supported locale in a normal build", () => {
    vi.stubEnv("E2E_IMAGE_BUILD", "");
    expect(marketingPrerenderLocales()).toEqual(SUPPORTED_APP_LOCALES);
  });

  it("renders only the default locale in the e2e image", () => {
    vi.stubEnv("E2E_IMAGE_BUILD", "true");
    expect(marketingPrerenderLocales()).toEqual([DEFAULT_APP_LOCALE]);
  });
});
