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

import type { DoneMarkState } from "@/components/ui/done-mark";
import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { projectDueDateMessages as messages } from "@/packages/projects/tracking-projects/project-due-date.messages";
import { nativeProjectsQueryKey } from "../../_components/projects-page-queries";
import { translationProjectQueryKey } from "./project-page-shell";

/** Saves when the whole project is due. Open jobs due on its old date move along on the server. */
export function useSaveProjectDueDate(
  organizationSlug: string,
  projectId: string,
  failure: FailureNoticeState,
  done: DoneMarkState,
) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  return useMutation({
    onMutate: failure.clear,
    mutationFn: async (dueAt: string | null) => {
      try {
        return await client.project.update(organizationSlug, projectId, { dueAt });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (body, dueAt) => {
      void queryClient.invalidateQueries({ queryKey: nativeProjectsQueryKey(organizationSlug) });
      if (body.movedJobCount) {
        void queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      }
      await queryClient.invalidateQueries({
        queryKey: translationProjectQueryKey(organizationSlug, projectId),
      });
      done.show(
        dueAt
          ? intl.formatMessage(messages.saved, { count: body.movedJobCount ?? 0 })
          : intl.formatMessage(messages.removed),
      );
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });
}
