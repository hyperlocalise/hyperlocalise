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
import { is, SQL, StringChunk } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import {
  queueCollationNames,
  translationKeysQueueOrderBy,
} from "./project-translation-queue-order";

function renderSql(fragment: SQL): string {
  return fragment.queryChunks
    .map((chunk) => {
      if (typeof chunk === "string") return chunk;
      if (is(chunk, StringChunk)) return chunk.value.join("");
      if (is(chunk, SQL)) return renderSql(chunk);
      if (chunk && typeof chunk === "object" && "name" in chunk) {
        return String((chunk as { name: unknown }).name);
      }
      if (chunk && typeof chunk === "object" && "value" in chunk) {
        const value = (chunk as { value: unknown }).value;
        return typeof value === "string" ? `'${value}'` : String(value);
      }
      return "";
    })
    .join("");
}

describe("queueCollationNames", () => {
  // The same list as go-svc's TestEditorCatCollationNames.
  it.each([
    ["sv", ["sv-SE", "sv-Latn-SE", "sv-Latn", "sv", "und"]],
    ["pt_BR", ["pt-BR", "pt-Latn-BR", "pt-Latn", "pt", "und"]],
    ["zh-TW", ["zh-TW", "zh-Hant-TW", "zh-Hant", "zh", "und"]],
    ["sr-Latn-RS", ["sr-Latn-RS", "sr-Latn", "sr", "und"]],
    ["not a tag", ["und"]],
  ])("lists the collations of %s, best first", (locale, names) => {
    expect(queueCollationNames(locale)).toEqual(names.map((name) => `${name}-x-icu`));
  });
});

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

  it("prefixes a status-band rank for untranslated first and ranks hidden keys last", () => {
    const orderBy = translationKeysQueueOrderBy({
      organizationId: "org_1",
      projectId: "proj_1",
      queueSort: "untranslated_first",
      targetLocale: "fr",
    });
    expect(orderBy).toHaveLength(4);
    expect(renderSql(orderBy[0]!)).toContain("when is_hidden then 3");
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
      "source_text_asc",
      "source_text_desc",
      "target_text_asc",
      "target_text_desc",
      "target_length_asc",
      "target_length_desc",
      "inline_tags_desc",
      "inline_tags_asc",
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
