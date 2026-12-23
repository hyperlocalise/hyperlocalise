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

import { storedFileIdFromAssetSrc } from "./content-editor-file-save";

describe("storedFileIdFromAssetSrc", () => {
  it.each([
    ["/api/orgs/acme/projects/p1/assets/file_1", "file_1"],
    ["/api/orgs/acme/projects/p1/assets/file%201?v=2", "file 1"],
    [null, ""],
    [undefined, undefined],
    ["/api/orgs/acme/projects/p1/files/translations/download?locale=fr", undefined],
  ])("reads %s as %s", (src, id) => {
    expect(storedFileIdFromAssetSrc(src)).toBe(id);
  });
});
