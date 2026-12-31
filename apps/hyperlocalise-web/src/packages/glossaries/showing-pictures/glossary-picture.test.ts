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

import { glossaryPictureUrl, storedGlossaryPictureId } from "./glossary-picture";

describe("the picture of a concept", () => {
  it("is a stored file, never an address on another site", () => {
    expect(storedGlossaryPictureId("file_0b0f7f0e-1111-4222-8333-444455556666")).toBe(
      "file_0b0f7f0e-1111-4222-8333-444455556666",
    );
    for (const figure of [null, undefined, "", "https://example.com/a.png", "file_../../jobs"]) {
      expect(storedGlossaryPictureId(figure)).toBeNull();
    }
  });

  it("is opened through the app", () => {
    expect(glossaryPictureUrl("acme", "file_1")).toBe("/api/orgs/acme/files/file_1");
  });
});
