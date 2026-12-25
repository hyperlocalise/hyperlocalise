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
import { useId, useState, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  CheckIcon,
  StopCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { CancelledIcon } from "@/components/ui/app-icons";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { JOB_STATUS_KINDS, type JobStatus } from "@/packages/jobs/tracking-jobs/job-status";

import { jobStatusDialogsMessages as messages } from "./job-status-dialogs.messages";

/** A status, and what this kind of job calls it. */
export type JobStatusStep = { status: JobStatus; label: string };

/** The status that a job has now, and the one that it gets. */
export type JobStatusMove = { from: JobStatusStep; to: JobStatusStep };

/** The job that a dialog asks about, with the status it has now and the one it gets. */
export function JobStatusChange({
  name,
  from: currentFrom,
  to: currentTo,
}: JobStatusMove & {
  name: string;
}) {
  // The job changes a moment before the dialog closes, and the question is still about the old one.
  const [{ from, to }] = useState({ from: currentFrom, to: currentTo });
  return (
    <Box display="grid" spacing="1u" padding="1.5u" border="standard" borderRadius="large">
      <Text size="small" weight="medium" breakBehavior="anywhere">
        <bdi>{name}</bdi>
      </Text>
      <Row spacing="1u" alignY="center" wrap="wrap" width="auto">
        <StatusBadge status={JOB_STATUS_KINDS[from.status]}>{from.label}</StatusBadge>
        <ArrowRightIcon aria-hidden className="size-3.5 shrink-0 rtl:rotate-180" />
        <VisuallyHidden>
          <FormattedMessage {...messages.becomes} />
        </VisuallyHidden>
        <StatusBadge status={JOB_STATUS_KINDS[to.status]}>{to.label}</StatusBadge>
      </Row>
    </Box>
  );
}

type JobStatusDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  change: JobStatusMove;
  pending: boolean;
  /** Why it did not work. */
  error?: string;
};

/** A `button` takes the place of the one that was just pressed, so it takes the focus too. */
export type UntranslatedLinkRenderer = (props: {
  kind: "text" | "button";
  children: ReactNode;
}) => ReactNode;

/** What keeps a task from being done, once the server has said so. */
export type MarkDoneBlock = { kind: "untranslated" | "openQueries"; count: number };

/** Asks before a task is marked done, and says what is unfinished. */
export function MarkTaskDoneDialog({
  open,
  onOpenChange,
  name,
  change,
  pending,
  error,
  block,
  canCompleteUntranslated,
  renderUntranslatedLink,
  onMarkDone,
}: JobStatusDialogProps & {
  block: MarkDoneBlock | null;
  /** Reviewers and managers may finish a task whose strings are not all translated. */
  canCompleteUntranslated: boolean;
  /** Links to the editor with only the strings that are not translated. Null when there is none. */
  renderUntranslatedLink: UntranslatedLinkRenderer | null;
  onMarkDone: (block: MarkDoneBlock | null) => void;
}) {
  const untranslated = block?.kind === "untranslated";
  const blocked = untranslated && !canCompleteUntranslated;
  const link = <FormattedMessage {...messages.showUntranslatedStrings} />;
  const warning = untranslated
    ? canCompleteUntranslated
      ? messages.markTaskDoneUntranslatedManager
      : messages.markTaskDoneUntranslated
    : messages.markTaskDoneOpenQueries;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.markTaskDoneTitle} />}
      description={
        <FormattedMessage {...(blocked ? messages.staysOpen : messages.markTaskDoneDescription)} />
      }
      warning={
        block ? (
          <Box display="grid" spacing="0.5u">
            <FormattedMessage {...warning} values={{ count: block.count }} />
            {untranslated && !blocked && renderUntranslatedLink
              ? renderUntranslatedLink({ kind: "text", children: link })
              : null}
          </Box>
        ) : null
      }
      cancelLabel={<FormattedMessage {...messages.keepTaskOpen} />}
      confirmLabel={
        <FormattedMessage
          {...(untranslated
            ? messages.completeTaskAnyway
            : block
              ? messages.markTaskDoneAnyway
              : messages.markTaskDone)}
        />
      }
      icon={CheckIcon}
      pending={pending}
      error={error}
      insteadOfConfirm={
        // Null still leaves the button out. Only undefined brings it back.
        blocked ? (renderUntranslatedLink?.({ kind: "button", children: link }) ?? null) : undefined
      }
      onConfirm={() => onMarkDone(block)}
    >
      {blocked ? null : <JobStatusChange name={name} {...change} />}
    </ConfirmDialog>
  );
}

/** Asks before a job is cancelled, and whether the tasks after it are cancelled too. */
export function CancelJobDialog({
  open,
  onOpenChange,
  name,
  change,
  pending,
  error,
  laterCount: currentLaterCount,
  onCancelJob,
}: JobStatusDialogProps & {
  /** How many unfinished tasks come after it. */
  laterCount: number;
  onCancelJob: (options: { cascade: boolean }) => void;
}) {
  const [wasOpen, setWasOpen] = useState(open);
  const [laterCount, setLaterCount] = useState(currentLaterCount);
  const [cascade, setCascade] = useState(false);
  const laterId = useId();
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      // The later tasks are gone a moment before the dialog closes, so it keeps what it asked.
      setLaterCount(currentLaterCount);
      setCascade(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.cancelJobTitle} />}
      description={<FormattedMessage {...messages.cancelJobDescription} />}
      cancelLabel={<FormattedMessage {...messages.keepJob} />}
      confirmLabel={<FormattedMessage {...(cascade ? messages.cancelAll : messages.cancelJob)} />}
      icon={CancelledIcon}
      destructive
      pending={pending}
      error={error}
      onConfirm={() => onCancelJob({ cascade })}
    >
      <JobStatusChange name={name} {...change} />
      {laterCount > 0 ? (
        <Box display="grid" spacing="0.5u">
          <Row spacing="1u" width="auto">
            <Checkbox
              id={laterId}
              align="text"
              checked={cascade}
              disabled={pending}
              onCheckedChange={(next) => setCascade(next === true)}
            />
            <Label htmlFor={laterId} weight="regular">
              <FormattedMessage {...messages.cancelLater} values={{ count: laterCount }} />
            </Label>
          </Row>
          <Box paddingStart="3u">
            <Text size="xsmall" tone="subtle" aria-live="polite">
              <FormattedMessage
                {...(cascade ? messages.laterCancelled : messages.laterWait)}
                values={{ count: laterCount }}
              />
            </Text>
          </Box>
        </Box>
      ) : null}
    </ConfirmDialog>
  );
}

type JobStatusQuestionProps = Omit<JobStatusDialogProps, "change"> & {
  /** Null while the job loads. */
  change: JobStatusMove | null;
  onConfirm: () => void;
};

/** Asks before a job that is stuck is marked as failed. */
export function MarkJobFailedDialog({
  open,
  onOpenChange,
  name,
  change,
  pending,
  error,
  onConfirm,
}: JobStatusQuestionProps) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.markFailedTitle} />}
      description={<FormattedMessage {...messages.markFailedDescription} />}
      cancelLabel={<FormattedMessage {...messages.keepStatus} />}
      confirmLabel={<FormattedMessage {...messages.markFailedConfirm} />}
      icon={StopCircleIcon}
      destructive
      pending={pending}
      error={error}
      onConfirm={onConfirm}
    >
      {change ? <JobStatusChange name={name} {...change} /> : null}
    </ConfirmDialog>
  );
}

/** Asks before a task that was marked done opens again. */
export function ReopenTaskDialog({
  open,
  onOpenChange,
  name,
  change,
  pending,
  error,
  onConfirm,
}: JobStatusQuestionProps) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.reopenTaskTitle} />}
      description={<FormattedMessage {...messages.reopenTaskDescription} />}
      cancelLabel={<FormattedMessage {...messages.keepStatus} />}
      confirmLabel={<FormattedMessage {...messages.reopenTask} />}
      icon={ArrowCounterClockwiseIcon}
      pending={pending}
      error={error}
      onConfirm={onConfirm}
    >
      {change ? <JobStatusChange name={name} {...change} /> : null}
    </ConfirmDialog>
  );
}
