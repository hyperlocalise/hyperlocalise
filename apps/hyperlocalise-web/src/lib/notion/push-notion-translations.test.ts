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

import { isUneditedSinceImport } from "./import-notion-pages";
import { buildNotionSourceFile } from "./page-markdown";
import { buildNotionSourcePath, hasTitleWithLocale, hashNotionPage } from "./page-source";
import { decideNotionPush } from "./push-notion-translations";

const ID = "11111111-2222-3333-4444-555555555555";

describe("decideNotionPush", () => {
  const decide = (
    live: string,
    next: string,
    overwriteRemoteChanges = false,
    unfinishedUntil?: string,
  ) =>
    decideNotionPush({
      live,
      next,
      lastEditedAt: "2026-12-24T10:05:00.000Z",
      overwriteRemoteChanges,
      record: { sent: "sent", seen: "seen", unfinishedUntil },
    });

  it("writes a new text on a page that nobody touched", () => {
    expect(decide("seen", "new")).toEqual({ action: "write" });
  });

  it("leaves a page alone that has the translation, or that someone changed", () => {
    expect(decide("changed", "sent")).toEqual({ action: "skip", reason: "unchanged" });
    expect(decide("changed", "new")).toEqual({ action: "skip", reason: "changed_in_notion" });
    expect(decide("changed", "new", true)).toEqual({ action: "write" });
  });

  it("goes on with its own unfinished page, but not over an edit made after it stopped", () => {
    const during = "2026-12-24T10:05:30.000Z";
    const before = "2026-12-24T10:04:30.000Z";
    expect(decide("half", "sent", false, during)).toEqual({ action: "write" });
    expect(decide("half", "new", false, before)).toEqual({
      action: "skip",
      reason: "changed_in_notion",
    });
    expect(decide("seen", "new", false, before)).toEqual({ action: "write" });
  });
});

describe("isUneditedSinceImport", () => {
  const edited = "2026-12-24T10:00:00.000Z";
  const unedited = (importedAt: string | null, remoteEditedAt = edited) =>
    isUneditedSinceImport({
      lastEditedAt: edited,
      state: { remoteEditedAt, lastImportedAt: importedAt ? new Date(importedAt) : null },
    });

  it("trusts the time of the last edit only when it is over for long enough", () => {
    expect(unedited("2026-12-24T10:03:00.000Z")).toBe(true);
    // Notion gives the minute, so an edit seconds after the import would look the same.
    expect(unedited("2026-12-24T10:00:30.000Z")).toBe(false);
    expect(unedited("2026-12-24T10:03:00.000Z", "2026-12-24T09:00:00.000Z")).toBe(false);
    expect(unedited(null)).toBe(false);
    expect(isUneditedSinceImport({ lastEditedAt: edited, state: undefined })).toBe(false);
  });
});

it("names files after the page, and keeps pages with equal titles apart", () => {
  const id = ID.replaceAll("-", "");
  expect(buildNotionSourcePath({ pageId: ID, title: "Prices & café" })).toBe(
    `notion/prices-cafe-${id}.html`,
  );
  expect(buildNotionSourcePath({ pageId: ID, title: "価格", databaseTitle: "製品" })).toBe(
    `notion/database/${id}.html`,
  );
});

it("knows a translated page by the language in its title", () => {
  expect(hasTitleWithLocale("Guide (fr-FR)", ["de-DE", "fr-FR"])).toBe(true);
  expect(hasTitleWithLocale("Guide (fr-FR)", ["de-DE"])).toBe(false);
  expect(hasTitleWithLocale("Guide fr-FR", ["fr-FR"])).toBe(false);
});

it("sees no other text in a page that got a translated page inside it", () => {
  const page = { title: "Guide", properties: [], markdown: "Text" };
  const inside = `Text\n\n<page url="https://www.notion.so/${ID}">Guide (fr-FR)</page>`;
  expect(buildNotionSourceFile({ ...page, markdown: inside })).toBe(buildNotionSourceFile(page));
});

it("sees no change in the signature of a stored file", () => {
  const image = (signature: number) =>
    hashNotionPage({
      title: "Guide",
      properties: [],
      markdown: `![Box](https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png?X-Amz=${signature})`,
    });
  expect(image(1)).toBe(image(2));
});
