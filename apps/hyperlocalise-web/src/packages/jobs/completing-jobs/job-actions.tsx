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
import type { ReactElement, ReactNode } from "react";
import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowUUpLeftIcon,
  CheckCircleIcon,
  DotsThreeIcon,
  HandGrabbingIcon,
  ListBulletsIcon,
  StopCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { CancelledIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { PageActions } from "@/components/ui/page-actions";
import { useIsPhone } from "@/components/ui/use-is-phone";

import { jobActionsMessages as messages } from "./job-actions.messages";
import type { JobStatusAction } from "./job-status-control";
import { jobStatusDialogsMessages } from "./job-status-dialogs.messages";

/** The ways to change a job's status. Leave out what the reader may not do. */
export type JobStatusChanges = {
  onMarkDone?: () => void;
  onReopen?: () => void;
  onRetry?: () => void;
  onCancel?: () => void;
  onMarkFailed?: () => void;
};

/** The same changes as a list, for the menu on the status itself. */
export function jobStatusActions({
  onMarkDone,
  onReopen,
  onRetry,
  onCancel,
  onMarkFailed,
}: JobStatusChanges): JobStatusAction[] {
  const actions: JobStatusAction[] = [];
  if (onMarkDone) {
    actions.push({
      id: "mark-done",
      icon: CheckCircleIcon,
      label: <FormattedMessage {...jobStatusDialogsMessages.markTaskDone} />,
      onSelect: onMarkDone,
    });
  }
  if (onReopen) {
    actions.push({
      id: "reopen",
      icon: ArrowCounterClockwiseIcon,
      label: <FormattedMessage {...jobStatusDialogsMessages.reopenTask} />,
      onSelect: onReopen,
    });
  }
  if (onRetry) {
    actions.push({
      id: "retry",
      icon: ArrowClockwiseIcon,
      label: <FormattedMessage {...messages.retryJob} />,
      onSelect: onRetry,
    });
  }
  if (onCancel) {
    actions.push({
      id: "cancel",
      icon: CancelledIcon,
      label: <FormattedMessage {...jobStatusDialogsMessages.cancelJob} />,
      onSelect: onCancel,
    });
  }
  if (onMarkFailed) {
    actions.push({
      id: "mark-failed",
      icon: StopCircleIcon,
      label: <FormattedMessage {...messages.markAsFailed} />,
      destructive: true,
      onSelect: onMarkFailed,
    });
  }
  return actions;
}

/** Runs a job again. It stands in the page's header, or in the notice that says why it failed. */
export function RetryJobButton({
  prominent = false,
  pending = false,
  disabled = false,
  languageCount = 0,
  onRetry,
}: {
  /** The one filled button of the page, as on a failed job. */
  prominent?: boolean;
  pending?: boolean;
  disabled?: boolean;
  /** How many languages it retries, when that is not the whole job. */
  languageCount?: number;
  onRetry: () => void;
}) {
  return (
    <Button
      size="sm"
      variant={prominent ? "default" : "outline"}
      pending={pending}
      pendingLabel={<FormattedMessage {...messages.retrying} />}
      disabled={disabled}
      onClick={onRetry}
    >
      <ArrowClockwiseIcon data-icon="inline-start" />
      {languageCount > 0 ? (
        <FormattedMessage {...messages.retryLanguages} values={{ count: languageCount }} />
      ) : (
        <FormattedMessage {...messages.retryJob} />
      )}
    </Button>
  );
}

/**
 * The buttons at the top of a job's page. Each one shows when it is given something to do.
 * Cancelling, undoing and marking as failed are rare, so they sit in the menu at the end.
 */
export function JobActions({
  external,
  answer,
  retry,
  editorLink,
  editorIsSecondary = false,
  disabled = false,
  onAct,
  onClaim,
  onRelease,
  onMarkDone,
  onReopen,
  onCancel,
  onUndoTranslations,
  onMarkFailed,
}: Omit<JobStatusChanges, "onRetry"> & {
  /** The job in the TMS that it came from. */
  external?: { url: string; providerName: string | null };
  /** The buttons to accept or decline a task (`TaskAnswerActions`). */
  answer?: ReactNode;
  /** A `RetryJobButton`, unless it stands elsewhere on the page. */
  retry?: ReactNode;
  /** A link to the editor without its words, such as `<Link href="…" />`. */
  editorLink?: ReactElement;
  /** Another button matters more now, so the editor's isn't the filled one. */
  editorIsSecondary?: boolean;
  /** One of the actions is running. */
  disabled?: boolean;
  /** Called before any of these actions, to know that it came from here. */
  onAct?: () => void;
  onClaim?: () => void;
  onRelease?: () => void;
  /** Asks before the translations that the job saved are undone. */
  onUndoTranslations?: () => void;
}) {
  const intl = useIntl();
  const isPhone = useIsPhone();

  const release = onRelease ? (
    <Button size="sm" variant="outline" disabled={disabled} onClick={onRelease}>
      <ArrowUUpLeftIcon />
      <FormattedMessage {...messages.releaseTask} />
    </Button>
  ) : null;
  const claim = onClaim ? (
    <Button size="sm" variant="default" disabled={disabled} onClick={onClaim}>
      <HandGrabbingIcon />
      <FormattedMessage {...messages.claimTask} />
    </Button>
  ) : null;
  const editor = editorLink ? (
    <Button size="sm" variant={editorIsSecondary ? "outline" : "default"} render={editorLink}>
      <ListBulletsIcon />
      <FormattedMessage {...messages.openEditor} />
    </Button>
  ) : null;
  const menu =
    onCancel || onUndoTranslations || onMarkFailed ? (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={disabled}
              aria-label={intl.formatMessage(messages.moreActions)}
            />
          }
        >
          <DotsThreeIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {onCancel ? (
            <DropdownMenuItem onClick={onCancel}>
              <CancelledIcon />
              <FormattedMessage {...jobStatusDialogsMessages.cancelJob} />
            </DropdownMenuItem>
          ) : null}
          {onUndoTranslations ? (
            <DropdownMenuItem onClick={onUndoTranslations}>
              <ArrowUUpLeftIcon />
              <FormattedMessage {...messages.undoTranslations} />
            </DropdownMenuItem>
          ) : null}
          {onMarkFailed ? (
            <DropdownMenuItem variant="destructive" onClick={onMarkFailed}>
              <StopCircleIcon />
              <FormattedMessage {...messages.markAsFailed} />
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  return (
    // The main button is the last one in the bar of a phone.
    <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u" onClickCapture={onAct}>
      {external ? (
        <Button
          render={
            <a href={external.url} target="_blank" rel="noreferrer noopener">
              <ArrowSquareOutIcon />
              <FormattedMessage
                {...messages.openInProvider}
                values={{ providerKind: external.providerName }}
              />
            </a>
          }
          size="sm"
          variant="outline"
        />
      ) : null}
      {release}
      <PageActions>
        {isPhone ? (
          <>
            {menu}
            {editorIsSecondary ? editor : null}
          </>
        ) : (
          claim
        )}
        {answer}
        {onMarkDone ? (
          <Button size="sm" variant="outline" disabled={disabled} onClick={onMarkDone}>
            <CheckCircleIcon />
            <FormattedMessage {...jobStatusDialogsMessages.markTaskDone} />
          </Button>
        ) : null}
        {onReopen ? (
          <Button size="sm" variant="outline" disabled={disabled} onClick={onReopen}>
            <ArrowCounterClockwiseIcon />
            <FormattedMessage {...jobStatusDialogsMessages.reopenTask} />
          </Button>
        ) : null}
        {isPhone ? null : editor}
        {retry}
        {isPhone ? (
          <>
            {claim}
            {editorIsSecondary ? null : editor}
          </>
        ) : (
          menu
        )}
      </PageActions>
    </Box>
  );
}
