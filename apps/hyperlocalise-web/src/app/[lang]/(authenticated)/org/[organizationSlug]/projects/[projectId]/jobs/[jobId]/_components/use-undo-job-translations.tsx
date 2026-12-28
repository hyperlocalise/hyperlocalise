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
import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { segmentRevisionsQueryKeyRoot } from "@/components/content-editor/activity-log/content-editor-segment-revisions-query-key";
import { syncContentEditorQueuesAfterChange } from "@/components/content-editor/project-file/queue-sync/content-editor-queue-sync";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { OperationProgress } from "@/components/ui/operation-progress";
import {
  SelectionResultNotice,
  useSelectionResult,
  type SelectionResult,
} from "@/components/ui/selection-result";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { GoSvcUndoneTranslations } from "@/lib/go-svc/go-svc-job-api";
import { OPERATION_STATUS_UNKNOWN } from "@/lib/go-svc/go-svc-operation";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { UndoTranslationsDialog } from "@/packages/jobs/completing-jobs/undo-translations-dialog";
import { undoTranslationsMessages as messages } from "@/packages/jobs/completing-jobs/undo-translations-dialog.messages";

import { jobUndoQueryKey } from "./use-undo-job";

const REFUSALS = {
  [OPERATION_STATUS_UNKNOWN]: messages.statusUnknown,
  job_active: messages.jobActive,
  nothing_to_undo: messages.nothingToUndo,
  protected_branch: messages.protectedBranch,
};

function failureReason(error: unknown, intl: IntlShape) {
  const code = error instanceof GoSvcClientError ? error.code : undefined;
  const known = code && code in REFUSALS ? REFUSALS[code as keyof typeof REFUSALS] : undefined;
  return intl.formatMessage(known ?? messages.failedPartly);
}

function undoResult(counts: GoSvcUndoneTranslations, intl: IntlShape): SelectionResult {
  const reasons = [
    { message: messages.keptChanged, count: counts.skippedChangedCount },
    { message: messages.keptLocked, count: counts.skippedLockedCount },
    { message: messages.keptSourceReview, count: counts.skippedSourceReviewCount },
  ]
    .filter(({ count }) => count > 0)
    .map(({ message, count }) => intl.formatMessage(message, { count }));
  return {
    title:
      counts.restoredCount > 0
        ? intl.formatMessage(messages.undone, { count: counts.restoredCount })
        : intl.formatMessage(messages.noneUndone),
    reasons,
  };
}

/**
 * Undoes the translations that a job saved. `ask` opens the question. go-svc does the work outside
 * the request, so the page only follows it, and `notice` says how it goes.
 */
export function useUndoJobTranslations({
  organizationSlug,
  projectId,
  jobId,
  locales,
  onStart,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  locales: readonly string[];
  /** Called when an undo starts, to clear what the page says about earlier actions. */
  onStart: () => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const failure = useFailureNotice();
  const result = useSelectionResult();
  // Leaving the page stops the waiting, not the undo.
  const waiting = useRef<AbortController | null>(null);
  useEffect(() => () => waiting.current?.abort(), []);

  const undo = useMutation({
    onMutate: () => {
      onStart();
      failure.clear();
      result.clear();
    },
    mutationFn: (options: { targetLocale?: string }) => {
      waiting.current = new AbortController();
      const { signal } = waiting.current;
      return client.job.undoTranslationsAndWait(organizationSlug, jobId, options, { signal });
    },
    onSuccess: (counts) => result.show(undoResult(counts, intl)),
    onError: (error) => {
      if (waiting.current?.signal.aborted) return;
      failure.show(intl.formatMessage(messages.failed), failureReason(error, intl));
    },
    // Also after a failure, because a part may be back.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: segmentRevisionsQueryKeyRoot(organizationSlug, projectId),
        }),
        syncContentEditorQueuesAfterChange(queryClient, { organizationSlug, projectId }),
        // The job's history shows the undo, and its own Undo has less left to put back.
        queryClient.invalidateQueries({ queryKey: ["job-events", organizationSlug, jobId] }),
        queryClient.invalidateQueries({
          queryKey: jobUndoQueryKey(organizationSlug, projectId, jobId),
        }),
      ]),
  });

  return {
    ask: () => setAsking(true),
    isPending: undo.isPending,
    dialog: (
      <UndoTranslationsDialog
        open={asking}
        onOpenChange={setAsking}
        locales={locales}
        onUndo={(options) => {
          setAsking(false);
          undo.mutate(options);
        }}
      />
    ),
    notice: undo.isPending ? (
      <OperationProgress
        label={<FormattedMessage {...messages.undoing} />}
        slowHint={<FormattedMessage {...messages.undoingSlow} />}
      />
    ) : result.shown ? (
      <SelectionResultNotice result={result.shown} onDismiss={result.clear} />
    ) : (
      failure.notice
    ),
  };
}
