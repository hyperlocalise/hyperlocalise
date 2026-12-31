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
import { FormattedMessage } from "react-intl";

import { RowName, RowProblem } from "@/components/ui/row-name";
import { SearchMatch } from "@/components/ui/search-match";

import { jobListMessages as messages } from "../job-list.messages";
import { isUrgentJob } from "../job-order";
import type { JobLinkRenderer, TrackedJob } from "../tracked-job";
import { JobUrgentBadge } from "../urgent-badge";

function jobFailureSummary(job: TrackedJob) {
  if (job.status !== "failed" && job.status !== "succeeded") return "";
  return [job.status === "failed" ? job.failureReason : null, job.unfinishedLocales]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

/** The name of a job in a table: its link, and why it failed, or else its kind and ID. */
export function JobRowName({
  job,
  renderJobLink,
}: {
  job: TrackedJob;
  renderJobLink: JobLinkRenderer;
}) {
  const failure = jobFailureSummary(job);
  const name = <SearchMatch text={job.name} />;
  return (
    <RowName
      name={
        job.detailHref
          ? renderJobLink({ href: job.detailHref, kind: "card", children: name })
          : name
      }
      fullName={job.name}
      mark={isUrgentJob(job) ? <JobUrgentBadge job={job} /> : null}
      detail={
        failure ? (
          <RowProblem>{failure}</RowProblem>
        ) : (
          <FormattedMessage
            {...messages.kindWithTaskId}
            values={{ kind: job.kind, taskId: job.taskId }}
          />
        )
      }
    />
  );
}
