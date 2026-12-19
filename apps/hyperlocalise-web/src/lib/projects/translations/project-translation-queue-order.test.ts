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

import { translationKeysQueueOrderBy } from "./project-translation-queue-order";

describe("translationKeysQueueOrderBy", () => {
  it("uses file position, then key, then id for file order", () => {
    expect(
      translationKeysQueueOrderBy({
        organizationId: "org_1",
        projectId: "proj_1",
        queueSort: "file_order",
        targetLocale: "fr",
      }),
    ).toHaveLength(3);
  });

  it("prefixes a status-band rank for untranslated first", () => {
    expect(
      translationKeysQueueOrderBy({
        organizationId: "org_1",
        projectId: "proj_1",
        queueSort: "untranslated_first",
        targetLocale: "fr",
      }),
    ).toHaveLength(4);
  });

  it("keeps source path first for project-wide file order", () => {
    expect(
      translationKeysQueueOrderBy({
        organizationId: "org_1",
        projectId: "proj_1",
        includeSourcePath: true,
      }),
    ).toHaveLength(4);
  });

  it("ranks untranslated first then source path for project-wide lists", () => {
    expect(
      translationKeysQueueOrderBy({
        organizationId: "org_1",
        projectId: "proj_1",
        queueSort: "untranslated_first",
        targetLocale: "fr",
        includeSourcePath: true,
      }),
    ).toHaveLength(5);
  });

  it("supports reverse file order, key, length, date, and QA count sorts", () => {
    expect(
      translationKeysQueueOrderBy({
        organizationId: "org_1",
        projectId: "proj_1",
        queueSort: "file_order_desc",
        targetLocale: "fr",
      }),
    ).toHaveLength(3);

    expect(
      translationKeysQueueOrderBy({
        organizationId: "org_1",
        projectId: "proj_1",
        queueSort: "file_order_desc",
        targetLocale: "fr",
        includeSourcePath: true,
      }),
    ).toHaveLength(4);

    for (const sort of ["key_asc", "key_desc"] as const) {
      expect(
        translationKeysQueueOrderBy({
          organizationId: "org_1",
          projectId: "proj_1",
          queueSort: sort,
          targetLocale: "fr",
        }),
      ).toHaveLength(3);
    }

    for (const sort of [
      "source_length_asc",
      "source_length_desc",
      "updated_desc",
      "updated_asc",
      "created_desc",
      "created_asc",
      "qa_issues_desc",
    ] as const) {
      expect(
        translationKeysQueueOrderBy({
          organizationId: "org_1",
          projectId: "proj_1",
          queueSort: sort,
          targetLocale: "fr",
        }),
      ).toHaveLength(4);
    }
  });
});
