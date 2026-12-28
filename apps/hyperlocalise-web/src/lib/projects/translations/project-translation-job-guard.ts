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
 * earlier write (a retried batch) does not count while it is as the job left it: the job's text,
 * still Needs review. A person's edit on top of it sets another provenance, and a review (Reject,
 * or a move to Draft) another status, though both keep the row's `source_job_id`.
 */
export function changedSinceJobStarted(
  existing:
    | { updatedAt: Date; provenance: string; sourceJobId: string | null; status: string }
    | undefined,
  job: { jobId: string; startedAt: Date | null },
) {
  if (!existing || !job.startedAt) return false;
  const writtenByJob =
    existing.provenance === "translation_job" &&
    existing.sourceJobId === job.jobId &&
    existing.status === "needs_review";
  return !writtenByJob && existing.updatedAt > job.startedAt;
}

/**
 * Whether a translation is the text the job gave it. A person's review keeps it so; their edit
 * does not.
 */
export function holdsJobText(
  translation: { provenance: string; sourceJobId: string | null; text: string } | undefined,
  job: { jobId: string; text: string },
) {
  return (
    translation?.provenance === "translation_job" &&
    translation.sourceJobId === job.jobId &&
    translation.text === job.text
  );
}

/**
 * Whether a translation reads as the job would save it, so that writing it would only change its
 * job and date. It keeps those of the job that last changed it. One whose job was deleted is
 * written, to name a job again. alreadySaved in internal/filetranslation/projecttm (Go) follows the
 * same rule.
 */
export function alreadySaved(
  existing:
    | {
        text: string;
        status: string;
        origin: string;
        provenance: string;
        sourceJobId: string | null;
      }
    | undefined,
  write: { text: string; status: string; origin: string },
) {
  return (
    existing?.provenance === "translation_job" &&
    existing.sourceJobId !== null &&
    existing.text === write.text &&
    existing.status === write.status &&
    existing.origin === write.origin
  );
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
