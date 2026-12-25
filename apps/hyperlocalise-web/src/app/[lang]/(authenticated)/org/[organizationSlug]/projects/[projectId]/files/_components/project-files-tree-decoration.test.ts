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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import type { ProjectFileProgressRecord } from "@/api/routes/project/project.schema";

import { createProjectFileRecord } from "./project-files.fixture";
import {
  buildProjectFileProgressLookup,
  describeProjectFolder,
  findProjectFileProgress,
  projectFileRowDecoration,
  projectFileWorkLeft,
  summarizeProjectFolders,
} from "./project-files-tree-decoration";
import { arrangeProjectFiles } from "./project-files-tree-rows";

const intl = createIntl({ locale: "en", onError: () => undefined });

function progress(overrides: Partial<ProjectFileProgressRecord>): ProjectFileProgressRecord {
  return {
    translationProgress: 100,
    approvalProgress: 97,
    phrases: { total: 12, translated: 12, approved: 11 },
    ...overrides,
  };
}

describe("project files tree decoration", () => {
  it("matches native rows by path and TMS rows by provider file id", () => {
    const lookup = buildProjectFileProgressLookup([
      progress({ sourcePath: "en.json" }),
      progress({ externalResourceId: "42", translationProgress: 10 }),
    ]);
    const tmsFile = createProjectFileRecord({
      sourcePath: "messages.pot",
      provider: { externalResourceId: "42" } as never,
    });

    expect(
      findProjectFileProgress(lookup, createProjectFileRecord({ sourcePath: "en.json" })),
    ).toMatchObject({ sourcePath: "en.json" });
    expect(findProjectFileProgress(lookup, tmsFile)?.translationProgress).toBe(10);
    expect(
      findProjectFileProgress(lookup, createProjectFileRecord({ sourcePath: "x.json" })),
    ).toBeNull();
  });

  it("says how many strings are left, then how many to review, then that all is approved", () => {
    const file = createProjectFileRecord({ sourcePath: "en.json" });
    const work = (translated: number, approved: number) =>
      projectFileWorkLeft(
        file,
        progress({
          translationProgress: 40,
          approvalProgress: 0,
          phrases: { total: 1200, translated, approved },
        }),
        intl,
      );

    expect(work(0, 0)).toEqual({
      mark: "queued",
      text: "1,200 left",
      detail: "Translated 40% · Approved 0% · 1,200 strings",
    });
    expect(work(1199, 20)).toMatchObject({ mark: "running", text: "1 left" });
    expect(work(1200, 1197)).toMatchObject({ mark: "waiting", text: "3 to review" });
    expect(work(1200, 1200)).toMatchObject({ mark: "done", text: "Approved" });
  });

  it("says that a file is hidden instead of its work", () => {
    const hiddenFile = createProjectFileRecord({ sourcePath: "en.json", isHidden: true });

    expect(projectFileWorkLeft(hiddenFile, progress({}), intl)).toEqual({
      mark: "hidden",
      text: "Hidden",
      detail: "All strings in this file are hidden from translators",
    });
  });

  it("leaves visible files without progress or strings to the caller", () => {
    const file = createProjectFileRecord({ sourcePath: "en.json" });

    expect(projectFileWorkLeft(file, null, intl)).toBeNull();
    expect(
      projectFileWorkLeft(
        file,
        progress({ phrases: { total: 0, translated: 0, approved: 0 } }),
        intl,
      ),
    ).toBeNull();
  });

  it("adds up the work of a folder, without hidden files", () => {
    const paths = ["web/a.json", "web/app/b.json", "web/app/c.json", "web/app/d.json"];
    const rows = arrangeProjectFiles(
      paths.map((sourcePath) =>
        createProjectFileRecord({ sourcePath, isHidden: sourcePath === "web/app/d.json" }),
      ),
    );
    const summaries = summarizeProjectFolders(
      rows.values(),
      buildProjectFileProgressLookup([
        progress({ sourcePath: "web/a.json", phrases: { total: 10, translated: 4, approved: 0 } }),
        progress({
          sourcePath: "web/app/b.json",
          phrases: { total: 5, translated: 5, approved: 3 },
        }),
        progress({
          sourcePath: "web/app/d.json",
          phrases: { total: 9, translated: 0, approved: 0 },
        }),
      ]),
    );

    expect(describeProjectFolder(summaries.get("web/")!, intl)).toEqual({
      files: "4 files",
      work: "6 left",
    });
    expect(describeProjectFolder(summaries.get("web/app/")!, intl)).toEqual({
      files: "3 files",
      work: "2 to review",
    });
  });

  it("says what a file is and where, when the tree doesn't show its folders", () => {
    const [row] = arrangeProjectFiles([
      createProjectFileRecord({ sourcePath: "ios/App/en.lproj/Localizable.strings" }),
    ]).values();

    expect(projectFileRowDecoration(row!, null, intl)).toMatchObject({
      text: "Localizable.strings",
      title: "ios/App/en.lproj/Localizable.strings\nApp text",
      parts: [
        { text: "Localizable.strings" },
        { text: "" },
        { text: "App text · ios / … / en.lproj" },
      ],
    });
  });

  it("has a part for each column, and never rounds up to all translated", () => {
    const [row] = arrangeProjectFiles([
      createProjectFileRecord({ sourcePath: "ios/App/en.lproj/Localizable.strings" }),
    ]).values();
    const decoration = projectFileRowDecoration(row!, { mark: "running", text: "1 left" }, intl, {
      note: { mark: "problem", text: "Changed since sent", detail: "Sent to Help center" },
      progress: progress({
        translationProgress: 100,
        phrases: { total: 1200, translated: 1199, approved: 0 },
      }),
      updated: "yesterday",
    });

    expect("parts" in decoration && decoration.parts?.map((part) => part.text)).toEqual([
      "Localizable.strings",
      "",
      "ios / … / en.lproj",
      "Changed since sent",
      "1 left",
      "99%",
      "1,200",
      "yesterday",
    ]);
    expect(decoration.title).toContain("Sent to Help center");
  });
});
