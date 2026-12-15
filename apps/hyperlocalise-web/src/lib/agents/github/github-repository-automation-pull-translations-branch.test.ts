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

import {
  buildPullTranslationsAutomationBranchKey,
  buildPullTranslationsBranchName,
} from "./github-repository-automation-pull-translations-branch";

describe("buildPullTranslationsBranchName", () => {
  it("uses a stable branch name per automation job", () => {
    expect(buildPullTranslationsBranchName("job-abc-123")).toBe(
      "hyperlocalise/translations-job-abc-123",
    );
  });
});

describe("buildPullTranslationsAutomationBranchKey", () => {
  it("keeps one branch per repository and base branch", () => {
    const key = buildPullTranslationsAutomationBranchKey({
      githubInstallationRepositoryId: "repo-1",
      baseBranch: "release/2026",
    });

    expect(buildPullTranslationsBranchName(key)).toBe(
      "hyperlocalise/translations-automation-repo-1/release/2026",
    );
    expect(
      buildPullTranslationsAutomationBranchKey({
        githubInstallationRepositoryId: "repo-1",
        baseBranch: "release/2026",
      }),
    ).toBe(key);
    expect(
      buildPullTranslationsAutomationBranchKey({
        githubInstallationRepositoryId: "repo-1",
        baseBranch: "main",
      }),
    ).not.toBe(key);
  });

  it("replaces characters a branch name should not carry", () => {
    expect(
      buildPullTranslationsAutomationBranchKey({
        githubInstallationRepositoryId: "repo-1",
        baseBranch: "feat:x y",
      }),
    ).toBe("automation-repo-1/feat-x-y");
  });
});
