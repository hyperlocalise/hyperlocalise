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
import type { ComponentProps } from "react";
import { useIntl } from "react-intl";

import { isUnansweredTask } from "@/lib/projects/jobs/person-task";
import { MyJobs, type MyJob } from "@/packages/jobs/tracking-jobs/my-jobs";

import { formatJobKind, type JobRow, type JobsErrorRenderer } from "./job-row";
import type { buildJobDetailHref } from "./jobs-view-helpers";
import { myJobFacts, stripDefaultTitleTimestamp } from "./my-job-facts";
import { useTrackedJobs } from "./use-tracked-jobs";

type TrackedJobsOptions = {
  buildJobDetailHref: typeof buildJobDetailHref;
  organizationSlug: string;
};

function useMyJobs(jobs: JobRow[], options: TrackedJobsOptions): MyJob[] {
  const intl = useIntl();
  const trackedJobs = useTrackedJobs(jobs, options);
  return jobs.map((job, index) => {
    const trackedJob = trackedJobs[index]!;
    return {
      ...trackedJob,
      ...myJobFacts(job),
      name: stripDefaultTitleTimestamp(trackedJob.name),
      createdAt: job.createdAt,
      subtitle: [formatJobKind(job, intl), job.projectName].filter(Boolean).join(" · "),
      needsAnswer: isUnansweredTask(job),
      isFromTms: Boolean(job.externalProviderKind),
    };
  });
}

/** `MyJobs` with the app's own jobs. */
export function WorkspaceMyJobs({
  assignedJobs,
  availableJobs,
  buildJobDetailHref,
  createdJobs,
  organizationSlug,
  renderError,
  ...props
}: Omit<
  ComponentProps<typeof MyJobs>,
  "assignedJobs" | "availableJobs" | "createdJobs" | "renderError"
> &
  TrackedJobsOptions & {
    assignedJobs: JobRow[];
    availableJobs: JobRow[];
    createdJobs: JobRow[];
    renderError: JobsErrorRenderer;
  }) {
  const options = { buildJobDetailHref, organizationSlug };
  return (
    <MyJobs
      {...props}
      assignedJobs={useMyJobs(assignedJobs, options)}
      availableJobs={useMyJobs(availableJobs, options)}
      createdJobs={useMyJobs(createdJobs, options)}
      renderError={(error) => renderError({ error, organizationSlug })}
    />
  );
}
