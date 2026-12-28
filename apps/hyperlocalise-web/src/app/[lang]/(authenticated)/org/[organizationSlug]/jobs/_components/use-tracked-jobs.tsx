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
import { useIntl } from "react-intl";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { formatLocaleNameList } from "@/lib/i18n/locale-display-names.messages";
import {
  formatJobFailureReason,
  readJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";
import { qualityCheckHref, readSampledJobId } from "@/lib/projects/jobs/quality-sample-job";
import { TmsProviderBrandMark } from "@/lib/providers/shared/tms-provider-brand-mark";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";
import { isJobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import type { TrackedJob } from "@/packages/jobs/tracking-jobs/tracked-job";

import {
  formatJobKind,
  getJobName,
  getJobTargetLocaleIds,
  JobSourceLabel,
  type JobRow,
} from "./job-row";
import { getJobDisplayStatusMessage, jobsPageViewMessages } from "./jobs-page-view.messages";
import type { JobNumbersOf } from "./use-job-numbers";
import { buildJobContentEditorHref, buildJobDetailHref, jobDueDate } from "./jobs-view-helpers";

/**
 * The editor link for a job, if any. A vendor team's manager also lists the team's tasks given to
 * others, whose editor only their owner opens.
 */
function contentEditorHref(
  session: ReturnType<typeof useOptionalAppShellSession>,
  organizationSlug: string,
  projectId: string | null | undefined,
  job: JobRow,
) {
  // A quality check has a page of its own.
  if (readSampledJobId(job)) {
    return job.status === "waiting_for_review"
      ? qualityCheckHref(organizationSlug, projectId, job.id)
      : null;
  }
  if (session?.isVendor && job.ownerUserId !== session.vendorUserId) {
    return null;
  }
  return buildJobContentEditorHref(organizationSlug, projectId, job);
}

/** `numbersOf` is left out where the list has no numbers. */
export type TrackJobs = (jobs: readonly JobRow[], numbersOf?: JobNumbersOf) => TrackedJob[];

type TrackedJobsOptions = {
  buildJobDetailHref: typeof buildJobDetailHref;
  organizationSlug: string;
  projectId?: string;
};

/** The jobs as the list and the board show them: names, labels and links worked out. */
export function useTrackedJobs(
  jobs: JobRow[],
  { numbersOf, ...options }: TrackedJobsOptions & { numbersOf?: JobNumbersOf },
): TrackedJob[] {
  return useTrackJobs(options)(jobs, numbersOf);
}

/** `useTrackedJobs` for jobs that come later, such as those of a download. */
export function useTrackJobs({
  buildJobDetailHref: buildDetailHref,
  organizationSlug,
  projectId,
}: TrackedJobsOptions): TrackJobs {
  const intl = useIntl();
  const session = useOptionalAppShellSession();

  const track = (job: JobRow, numbersOf?: JobNumbersOf) => {
    const jobProjectId = projectId ?? job.projectId;
    const failure = readJobFailureDetails(job);
    return {
      id: job.id,
      name: getJobName(job, intl),
      kind: formatJobKind(job, intl),
      taskId: job.externalTaskId ?? job.id,
      status: job.status,
      statusLabel: isJobStatus(job.status)
        ? intl.formatMessage(getJobDisplayStatusMessage(job))
        : null,
      projectName: job.projectName ?? job.projectId,
      source: {
        name: getTmsProviderBranding(job.externalProviderKind).name,
        mark: (
          <TmsProviderBrandMark
            providerKind={job.externalProviderKind}
            compact
            className="size-5 rounded-md p-0.5"
          />
        ),
        label: <JobSourceLabel job={job} compact />,
      },
      locales: getJobTargetLocaleIds(job),
      dueDate: jobDueDate(job),
      updatedAt: job.updatedAt,
      completedAt: job.completedAt,
      urgent: job.urgent,
      urgentFileCount: job.urgentFileCount,
      failureSettled: job.failureSettled,
      assigneeNames: job.externalAssignedUsers ?? (job.ownerName ? [job.ownerName] : []),
      isAgent: job.assigneeType === "agent",
      failureReason: failure.reason ? formatJobFailureReason(failure.reason) : null,
      unfinishedLocales:
        failure.failedLocales.length > 0
          ? intl.formatMessage(jobsPageViewMessages.unfinishedLocales, {
              locales: formatLocaleNameList(intl, failure.failedLocales),
            })
          : null,
      numbers: numbersOf?.(job.id),
      detailHref: buildDetailHref(organizationSlug, jobProjectId, job.id),
      editorHref: contentEditorHref(session, organizationSlug, jobProjectId, job),
      fieldValues: job.customFieldValues,
      canEditFields:
        !session?.isVendor &&
        ((session?.canManageJobs ?? false) ||
          (session?.currentUser.id !== undefined &&
            job.createdByUserId === session.currentUser.id)),
    };
  };
  return (jobs, numbersOf) => jobs.map((job) => track(job, numbersOf));
}
