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
import type { IntlShape } from "react-intl";
import { toast } from "sonner";

import { jobFailureCodeMessage } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-failure-code";
import { mainFailureCause, sumFailureCounts } from "@/lib/job-events/failure-cause";
import {
  formatJobFailureReason,
  readJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";
import type { KeyTranslationJobOutcome } from "@/lib/translation/key-translation-job-results";

import { keyTranslationJobToastMessages as messages } from "./key-translation-job-toast.messages";

/** What the editor reads of an AI translation job it follows. */
export type FollowedKeyTranslationJob = {
  status: string;
  lastError?: string | null;
  outcomePayload?: unknown;
};

/**
 * Says that an AI translation started from the editor failed, or left strings untranslated, and
 * why. The dialog that started it is long closed. Says nothing when all of it worked, or when
 * someone cancelled it.
 */
export function toastKeyTranslationJobProblem(
  intl: IntlShape,
  jobId: string,
  job: FollowedKeyTranslationJob,
  onOpenJob: () => void,
) {
  const options = (description: string | undefined) => ({
    id: `key-translation-job-${jobId}`,
    description,
    // The job can end minutes later, while the person looks elsewhere: it stays until closed.
    duration: Infinity,
    action: { label: intl.formatMessage(messages.openJob), onClick: onOpenJob },
  });

  if (job.status === "failed") {
    // The same order as the job page: the exact cause, the recorded reason, then the code.
    const { cause, code, reason } = readJobFailureDetails(job);
    const causeMessage = jobFailureCodeMessage(cause);
    const codeMessage = jobFailureCodeMessage(code);
    const description = causeMessage
      ? intl.formatMessage(causeMessage)
      : reason
        ? formatJobFailureReason(reason)
        : codeMessage
          ? intl.formatMessage(codeMessage)
          : undefined;
    toast.error(intl.formatMessage(messages.failed), options(description));
    return;
  }

  // A job that saved some of its translations ends as succeeded, with the rest counted.
  if (job.status !== "succeeded") return;
  const outcome = job.outcomePayload as Partial<KeyTranslationJobOutcome> | null | undefined;
  const count = Object.values(outcome?.failed ?? {}).reduce((sum, failed) => sum + failed, 0);
  if (count === 0) return;
  const causeMessage = jobFailureCodeMessage(
    mainFailureCause(sumFailureCounts(Object.values(outcome?.failureCounts ?? {}))),
  );
  toast.warning(
    intl.formatMessage(messages.partial, { count }),
    options(causeMessage ? intl.formatMessage(causeMessage) : undefined),
  );
}
