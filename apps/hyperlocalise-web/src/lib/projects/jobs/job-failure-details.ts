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

/**
 * The file of a language where only a few strings failed. Those strings hold their source text or
 * are empty, so the file is never in `outputFiles` and the language stays in `failedLocales`.
 */
export type IncompleteJobFile = {
  fileId: string;
  locale: string;
  filename: string;
  failedCount: number;
  totalCount: number;
};

export type JobFailureDetails = {
  reason: string | null;
  failedLocales: string[];
  followUpJobId: string | null;
  code: string | null;
  /** Why most of the job's failed strings failed. More exact than `code`, but often missing. */
  cause: string | null;
  incompleteFiles: IncompleteJobFile[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return [
    ...new Set(
      value.filter((item): item is string => typeof item === "string" && item.trim().length > 0),
    ),
  ];
}

function asCount(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0;
}

/**
 * The incomplete files in a finished job's outcome. A malformed entry is left out. Go's
 * nativejob.IncompleteFiles is the same reading.
 */
export function readIncompleteFiles(outcomePayload: unknown): IncompleteJobFile[] {
  const files = asRecord(outcomePayload)?.incompleteFiles;
  if (!Array.isArray(files)) {
    return [];
  }
  return files.flatMap((value) => {
    const file = asRecord(value);
    const fileId = asNonEmptyString(file?.fileId);
    const locale = asNonEmptyString(file?.locale);
    const filename = asNonEmptyString(file?.filename);
    return fileId && locale && filename
      ? [
          {
            fileId,
            locale,
            filename,
            failedCount: asCount(file?.failedCount),
            totalCount: asCount(file?.totalCount),
          },
        ]
      : [];
  });
}

export function readJobFailureDetails(job: {
  lastError?: string | null;
  outcomePayload?: unknown;
}): JobFailureDetails {
  const payload = asRecord(job.outcomePayload);
  return {
    reason: asNonEmptyString(job.lastError) ?? asNonEmptyString(payload?.message),
    failedLocales: asStringList(payload?.failedLocales),
    followUpJobId: asNonEmptyString(payload?.followUpJobId),
    code: asNonEmptyString(payload?.code),
    cause: asNonEmptyString(payload?.cause),
    incompleteFiles: readIncompleteFiles(payload),
  };
}

export function isAgentAssignedJob(job: { assigneeType?: string | null }): boolean {
  return job.assigneeType === "agent";
}

export function hasJobFailureDetails(details: JobFailureDetails): boolean {
  return Boolean(details.reason || details.failedLocales.length > 0 || details.followUpJobId);
}

/**
 * Whether to say why a job failed or which languages it left. Not for a job a person owns; a job
 * the public API started runs on AI but has no assignee.
 */
export function shouldShowJobFailureDetails(
  job: { assigneeType?: string | null },
  details: JobFailureDetails,
): boolean {
  return job.assigneeType !== "user" && hasJobFailureDetails(details);
}

/**
 * Why a workbook translation is refused or failed when a target locale has no column to write
 * to. It starts lower case, as other recorded failure reasons do.
 */
export function excelTargetColumnMissingMessage(locales: readonly string[]): string {
  return `set a target column for ${locales.join(", ")} in the file's Import filters, then run the job again.`;
}

/**
 * Why a translation failed when the AI provider refused the workspace's own API key. Running the
 * job again does not help until someone changes the key or the model.
 */
export function providerKeyRejectedMessage(providerName: string): string {
  return `${providerName} refused this workspace's API key. Check or replace the key in AI engine, or pick another model, then run the job again.`;
}

export function formatJobFailureReason(reason: string): string {
  const trimmed = reason.trim();
  if (!trimmed) {
    return trimmed;
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function formatJobFailureMessage(reason: string, failedLocales: readonly string[]): string {
  if (failedLocales.length === 0) {
    return reason;
  }
  return `${reason} Failed locales: ${failedLocales.join(", ")}.`;
}
