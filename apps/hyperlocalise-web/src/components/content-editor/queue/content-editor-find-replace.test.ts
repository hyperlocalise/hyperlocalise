/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import type { CatReplacePreviewResponse } from "@/lib/go-svc/go-svc-cat-replace.types";

import {
  buildContentEditorReplaceBody,
  defaultContentEditorFindReplaceInput,
  replaceableContentEditorMatchIds,
  resolveContentEditorFindReplaceScopes,
} from "./content-editor-find-replace";

const queue = {
  sourcePath: "locales/en.json",
  targetLocale: "fr",
  search: "  brand  ",
  queueFilter: "needs_review",
  queueFilterQualifier: "",
  queueAdvanced: '{"stringType":"icu"}',
};

describe("resolveContentEditorFindReplaceScopes", () => {
  it("offers the file, all files and the filtered view in a file queue", () => {
    expect(resolveContentEditorFindReplaceScopes({ sourcePath: "a.json" })).toEqual([
      "file",
      "allFiles",
      "filtered",
    ]);
  });

  it("has no file scope in an all-files queue", () => {
    expect(resolveContentEditorFindReplaceScopes({ sourcePath: "*" })).toEqual([
      "allFiles",
      "filtered",
    ]);
  });

  it("keeps someone on a task to the task's file", () => {
    expect(
      resolveContentEditorFindReplaceScopes({ sourcePath: "a.json", taskScoped: true }),
    ).toEqual(["file", "filtered"]);
  });
});

describe("buildContentEditorReplaceBody", () => {
  const input = { ...defaultContentEditorFindReplaceInput, find: "Acme", replace: "Nova" };

  it("finds in the open file without the queue's filters", () => {
    expect(buildContentEditorReplaceBody({ ...input, scope: "file" }, queue)).toEqual({
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      find: "Acme",
      replace: "Nova",
      in: "target",
    });
  });

  it("finds in every file, held to the files an all-files queue shows", () => {
    expect(buildContentEditorReplaceBody({ ...input, scope: "allFiles" }, queue)).toMatchObject({
      sourcePath: "*",
    });
    expect(
      buildContentEditorReplaceBody(
        { ...input, scope: "allFiles" },
        { ...queue, sourcePath: "*", sourcePaths: "a.json,b.json" },
      ),
    ).toMatchObject({ sourcePath: "*", sourcePaths: "a.json,b.json" });
  });

  it("carries the search and filters for the filtered view", () => {
    expect(
      buildContentEditorReplaceBody(
        { ...input, scope: "filtered", matchCase: true, wholeWord: true, regex: true },
        queue,
      ),
    ).toEqual({
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      search: "brand",
      queueFilter: "needs_review",
      queueAdvanced: '{"stringType":"icu"}',
      // go-svc counts the filter's days in the person's time zone.
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      find: "Acme",
      replace: "Nova",
      in: "target",
      matchCase: true,
      wholeWord: true,
      regex: true,
    });
  });

  it("leaves out the all filter", () => {
    const body = buildContentEditorReplaceBody(
      { ...input, scope: "filtered" },
      { ...queue, queueFilter: "all", search: "", queueAdvanced: undefined },
    );
    expect(body).not.toHaveProperty("queueFilter");
    expect(body).not.toHaveProperty("search");
    expect(body).not.toHaveProperty("timeZone");
  });
});

describe("replaceableContentEditorMatchIds", () => {
  const preview: CatReplacePreviewResponse = {
    matches: [
      {
        externalStringId: "a",
        key: "a",
        sourcePath: "a.json",
        sourceText: "",
        targetText: "Acme",
        replacedText: "Nova",
        matchCount: 1,
      },
      {
        externalStringId: "b",
        key: "b",
        sourcePath: "a.json",
        sourceText: "",
        targetText: "Acme",
        replacedText: "Nova",
        matchCount: 1,
        skip: "locked",
      },
      {
        externalStringId: "c",
        key: "c",
        sourcePath: "a.json",
        sourceText: "Acme",
        targetText: "",
        matchCount: 1,
      },
    ],
    stringCount: 3,
    matchCount: 3,
    replaceableCount: 1,
    skipped: { locked: 1, hidden: 0, approved: 0, qa: 0, sourceReview: 0 },
    canReplace: true,
    truncated: false,
  };

  it("lists only strings a replace would change", () => {
    expect(replaceableContentEditorMatchIds(preview)).toEqual(["a"]);
  });

  it("lists none when the person cannot replace", () => {
    expect(replaceableContentEditorMatchIds({ ...preview, canReplace: false })).toEqual([]);
  });
});
