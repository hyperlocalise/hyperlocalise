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
import { createHash } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { seededFile } from "./seed-local-db";

describe("seededFile", () => {
  it("holds the seeded strings, as the file would be uploaded", () => {
    const { body } = seededFile("org-1");
    const strings = JSON.parse(body.toString()) as Record<string, string>;
    expect(strings["home.title"]).toBe("Welcome back");
    expect(strings["settings.delete"]).toBe("Delete workspace");
  });

  it("describes the contents it uploads, in a new place each time", () => {
    const { body, row } = seededFile("org-1");
    expect(row).toMatchObject({
      organizationId: "org-1",
      projectId: "project_local_seed",
      storageProvider: "s3-files",
      storageUrl: `object://s3-files/${row.storageKey}`,
      byteSize: body.length,
      sha256: createHash("sha256").update(body).digest("hex"),
    });
    expect(row.storageKey).toContain(row.id);
    expect(seededFile("org-1").row.storageKey).not.toBe(row.storageKey);
  });
});
