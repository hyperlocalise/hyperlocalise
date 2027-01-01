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
import type { ReactNode } from "react";
import { CalendarBlankIcon, UserIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { UrgentIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { PersonAvatar, type Person } from "@/components/ui/person-avatar";
import { WithFailureNotice } from "@/components/ui/failure-notice";
import {
  StatusIcon,
  StatusPanelControl,
  StatusPanelGroup,
  StatusPanelRow,
  type StatusPanelStatus,
} from "@/components/ui/status-panel";

import { jobPropertiesGroupMessages as messages } from "./job-properties-group.messages";
import type { JobTurn } from "./job-turn";
import { JobStatusControl, type JobStatusAction } from "./job-status-control";

/** A field as it stands in the panel: something to change it with, or only its text. */
export type JobPanelField =
  | { control: ReactNode; detail?: ReactNode }
  | { text: ReactNode; icon?: ReactNode };

/** Properties of a job that this group shows, so the page leaves them out of Details. */
export const JOB_PANEL_PROPERTY_IDS = ["status", "assignees", "due-date"];

const URGENT_ICON = <UrgentIcon aria-hidden weight="fill" className="text-warning" />;

const JOB_TURN_LABEL = {
  needsYou: messages.needsYou,
  ready: messages.readyToFinish,
} as const satisfies Record<JobTurn, unknown>;

export type JobPropertiesGroupProps = {
  statusIcon: StatusPanelStatus;
  statusLabel: string;
  /** What the person may do to change the status. Without any, it is plain text. */
  statusActions?: readonly JobStatusAction[];
  /** The `markAt()` of `useDoneMark`, for what those actions did. */
  statusDone?: ReactNode;
  /** What the job waits for from the person who reads it. */
  turn?: JobTurn | null;
  assignee: JobPanelField | null;
  /** What the assignee does right now, such as "Translating". */
  assigneeDetail?: ReactNode;
  /** The person who gave the agent this job. */
  startedBy?: Person | null;
  dueDate: JobPanelField | null;
  /** Whether the job is urgent. Null when it is not and the person cannot mark it. */
  urgent?: JobPanelField | null;
  disabled?: boolean;
};

function FieldRow({
  field,
  icon,
  detail,
}: {
  field: JobPanelField | null;
  icon: ReactNode;
  detail?: ReactNode;
}) {
  if (!field) return null;
  return "control" in field ? (
    <StatusPanelControl detail={detail ?? field.detail}>{field.control}</StatusPanelControl>
  ) : (
    <StatusPanelRow icon={field.icon ?? icon} label={field.text} detail={detail} />
  );
}

/** What people change on a job, at the top of its side panel: status, assignee, due date and urgency. */
export function JobPropertiesGroup({
  statusIcon,
  statusLabel,
  statusActions = [],
  statusDone,
  turn = null,
  assignee,
  assigneeDetail,
  startedBy = null,
  dueDate,
  urgent = null,
  disabled = false,
}: JobPropertiesGroupProps) {
  const intl = useIntl();
  const turnLabel = turn ? (
    <Badge variant="secondary" size="sm">
      <FormattedMessage {...JOB_TURN_LABEL[turn]} />
    </Badge>
  ) : null;
  return (
    <StatusPanelGroup phoneLayout="pills" title={intl.formatMessage(messages.propertiesHeading)}>
      {statusActions.length > 0 ? (
        <StatusPanelControl detail={turnLabel}>
          <WithFailureNotice notice={null} done={statusDone}>
            <JobStatusControl
              statusLabel={statusLabel}
              icon={<StatusIcon status={statusIcon} />}
              actions={statusActions}
              disabled={disabled}
            />
          </WithFailureNotice>
        </StatusPanelControl>
      ) : (
        <StatusPanelRow status={statusIcon} label={statusLabel} detail={statusDone ?? turnLabel} />
      )}
      <FieldRow
        field={assignee}
        icon={<UserIcon aria-hidden className="text-subtle-foreground" />}
        detail={assigneeDetail}
      />
      {startedBy ? (
        <StatusPanelRow
          icon={<PersonAvatar {...startedBy} size="2xs" />}
          label={startedBy.name}
          detail={<FormattedMessage {...messages.startedIt} />}
        />
      ) : null}
      <FieldRow
        field={dueDate}
        icon={<CalendarBlankIcon aria-hidden className="text-subtle-foreground" />}
      />
      <FieldRow field={urgent} icon={URGENT_ICON} />
    </StatusPanelGroup>
  );
}
