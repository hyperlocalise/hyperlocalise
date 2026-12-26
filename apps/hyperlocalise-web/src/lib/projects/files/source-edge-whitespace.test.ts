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

import { sourceEdgeWhitespaceSignificant } from "./source-edge-whitespace";

describe("sourceEdgeWhitespaceSignificant", () => {
  it("keeps edge whitespace for .strings, PO and .properties", () => {
    expect(sourceEdgeWhitespaceSignificant("ios/en.lproj/Localizable.strings")).toBe(true);
    expect(sourceEdgeWhitespaceSignificant("locale/messages.PO")).toBe(true);
    expect(sourceEdgeWhitespaceSignificant("messages.pot")).toBe(true);
    expect(sourceEdgeWhitespaceSignificant("app/messages.properties")).toBe(true);
  });

  it("trims edge whitespace for other formats", () => {
    expect(sourceEdgeWhitespaceSignificant("en.json")).toBe(false);
    expect(sourceEdgeWhitespaceSignificant("Localizable.stringsdict")).toBe(false);
    expect(sourceEdgeWhitespaceSignificant("README")).toBe(false);
  });
});
