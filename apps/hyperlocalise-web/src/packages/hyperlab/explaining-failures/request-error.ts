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
import type { HyperlabIssue } from "@/packages/hyperlab/running-experiments/experiment";

/** A refused request. `code` is the API's stable error code; `details` its structured context. */
export class HyperlabRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
    readonly details: unknown,
  ) {
    super(message);
    this.name = "HyperlabRequestError";
  }
}

/** The problems a refused change lists, or none when it was refused for another reason. */
export function issuesFromError(error: unknown): HyperlabIssue[] {
  if (!(error instanceof HyperlabRequestError) || error.code !== "experiment_not_ready") {
    return [];
  }
  const issues = (error.details as { issues?: HyperlabIssue[] } | undefined)?.issues;
  return Array.isArray(issues) ? issues : [];
}

/** The API's reason for refusing. Null when the API could not answer. */
export function requestErrorReason(error: Error) {
  return error instanceof HyperlabRequestError && error.status < 500 ? error.message : null;
}
