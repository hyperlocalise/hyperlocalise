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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useOrgRouter } from "@/lib/navigation/use-org-router";

import { tmImportAttemptsQueryKey } from "../../../_components/tm-import-history";
import { tmImportReviewMessages as messages } from "./tm-import-review.messages";

/**
 * Ends an import before anything is saved. The server also deletes a memory that was made for the
 * import, while nothing else uses it.
 */
export function useTmImportCancel({
  organizationSlug,
  memoryId,
  attemptId,
  failure,
}: {
  organizationSlug: string;
  memoryId: string;
  attemptId: string;
  /** Shows a failure next to the buttons. */
  failure: FailureNoticeState;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const router = useOrgRouter();
  const { client } = useGoSvcClient();

  return useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        return await client.memory.entries.cancelImport(organizationSlug, memoryId, { attemptId });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.cancelFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: ({ memoryDeleted }) => {
      const library = `/org/${organizationSlug}/translation-memories`;
      void queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] });
      if (!memoryDeleted) {
        void queryClient.invalidateQueries({
          queryKey: tmImportAttemptsQueryKey(organizationSlug, memoryId),
        });
      }
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- People go on to another page.
      toast.success(intl.formatMessage(messages.cancelled));
      router.push(memoryDeleted ? library : `${library}/${memoryId}`);
    },
    onError: (error) => failure.show(intl.formatMessage(messages.cancelFailed), error),
  });
}
