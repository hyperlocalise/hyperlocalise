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
export function buildPullTranslationsBranchName(jobId: string): string {
  return `hyperlocalise/translations-${jobId}`;
}

/**
 * Key of the one pull translations branch a repository keeps per base branch, so each run
 * updates the open pull request instead of opening another.
 */
export function buildPullTranslationsAutomationBranchKey(input: {
  githubInstallationRepositoryId: string;
  baseBranch: string;
}): string {
  // Git ref names already exclude most characters; anything unusual becomes a dash.
  const baseBranch = input.baseBranch.replace(/[^A-Za-z0-9._/-]/g, "-");
  return `automation-${input.githubInstallationRepositoryId}/${baseBranch}`;
}
