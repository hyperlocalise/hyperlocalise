"use client";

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
/** What Mark done checks on an open task. */
export type JobDoneChecks = {
  untranslatedStrings: number;
  mustFixFindings: number;
  openQueries: number;
};

/** What a job waits for from the person who reads it. */
export type JobTurn = "needsYou" | "ready";

/** Whether anything would stop Mark done. */
export function isReadyToFinish(checks: JobDoneChecks) {
  return checks.untranslatedStrings + checks.mustFixFindings + checks.openQueries === 0;
}

/**
 * Whether the job waits for the person who reads it. Work that someone else has is not theirs, even
 * when they may step in.
 */
export function jobTurn({
  status,
  isMine,
  isUnanswered,
  canRetry,
  checks,
}: {
  status: string;
  isMine: boolean;
  /** It was offered to its owner, who has not said whether they will do it. */
  isUnanswered: boolean;
  canRetry: boolean;
  /** Undefined while an older server does not say. */
  checks: JobDoneChecks | undefined;
}): JobTurn | null {
  if (status === "failed") return canRetry ? "needsYou" : null;
  if (!isMine) return null;
  if (isUnanswered) return "needsYou";
  if (status !== "waiting_for_review") return null;
  return checks && isReadyToFinish(checks) ? "ready" : "needsYou";
}
