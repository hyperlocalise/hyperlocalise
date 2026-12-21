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
 * Whether a translation changed after the job started, by anyone but the job itself: a person's
 * save, a review, an import or another job. A job never writes over such a change. The job's own
 * earlier write (a retried batch) does not count; a person's edit on top of it does, because an
 * editor save keeps the row's `source_job_id` but sets another provenance.
 */
export function changedSinceJobStarted(
  existing: { updatedAt: Date; provenance: string; sourceJobId: string | null } | undefined,
  job: { jobId: string; startedAt: Date | null },
) {
  if (!existing || !job.startedAt) return false;
  const writtenByJob =
    existing.provenance === "translation_job" && existing.sourceJobId === job.jobId;
  return !writtenByJob && existing.updatedAt > job.startedAt;
}

/** The snapshot of a key's translation in a locale, if it has one. */
export function findTranslationSnapshot<
  T extends { translationKeyId: string; targetLocale: string },
>(before: ReadonlyMap<string, T>, translationKeyId: string, targetLocale: string) {
  const keyId = translationKeyId.toLowerCase();
  for (const row of before.values()) {
    if (row.translationKeyId.toLowerCase() === keyId && row.targetLocale === targetLocale) {
      return row;
    }
  }
  return undefined;
}
