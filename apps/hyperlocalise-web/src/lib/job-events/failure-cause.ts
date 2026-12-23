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
 * Why strings failed in a translation job: the codes the Go file translation workers record
 * (`internal/filetranslation/joblifecycle/cause.go`), plus those only Workflow jobs need. They are
 * stored and shown on the job page, so do not rename them.
 */
export const FAILURE_CAUSES = [
  "model_rate_limited",
  "model_timeout",
  "model_unavailable",
  "model_auth_failed",
  "model_quota_exhausted",
  "model_not_found",
  "model_request_rejected",
  "model_input_too_long",
  "model_language_unsupported",
  "content_filtered",
  "output_truncated",
  "empty_answer",
  "model_error",
  "validation_failed",
  "no_answer",
  "locale_prepare_failed",
  "output_assembly_failed",
  // The workspace's own key or account is at fault, so the reader can fix it.
  "provider_key_rejected",
  "provider_quota_exhausted",
  "provider_model_not_found",
  // The answer copied the source, missed a glossary term or was too long.
  "answer_rejected",
  "translation_save_failed",
] as const;

export type FailureCause = (typeof FAILURE_CAUSES)[number];

/** How many strings failed for each cause. */
export type FailureCounts = Partial<Record<FailureCause, number>>;

/** `failureCounts` of a job, by language. */
export type FailureCountsByLocale = Record<string, FailureCounts>;

export function isFailureCause(value: unknown): value is FailureCause {
  return (FAILURE_CAUSES as readonly unknown[]).includes(value);
}

/** Adds up the counts of several languages or batches. */
export function sumFailureCounts(all: Iterable<FailureCounts | undefined>): FailureCounts {
  const total: FailureCounts = {};
  for (const counts of all) {
    for (const [cause, count] of Object.entries(counts ?? {}) as [FailureCause, number][]) {
      total[cause] = (total[cause] ?? 0) + count;
    }
  }
  return total;
}

/**
 * The cause most strings failed for. Equal counts go to the first name, as in the Go workers, so
 * a rerun gives the same answer.
 */
export function mainFailureCause(counts: FailureCounts): FailureCause | undefined {
  return (Object.entries(counts) as [FailureCause, number][]).sort(
    ([a, countA], [b, countB]) => countB - countA || (a < b ? -1 : 1),
  )[0]?.[0];
}

/** The `cause` and `failureCounts` of a job event or outcome; empty when no string failed. */
export function failureCauseDetails(counts: FailureCounts): {
  cause?: FailureCause;
  failureCounts?: FailureCounts;
} {
  const cause = mainFailureCause(counts);
  return cause ? { cause, failureCounts: counts } : {};
}

const WORKSPACE_KEY_CAUSES: Partial<Record<FailureCause, FailureCause>> = {
  model_auth_failed: "provider_key_rejected",
  model_quota_exhausted: "provider_quota_exhausted",
  model_not_found: "provider_model_not_found",
  // "A problem on our side" would be wrong, and there is nothing exact to say.
  model_request_rejected: "model_error",
};

/** The cause to record when the call used the workspace's own provider key. */
export function workspaceKeyFailureCause(cause: FailureCause): FailureCause {
  return WORKSPACE_KEY_CAUSES[cause] ?? cause;
}

const SETUP_PROBLEM =
  "This is a problem on our side. Contact support if it keeps happening." as const;

/** Reasons recorded on the job for readers without the job page's own text, such as the API. */
const CAUSE_MESSAGES: Partial<Record<FailureCause, string>> = {
  model_rate_limited:
    "the AI provider was too busy and kept refusing requests. Try again in a few minutes.",
  model_timeout: "the AI model took too long to answer. Try again in a few minutes.",
  model_unavailable: "the AI provider was unavailable. Try again in a few minutes.",
  model_auth_failed: `the AI provider refused our access. ${SETUP_PROBLEM}`,
  model_quota_exhausted: `our account with the AI provider reached its limit. ${SETUP_PROBLEM}`,
  model_not_found: `the AI model for this job isn't available. ${SETUP_PROBLEM}`,
  model_request_rejected: `the AI provider rejected the request. ${SETUP_PROBLEM}`,
  model_input_too_long:
    "some strings are too long for the AI model. Shorten or split them, or translate them in the editor.",
  model_language_unsupported:
    "the chosen translation engine doesn't support some of the languages. Pick another model for them, then run the job again.",
  content_filtered:
    "the AI provider's content filter blocked some strings. Translate them in the editor.",
  output_truncated:
    "some translations were cut off because they are too long for the AI model. Shorten or split the strings, or translate them in the editor.",
  empty_answer:
    "the AI model returned no translation for some strings. Try again, or translate them in the editor.",
  validation_failed:
    "some translations broke placeholders or formatting, even after corrections. Translate those strings in the editor.",
  no_answer: "the translation stopped before every string was answered. Try again.",
  locale_prepare_failed: "some languages couldn't be prepared for translation. Try again.",
  output_assembly_failed: "the translations finished, but the file couldn't be built.",
  provider_key_rejected:
    "the AI provider refused this workspace's API key. Check or replace the key in AI engine, or pick another model, then run the job again.",
  provider_quota_exhausted:
    "this workspace's account with the AI provider reached its limit. Check the account's plan and billing, or pick another model, then run the job again.",
  provider_model_not_found:
    "the AI provider doesn't offer the chosen model to this workspace's API key. Pick another model in AI engine, then run the job again.",
  answer_rejected:
    "some translations copied the source text, missed a glossary term or were too long, even after corrections. Translate those strings in the editor.",
  translation_save_failed: "some translations couldn't be saved. Try again.",
};

/** What people read for a cause, or null for one without its own text. Starts lower case. */
export function failureCauseMessage(cause: FailureCause | null | undefined): string | null {
  return (cause && CAUSE_MESSAGES[cause]) ?? null;
}
