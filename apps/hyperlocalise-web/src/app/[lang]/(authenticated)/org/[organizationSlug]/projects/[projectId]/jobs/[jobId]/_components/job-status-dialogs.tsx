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
import { useId, useState } from "react";
import { ArrowRightIcon, CheckIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import { CancelledIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { JOB_STATUS_KINDS } from "@/packages/tracking-jobs/job-status";

import {
  getJobDisplayStatusMessage,
  type JobStatusDisplayInput,
} from "../../../../../jobs/_components/jobs-page-view.messages";

import { jobStatusDialogsMessages as messages } from "./job-status-dialogs.messages";
import { nativeJobDetailContentMessages } from "./native-job-detail-content.messages";

/** The job that a dialog asks about, with the status it has now and the one it gets. */
export function JobStatusChange({
  name,
  job: currentJob,
  to,
}: {
  name: string;
  job: JobStatusDisplayInput;
  to: JobStatusDisplayInput["status"];
}) {
  const intl = useIntl();
  // The job changes a moment before the dialog closes, and the question is still about the old one.
  const [job] = useState(currentJob);
  const next = { ...job, status: to };
  return (
    <Box display="grid" spacing="1u" padding="1.5u" border="standard" borderRadius="large">
      <Text size="small" weight="medium" breakBehavior="anywhere">
        <bdi>{name}</bdi>
      </Text>
      <Row spacing="1u" alignY="center" wrap="wrap" width="auto">
        <StatusBadge status={JOB_STATUS_KINDS[job.status]}>
          {intl.formatMessage(getJobDisplayStatusMessage(job))}
        </StatusBadge>
        <ArrowRightIcon aria-hidden className="size-3.5 shrink-0 rtl:rotate-180" />
        <VisuallyHidden>
          <FormattedMessage {...messages.becomes} />
        </VisuallyHidden>
        <StatusBadge status={JOB_STATUS_KINDS[to]}>
          {intl.formatMessage(getJobDisplayStatusMessage(next))}
        </StatusBadge>
      </Row>
    </Box>
  );
}

type JobStatusDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  job: JobStatusDisplayInput;
  pending: boolean;
  /** Why it did not work. */
  error?: string;
};

/** What keeps a task from being done, once the server has said so. */
export type MarkDoneBlock = { kind: "untranslated" | "openQueries"; count: number };

/** Asks before a task is marked done, and says what is unfinished. */
export function MarkTaskDoneDialog({
  open,
  onOpenChange,
  name,
  job,
  pending,
  error,
  block,
  canCompleteUntranslated,
  untranslatedHref,
  onMarkDone,
}: JobStatusDialogProps & {
  block: MarkDoneBlock | null;
  /** Reviewers and managers may finish a task whose strings are not all translated. */
  canCompleteUntranslated: boolean;
  /** The editor with only the strings that are not translated. */
  untranslatedHref: string | null;
  onMarkDone: (block: MarkDoneBlock | null) => void;
}) {
  const untranslated = block?.kind === "untranslated";
  const blocked = untranslated && !canCompleteUntranslated;
  const link = <FormattedMessage {...nativeJobDetailContentMessages.showUntranslatedStrings} />;
  const warning = untranslated
    ? canCompleteUntranslated
      ? nativeJobDetailContentMessages.markTaskDoneUntranslatedManager
      : nativeJobDetailContentMessages.markTaskDoneUntranslated
    : nativeJobDetailContentMessages.markTaskDoneOpenQueries;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...nativeJobDetailContentMessages.markTaskDoneTitle} />}
      description={
        <FormattedMessage
          {...(blocked
            ? messages.staysOpen
            : nativeJobDetailContentMessages.markTaskDoneDescription)}
        />
      }
      warning={
        block ? (
          <Box display="grid" spacing="0.5u">
            <FormattedMessage {...warning} values={{ count: block.count }} />
            {untranslated && !blocked && untranslatedHref ? (
              <Link
                href={untranslatedHref}
                className="w-fit font-medium underline underline-offset-4"
              >
                {link}
              </Link>
            ) : null}
          </Box>
        ) : null
      }
      cancelLabel={<FormattedMessage {...nativeJobDetailContentMessages.keepTaskOpen} />}
      confirmLabel={
        <FormattedMessage
          {...(untranslated
            ? nativeJobDetailContentMessages.completeTaskAnyway
            : block
              ? nativeJobDetailContentMessages.markTaskDoneAnyway
              : nativeJobDetailContentMessages.markTaskDone)}
        />
      }
      icon={CheckIcon}
      pending={pending}
      error={error}
      insteadOfConfirm={
        blocked
          ? untranslatedHref && (
              // It takes the place of the button that was just pressed, so it takes the focus too.
              <Button autoFocus render={<Link href={untranslatedHref} />}>
                {link}
              </Button>
            )
          : undefined
      }
      onConfirm={() => onMarkDone(block)}
    >
      {blocked ? null : <JobStatusChange name={name} job={job} to="succeeded" />}
    </ConfirmDialog>
  );
}

/** Asks before a job is cancelled, and whether the tasks after it are cancelled too. */
export function CancelJobDialog({
  open,
  onOpenChange,
  name,
  job,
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
      title={<FormattedMessage {...nativeJobDetailContentMessages.cancelJobTitle} />}
      description={<FormattedMessage {...nativeJobDetailContentMessages.cancelJobDescription} />}
      cancelLabel={<FormattedMessage {...nativeJobDetailContentMessages.keepJob} />}
      confirmLabel={
        <FormattedMessage
          {...(cascade ? messages.cancelAll : nativeJobDetailContentMessages.cancelJob)}
        />
      }
      icon={CancelledIcon}
      destructive
      pending={pending}
      error={error}
      onConfirm={() => onCancelJob({ cascade })}
    >
      <JobStatusChange name={name} job={job} to="cancelled" />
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
