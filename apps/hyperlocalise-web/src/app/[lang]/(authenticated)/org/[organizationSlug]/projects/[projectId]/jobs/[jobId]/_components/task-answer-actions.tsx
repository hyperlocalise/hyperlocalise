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
import { useId, useState } from "react";
import { CheckIcon, XCircleIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { FailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { taskAnswerMessages as messages } from "./task-answer.messages";

/** The same limit as `maxDeclineReasonLength` in go-svc. */
const MAX_REASON_LENGTH = 500;

/**
 * What the reader may answer to a task: `offered` when it was given to them and they have not
 * answered, `available` when they could claim it, `accepted` when it is theirs and they said yes.
 */
export type TaskAnswerState = "offered" | "available" | "accepted";

/** Accept and Decline on a task's page, and Give back once it is accepted. */
export function TaskAnswerActions({
  organizationSlug,
  jobId,
  state,
  disabled,
  onAnswered,
  failure,
}: {
  organizationSlug: string;
  jobId: string;
  state: TaskAnswerState;
  disabled: boolean;
  /** Runs after either answer, and after a refusal, when the task has changed under the reader. */
  onAnswered: (answer: "accepted" | "declined" | "refused") => Promise<void>;
  /** Shown under the page's buttons, because these ones go away once the task is not theirs. */
  failure: FailureNoticeState;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const reasonHelpId = useId();

  const answer = useMutation({
    onMutate: failure.clear,
    mutationFn: async (next: "accepted" | "declined") => {
      if (next === "accepted") {
        await client.job.accept(organizationSlug, jobId);
      } else {
        const trimmed = reason.trim();
        await client.job.decline(organizationSlug, jobId, trimmed ? { reason: trimmed } : {});
      }
      return next;
    },
    onSuccess: async (next) => {
      setOpen(false);
      setReason("");
      toast.success(
        intl.formatMessage(next === "accepted" ? messages.accepted : messages.declined),
      );
      await onAnswered(next);
    },
    onError: async (error, next) => {
      const gone =
        error instanceof GoSvcClientError && (error.status === 404 || error.status === 409);
      const title = intl.formatMessage(
        next === "accepted" ? messages.acceptFailed : messages.declineFailed,
      );
      if (gone) {
        setOpen(false);
        failure.show(title, intl.formatMessage(messages.noLongerYours));
        await onAnswered("refused");
        return;
      }
      // Declining keeps its dialog open, which says so itself.
      if (next === "accepted") failure.show(title);
    },
  });
  const declineLabel = state === "accepted" ? messages.giveBack : messages.decline;

  return (
    <>
      {state === "offered" ? (
        <Button
          size="sm"
          disabled={disabled || answer.isPending}
          onClick={() => answer.mutate("accepted")}
        >
          <CheckIcon />
          <FormattedMessage {...messages.accept} />
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || answer.isPending}
        onClick={() => setOpen(true)}
      >
        <XCircleIcon />
        <FormattedMessage {...declineLabel} />
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (answer.isPending) return;
          setOpen(next);
          if (!next) answer.reset();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage
                {...(state === "accepted" ? messages.giveBackTitle : messages.declineTitle)}
              />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...messages.declineDescription} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Box display="grid" spacing="1u">
            <Label htmlFor={reasonId}>
              <FormattedMessage {...messages.reasonLabel} />
            </Label>
            <Textarea
              id={reasonId}
              value={reason}
              rows={3}
              maxLength={MAX_REASON_LENGTH}
              aria-describedby={reasonHelpId}
              disabled={answer.isPending}
              onChange={(event) => setReason(event.target.value)}
            />
            <Text id={reasonHelpId} size="xsmall" tone="subtle">
              <FormattedMessage {...messages.reasonHelp} />
            </Text>
          </Box>
          {answer.isError && answer.variables === "declined" ? (
            <FailureNotice title={intl.formatMessage(messages.declineFailed)} />
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={answer.isPending}>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <Button
              pending={answer.isPending}
              pendingLabel={<FormattedMessage {...messages.declining} />}
              onClick={() => answer.mutate("declined")}
            >
              <XCircleIcon data-icon="inline-start" />
              <FormattedMessage {...declineLabel} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
