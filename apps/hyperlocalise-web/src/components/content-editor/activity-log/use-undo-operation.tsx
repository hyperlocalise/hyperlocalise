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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl, type IntlShape } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { useSelectionResult } from "@/components/ui/selection-result";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { undoTranslationsMessages } from "@/packages/jobs/completing-jobs/undo-translations-dialog.messages";
import {
  undoSelectionResult,
  UndoResultNotice,
} from "@/packages/strings/undoing-changes/undo-result-notice";

import { refreshChangedTranslations } from "./refresh-changed-translations";
import { undoOperationMessages as messages } from "./undo-operation.messages";

function failureReason(error: unknown, intl: IntlShape) {
  if (!(error instanceof GoSvcClientError)) return undefined;
  if (error.code === "cat_operation_too_large") return intl.formatMessage(messages.tooLarge);
  if (error.code === "job_active") return intl.formatMessage(undoTranslationsMessages.jobActive);
  return undefined;
}

/** Undoes everything a job, an import or a change to many strings wrote, and says what it did. */
export function useUndoOperation({
  client,
  organizationSlug,
  projectId,
  onSettled,
}: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  /** Reads again what else shows the change. */
  onSettled?: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const done = useSelectionResult();
  const clear = () => {
    done.clear();
    failure.clear();
  };

  const undo = useMutation({
    onMutate: clear,
    mutationFn: async (operationId: string) => {
      const result = await client.cat.undoOperation(organizationSlug, projectId, operationId);
      return {
        restoredCount: result.restoredCount,
        skippedCount:
          result.skippedChangedCount + result.skippedLockedCount + result.skippedSourceReviewCount,
        skippedStrings: result.skippedStrings ?? [],
      };
    },
    onSuccess: (result) => done.show(undoSelectionResult(intl, result)),
    onError: (error) =>
      failure.show(intl.formatMessage(messages.failed), failureReason(error, intl)),
    onSettled: () =>
      Promise.all([
        refreshChangedTranslations(queryClient, { organizationSlug, projectId }),
        onSettled?.(),
      ]),
  });

  return {
    undo: undo.mutate,
    /** The operation that was undone last, for the row its `notice` belongs to. */
    operationId: undo.variables,
    isPending: undo.isPending,
    clear,
    notice:
      done.shown && undo.data ? (
        <UndoResultNotice
          result={done.shown}
          skippedStrings={undo.data.skippedStrings}
          skippedCount={undo.data.skippedCount}
          onDismiss={done.clear}
        />
      ) : (
        failure.notice
      ),
  };
}
