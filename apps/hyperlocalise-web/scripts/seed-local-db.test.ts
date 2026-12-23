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

import { earlierSeededFile, seededFile } from "./seed-local-db";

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

describe("earlierSeededFile", () => {
  const { row } = seededFile("org-1");

  it("finds what an earlier run saved, so that a later one can upload its contents", () => {
    const own = { storageKey: "uploads/en.json", sha256: row.sha256 };
    expect(earlierSeededFile("org-1", [own, row])).toBe(row);
  });

  it("leaves someone's own upload and other contents alone", () => {
    expect(
      earlierSeededFile("org-1", [
        { storageKey: "uploads/en.json", sha256: row.sha256 },
        { storageKey: row.storageKey, sha256: "changed" },
      ]),
    ).toBeUndefined();
  });
});
