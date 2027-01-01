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
import { FormattedMessage, useIntl } from "react-intl";

import { PersonAvatar } from "@/components/ui/person-avatar";
import {
  StatusPanelGroup,
  StatusPanelItem,
  StatusPanelRow,
  type StatusPanelStatus,
} from "@/components/ui/status-panel";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import type { JobLinkRenderer } from "./job-activity-view";
import { jobNextStepsMessages as messages } from "./job-next-steps.messages";

/** An unfinished job that comes right after another, and who has it. */
export type NextJob = {
  id: string;
  title: string | null;
  taskStep: string | null;
  status: string;
  assigneeType: string | null;
  ownerUserId: string | null;
  /** A person, or the vendor team it was given to. */
  ownerName: string | null;
  /** The person who reads it has it. */
  isMine?: boolean;
};

const STEP_NAME = {
  translate: messages.translate,
  edit: messages.edit,
  proofread: messages.proofread,
} as const;

function stepName(step: string | null) {
  return step !== null && step in STEP_NAME
    ? STEP_NAME[step as keyof typeof STEP_NAME]
    : messages.job;
}

function Owner({ job }: { job: NextJob }) {
  if (job.assigneeType === "agent") {
    return (
      <>
        <UnicornIcon className="size-4" />
        <FormattedMessage {...messages.agent} />
      </>
    );
  }
  if (!job.ownerName) return <FormattedMessage {...messages.nobody} />;
  return (
    <>
      <PersonAvatar size="xs" userId={job.ownerUserId} name={job.ownerName} />
      {job.isMine ? <FormattedMessage {...messages.you} /> : job.ownerName}
    </>
  );
}

/** The jobs that come right after this one, each with who has it. Nothing when there are none. */
export function JobNextSteps({
  count,
  jobs = [],
  renderLink,
}: {
  count: number;
  /** The first of them. Empty from an older server, which only counts them. */
  jobs?: readonly NextJob[];
  renderLink?: JobLinkRenderer;
}) {
  const intl = useIntl();
  if (count === 0) return null;
  const status: StatusPanelStatus = jobs.some((job) => job.status === "running")
    ? "working"
    : jobs.some((job) => job.status === "waiting_for_review")
      ? "needed"
      : "waiting";
  return (
    <StatusPanelGroup title={intl.formatMessage(messages.related)}>
      <StatusPanelRow
        status={status}
        statusLabel={intl.formatMessage(
          status === "working"
            ? messages.statusWorking
            : status === "needed"
              ? messages.statusNeeded
              : messages.statusWaiting,
        )}
        label={<FormattedMessage {...messages.nextStep} />}
        detail={
          count === 1 && jobs.length === 1 && status === "waiting" ? (
            <FormattedMessage {...messages.waits} />
          ) : (
            <FormattedMessage {...messages.nextStepCount} values={{ count }} />
          )
        }
      >
        {jobs.length > 0
          ? jobs.map((job) => {
              const name = job.title ?? <FormattedMessage {...stepName(job.taskStep)} />;
              return (
                <StatusPanelItem key={job.id} detail={<Owner job={job} />}>
                  {renderLink?.({ jobId: job.id, children: name }) ?? name}
                </StatusPanelItem>
              );
            })
          : null}
      </StatusPanelRow>
    </StatusPanelGroup>
  );
}
