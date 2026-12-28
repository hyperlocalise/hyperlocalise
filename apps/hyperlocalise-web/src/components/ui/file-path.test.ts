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

import { cutFileName, shortFolderPath } from "./file-path";

describe("names", () => {
  it("keeps the end of a long name, and whole letters", () => {
    expect(cutFileName("home.json")).toEqual(["home.json", ""]);
    expect(cutFileName("checkout-payment-confirmation-errors.json")).toEqual([
      "checkout-payment-confirmati",
      "on-errors.json",
    ]);
    expect(cutFileName(`${"\u{1F600}".repeat(20)}.docx`)[1]).toBe(`${"\u{1F600}".repeat(9)}.docx`);
  });

  it("shows the first and last of many folders", () => {
    expect(shortFolderPath(["web", "messages"])).toBe("web / messages");
    expect(shortFolderPath(["apps", "storefront", "src", "en"])).toBe("apps / \u2026 / en");
  });
});
