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
import { useRef } from "react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import {
  QueryEditRefused,
  queryChange,
  sendQueryEdit,
  whenOnline,
} from "@/lib/harmonia/query-edits";

import { issueDetailPanelMessages as messages } from "@/packages/queries/answering-queries/issue-detail-panel.messages";
import {
  type IssueDetailIssue,
  isIssueDetailIssue,
} from "@/packages/queries/answering-queries/issue-detail";
import {
  patchIssueSheetListCacheForAssignee,
  patchOrganizationIssueListCaches,
} from "./patch-organization-issue-list-caches";
import { issueDetailQueryKey } from "./use-issue-detail-query";
import { issueFeedQueryKey } from "./use-issue-feed";

/** The changes that the query's activity shows. */
const FIELDS_IN_FEED = ["assigneeUserId", "status", "issueType", "priority"];

function isAbortError(error: unknown) {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

function trackAbortController(controllers: Set<AbortController>, controller: AbortController) {
  controllers.add(controller);
  controller.signal.addEventListener(
    "abort",
    () => {
      controllers.delete(controller);
    },
    { once: true },
  );
}

function releaseAbortController(controllers: Set<AbortController>, controller: AbortController) {
  controllers.delete(controller);
}

/** Merge only the PATCH body into cache so a slower concurrent response cannot revert other fields. */
function mergeIssuePatch(
  current: IssueDetailIssue | undefined,
  patch: Record<string, unknown>,
  fallback: IssueDetailIssue,
): IssueDetailIssue {
  if (!current) {
    return fallback;
  }
  const mergedEntries = Object.entries(patch).filter(([key]) => Object.hasOwn(current, key));
  return {
    ...current,
    ...Object.fromEntries(mergedEntries),
  };
}

export function useIssueDetailMutations({
  organizationSlug,
  projectId,
  issueId,
  actorUserId,
  memberName,
  isTextColumn,
  onSaved,
  onSaveStarted,
  onSaveFailed,
  onRefused,
  onDeleted,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
  actorUserId?: string;
  /** A member's name, to show a new assignee before the server has them. */
  memberName?: (userId: string) => string | undefined;
  /** Whether people write text in a column, which must not be lost when it is refused. */
  isTextColumn?: (columnKey: string) => boolean;
  /** `field` is the first one of the change, as for `onSaveFailed`. */
  onSaved?: (field: string) => void;
  onSaveStarted?: () => void;
  /** `field` is the first one of the change: a key of the query, or of one of its columns. */
  onSaveFailed?: (field: string, error: Error) => void;
  /** Live sync showed a change as saved, and the server refused it: put its text back. */
  onRefused?: (change: {
    fields?: Record<string, unknown>;
    values?: Record<string, unknown>;
  }) => void;
  onDeleted?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const reads = useHarmoniaReads();
  const requestFailed = intl.formatMessage(messages.updateFailed);
  const deleteFailed = intl.formatMessage(messages.deleteFailed);
  const updateAbortControllersRef = useRef<Set<AbortController>>(new Set());
  const setValueAbortControllersRef = useRef<Set<AbortController>>(new Set());

  const invalidate = async (body: Record<string, unknown>) => {
    const tasks = [
      queryClient.invalidateQueries({
        queryKey: issueDetailQueryKey(organizationSlug, projectId, issueId),
      }),
      queryClient.invalidateQueries({ queryKey: ["issue-sheet", organizationSlug, projectId] }),
      queryClient.invalidateQueries({ queryKey: ["organization-issues", organizationSlug] }),
    ];
    if (FIELDS_IN_FEED.some((field) => Object.hasOwn(body, field))) {
      // The page may be open under the query's identifier, but its activity loads under the ID.
      const issue = queryClient.getQueryData<IssueDetailIssue>(
        issueDetailQueryKey(organizationSlug, projectId, issueId),
      );
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: issueFeedQueryKey(organizationSlug, projectId, issue?.id ?? issueId),
        }),
      );
    }
    await Promise.all(tasks);
    onSaved?.(Object.keys(body)[0] ?? "");
  };

  const patchListCachesForAssignee = (issue: IssueDetailIssue) => {
    if (actorUserId) {
      patchOrganizationIssueListCaches(queryClient, {
        organizationSlug,
        issueId: issue.id,
        assigneeUserId: issue.assigneeUserId,
        assignee: issue.assignee,
        actorUserId,
      });
    }

    patchIssueSheetListCacheForAssignee(queryClient, {
      organizationSlug,
      projectId,
      issueId: issue.id,
      assigneeUserId: issue.assigneeUserId,
      assignee: issue.assignee,
    });
  };

  const isShownAsConflict = async (error: Error) => {
    if (error instanceof QueryEditRefused) return error.isConflict;
    const { cause } = error;
    if (!(cause instanceof GoSvcClientError) || cause.code !== "query_text_changed") return false;
    try {
      const queryKey = issueDetailQueryKey(organizationSlug, projectId, issueId);
      await queryClient.refetchQueries({ queryKey }, { throwOnError: true });
      return true;
    } catch {
      return false;
    }
  };

  // Comes much later, once the connection is back.
  const showRefusedLater = (error: Error) => void toast.error(error.message);

  const updateIssue = useMutation({
    // Without this a change made offline would wait in the page, and be lost with it.
    networkMode: reads ? "always" : "online",
    onMutate: () => onSaveStarted?.(),
    mutationFn: async (patch: Record<string, unknown>) => {
      // The page may be open under the query's identifier.
      const current = queryClient.getQueryData<IssueDetailIssue>(
        issueDetailQueryKey(organizationSlug, projectId, issueId),
      );
      const intent = current && queryChange(current.id, patch);
      if (intent && reads?.canEditQueries(projectId)) {
        const { assigneeUserId } = patch;
        const assignee =
          typeof assigneeUserId === "string" ? memberName?.(assigneeUserId) : undefined;
        await sendQueryEdit(reads, projectId, intent, showRefusedLater, { assigneeName: assignee });
        return {
          issue: {
            ...current,
            ...patch,
            ...(assigneeUserId === undefined ? {} : { assignee: assignee ?? null }),
          },
        };
      }
      await whenOnline();
      const controller = new AbortController();
      trackAbortController(updateAbortControllersRef.current, controller);
      try {
        const payload = await goSvcClient.issueSheet.update(
          organizationSlug,
          projectId,
          issueId,
          patch,
          { signal: controller.signal },
        );
        if (!isIssueDetailIssue(payload.issue)) {
          throw new Error(requestFailed);
        }
        return { issue: payload.issue };
      } catch (error) {
        if (isAbortError(error)) {
          throw error;
        }
        throw new Error(goSvcErrorMessage(error, requestFailed), { cause: error });
      } finally {
        releaseAbortController(updateAbortControllersRef.current, controller);
      }
    },
    onSuccess: async (result, patch) => {
      queryClient.setQueryData(
        issueDetailQueryKey(organizationSlug, projectId, issueId),
        (current: IssueDetailIssue | undefined) =>
          mergeIssuePatch(
            current,
            Object.hasOwn(patch, "assigneeUserId")
              ? { ...patch, assignee: result.issue.assignee }
              : patch,
            result.issue,
          ),
      );
      if (Object.hasOwn(patch, "assigneeUserId")) {
        patchListCachesForAssignee(result.issue);
      }
      await invalidate(patch);
    },
    onError: async (error, patch) => {
      if (isAbortError(error)) {
        return;
      }
      if (error instanceof QueryEditRefused) onRefused?.({ fields: patch });
      // The page shows the two texts to choose from, once it has the other one.
      if (await isShownAsConflict(error)) return;
      onSaveFailed?.(Object.keys(patch)[0] ?? "", error);
    },
  });

  const setValue = useMutation({
    networkMode: reads ? "always" : "online",
    onMutate: () => onSaveStarted?.(),
    mutationFn: async ({ columnKey, value }: { columnKey: string; value: unknown }) => {
      const current = queryClient.getQueryData<IssueDetailIssue>(
        issueDetailQueryKey(organizationSlug, projectId, issueId),
      );
      if (current && reads?.canEditQueries(projectId)) {
        const change = { queryId: current.id, columnKey, value: JSON.stringify(value ?? null) };
        await sendQueryEdit(
          reads,
          projectId,
          { case: "setQueryValue", value: change },
          showRefusedLater,
          typeof value === "string" && isTextColumn?.(columnKey) ? { valueText: value } : {},
        );
        return;
      }
      await whenOnline();
      const controller = new AbortController();
      trackAbortController(setValueAbortControllersRef.current, controller);
      try {
        await goSvcClient.issueSheet.setValue(
          organizationSlug,
          projectId,
          issueId,
          { columnKey, value },
          { signal: controller.signal },
        );
      } catch (error) {
        if (isAbortError(error)) {
          throw error;
        }
        throw new Error(goSvcErrorMessage(error, requestFailed), { cause: error });
      } finally {
        releaseAbortController(setValueAbortControllersRef.current, controller);
      }
    },
    onSuccess: (_result, { columnKey, value }) => invalidate({ [columnKey]: value }),
    onError: (error, { columnKey, value }) => {
      if (isAbortError(error)) {
        return;
      }
      if (error instanceof QueryEditRefused) onRefused?.({ values: { [columnKey]: value } });
      onSaveFailed?.(columnKey, error);
    },
  });

  const deleteIssue = useMutation({
    mutationFn: async () => {
      try {
        await goSvcClient.issueSheet.delete(organizationSlug, projectId, issueId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, deleteFailed));
      }
    },
    onSuccess: async () => {
      queryClient.removeQueries({
        queryKey: issueDetailQueryKey(organizationSlug, projectId, issueId),
      });
      queryClient.removeQueries({
        queryKey: ["organization-issue", organizationSlug, issueId],
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["issue-sheet", organizationSlug, projectId] }),
        queryClient.invalidateQueries({ queryKey: ["organization-issues", organizationSlug] }),
        queryClient.invalidateQueries({ queryKey: ["issue-notifications", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: ["issue-notifications-unread-count", organizationSlug],
        }),
        queryClient.invalidateQueries({ queryKey: ["issue-notification", organizationSlug] }),
      ]);
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
      toast.success(intl.formatMessage(messages.deleted));
      onDeleted?.();
    },
  });

  const cancelPending = () => {
    for (const controller of updateAbortControllersRef.current) {
      controller.abort();
    }
    for (const controller of setValueAbortControllersRef.current) {
      controller.abort();
    }
    updateAbortControllersRef.current.clear();
    setValueAbortControllersRef.current.clear();
    updateIssue.reset();
    setValue.reset();
  };

  return { updateIssue, setValue, deleteIssue, cancelPending };
}
