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

import { combineGithubRepositoryAutomationOutcomes } from "./github-repository-automation-outcome";

const uploaded = {
  status: "succeeded",
  skipReason: null,
  lastError: null,
  resultSummary: { totalCommits: 1 },
} as const;
const uploadFailed = {
  ...uploaded,
  status: "failed",
  lastError: "push_source_failed",
} as const;
const nothingToUpload = {
  ...uploaded,
  status: "skipped",
  skipReason: "no_relevant_source_file_changes",
} as const;
const pulled = {
  status: "succeeded",
  skipReason: null,
  lastError: null,
  resultSummary: { pullRequestNumber: 7 },
} as const;
const nothingToPull = {
  ...pulled,
  status: "skipped",
  skipReason: "no_repository_changes",
  resultSummary: null,
} as const;

describe("combineGithubRepositoryAutomationOutcomes", () => {
  it("keeps the outcome of a job with one workflow", () => {
    expect(combineGithubRepositoryAutomationOutcomes({ pushSource: uploadFailed })).toEqual(
      uploadFailed,
    );
  });

  it("fails when one workflow failed, whatever ran after it", () => {
    for (const pullTranslations of [pulled, nothingToPull]) {
      expect(
        combineGithubRepositoryAutomationOutcomes({ pushSource: uploadFailed, pullTranslations }),
      ).toMatchObject({ status: "failed", skipReason: null, lastError: "push_source_failed" });
    }
  });

  it("succeeds without a skip reason when one workflow did its work", () => {
    expect(
      combineGithubRepositoryAutomationOutcomes({
        pushSource: uploaded,
        pullTranslations: nothingToPull,
      }),
    ).toEqual({
      status: "succeeded",
      skipReason: null,
      lastError: null,
      resultSummary: {
        pushSource: { status: "succeeded", totalCommits: 1 },
        pullTranslations: { status: "skipped", skipReason: "no_repository_changes" },
      },
    });
    expect(
      combineGithubRepositoryAutomationOutcomes({
        pushSource: nothingToUpload,
        pullTranslations: pulled,
      }),
    ).toMatchObject({ status: "succeeded", skipReason: null });
  });

  it("is skipped only when every workflow was", () => {
    expect(
      combineGithubRepositoryAutomationOutcomes({
        pushSource: nothingToUpload,
        pullTranslations: nothingToPull,
      }),
    ).toMatchObject({ status: "skipped", skipReason: "no_repository_changes", lastError: null });
  });
});
