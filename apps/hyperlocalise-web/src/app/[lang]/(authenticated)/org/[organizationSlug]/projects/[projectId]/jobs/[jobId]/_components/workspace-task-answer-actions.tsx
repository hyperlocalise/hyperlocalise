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
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  TaskAnswerActions,
  type TaskAnswerState,
} from "@/packages/jobs/completing-jobs/task-answer-actions";
import { taskAnswerMessages as messages } from "@/packages/jobs/completing-jobs/task-answer.messages";

/** Accept, Decline and Give back, saved to the task. */
export function WorkspaceTaskAnswerActions({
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

  return (
    <TaskAnswerActions
      state={state}
      disabled={disabled}
      pending={answer.isPending}
      onAccept={() => answer.mutate("accepted")}
      declining={open}
      onDecliningChange={(next) => {
        setOpen(next);
        if (!next) answer.reset();
      }}
      reason={reason}
      onReasonChange={setReason}
      declineFailed={answer.isError && answer.variables === "declined"}
      onDecline={() => answer.mutate("declined")}
    />
  );
}
