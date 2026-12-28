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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { issueWatchControlMessages as messages } from "@/packages/queries/answering-queries/issue-watch-control.messages";
import type { IssueDetailIssue } from "@/packages/queries/answering-queries/issue-detail";
import { issueDetailQueryKey } from "./use-issue-detail-query";
import { issueSubscribersQueryKey } from "./use-issue-subscribers-query";

export function useIssueSubscriptionMutations({
  organizationSlug,
  projectId,
  issueId,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const detailKey = issueDetailQueryKey(organizationSlug, projectId, issueId);
  const subscribersKey = issueSubscribersQueryKey(organizationSlug, projectId, issueId);

  const setWatching = (isWatching: boolean) => {
    queryClient.setQueryData<IssueDetailIssue>(detailKey, (current) =>
      current ? { ...current, isWatching } : current,
    );
  };

  const watch = useMutation({
    mutationFn: async () => {
      try {
        await goSvcClient.issueSheet.watch(organizationSlug, projectId, issueId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't watch the issue"), { cause: error });
      }
    },
    onMutate: () => {
      failure.clear();
      setWatching(true);
    },
    onError: () => {
      setWatching(false);
      failure.show(intl.formatMessage(messages.watchError));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: detailKey });
      void queryClient.invalidateQueries({ queryKey: subscribersKey });
    },
  });

  const unwatch = useMutation({
    mutationFn: async () => {
      try {
        await goSvcClient.issueSheet.unwatch(organizationSlug, projectId, issueId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't unwatch the issue"), { cause: error });
      }
    },
    onMutate: () => {
      failure.clear();
      setWatching(false);
    },
    onError: () => {
      setWatching(true);
      failure.show(intl.formatMessage(messages.watchError));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: detailKey });
      void queryClient.invalidateQueries({ queryKey: subscribersKey });
    },
  });

  return {
    watch,
    unwatch,
    isPending: watch.isPending || unwatch.isPending,
    failureNotice: failure.notice,
  };
}
