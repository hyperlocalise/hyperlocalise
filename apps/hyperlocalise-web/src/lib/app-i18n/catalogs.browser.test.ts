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

import { getLocaleCatalog, registerLocaleCatalog } from "./catalogs.browser";

describe("browser locale catalogs", () => {
  it("bundles no catalog until one is registered", () => {
    expect(getLocaleCatalog("ja-JP")).toBeUndefined();
  });

  it("returns the catalog the provider registered", () => {
    const messages = { greeting: "こんにちは" };

    registerLocaleCatalog("ja-JP", messages);

    expect(getLocaleCatalog("ja-JP")).toBe(messages);
    expect(getLocaleCatalog("de-DE")).toBeUndefined();
  });
});
