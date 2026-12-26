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

import type { ProjectGrantScope } from "@/lib/projects/access/project-grant-policy";
import type { TaskRouteProjectAccess } from "@/lib/projects/jobs/task-access";

import {
  scopedTranslationBuildLocales,
  translationBuildAccessCoversSource,
  type TranslationBuildAccess,
} from "./project-translation-build-access";

function grantScope(readLocales: string[]): ProjectGrantScope {
  const none = { allLocales: false, locales: new Set<string>() };
  return {
    actions: {
      read: { allLocales: false, locales: new Set(readLocales) },
      edit: none,
      approve: none,
      manage: none,
    },
  };
}

const projectTargetLocales = ["fr-FR", "de-DE", "ja-JP"];

describe("scopedTranslationBuildLocales", () => {
  const grant: TaskRouteProjectAccess = { kind: "team", grantScope: grantScope(["fr-FR"]) };
  const task: TaskRouteProjectAccess = {
    kind: "task",
    files: [
      {
        repositorySourceFileId: "file-a",
        sourcePath: "a.json",
        branchName: "main",
        storedFileIds: [],
        targetLocales: ["de-DE"],
      },
    ],
  };

  it("gives a grant reader every file in the grant's languages", () => {
    expect(
      scopedTranslationBuildLocales(grant, {
        projectTargetLocales,
        locales: undefined,
        sourcePaths: ["a.json", "b.json"],
      }),
    ).toEqual(["fr-FR"]);
    expect(
      scopedTranslationBuildLocales(grant, {
        projectTargetLocales,
        locales: undefined,
        sourcePaths: undefined,
      }),
    ).toEqual(["fr-FR"]);
  });

  it("refuses a language outside the grant", () => {
    expect(
      scopedTranslationBuildLocales(grant, {
        projectTargetLocales,
        locales: ["fr-FR", "de-DE"],
        sourcePaths: ["a.json"],
      }),
    ).toBeNull();
  });

  it("holds a task owner to the task's file and languages", () => {
    expect(
      scopedTranslationBuildLocales(task, {
        projectTargetLocales,
        locales: undefined,
        sourcePaths: ["a.json"],
      }),
    ).toEqual(["de-DE"]);
    expect(
      scopedTranslationBuildLocales(task, {
        projectTargetLocales,
        locales: undefined,
        sourcePaths: ["a.json", "b.json"],
      }),
    ).toBeNull();
    expect(
      scopedTranslationBuildLocales(task, {
        projectTargetLocales,
        locales: undefined,
        sourcePaths: undefined,
      }),
    ).toBeNull();
  });

  it("lets people make a pseudo-translation of the files whose source text they may read", () => {
    const covers = (scoped: TaskRouteProjectAccess | null, sourcePaths?: string[]) =>
      translationBuildAccessCoversSource(
        { project: { targetLocales: projectTargetLocales }, scoped } as TranslationBuildAccess,
        sourcePaths,
      );
    expect(covers(null)).toBe(true);
    expect(covers(grant)).toBe(true);
    expect(covers(task, ["a.json"])).toBe(true);
    expect(covers(task, ["a.json", "b.json"])).toBe(false);
    expect(covers(task)).toBe(false);
  });
});
