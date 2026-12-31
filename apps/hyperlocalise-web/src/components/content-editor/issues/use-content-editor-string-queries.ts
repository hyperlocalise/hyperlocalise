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
import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { contentEditorFileCountsQueryKeyRoot } from "@/components/content-editor/file-progress/content-editor-file-counts";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { withSyncedFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQueryList } from "@/lib/harmonia/use-synced-queries";
import { isOpenIssueStatus } from "@/packages/content-editor/filtering-strings/queue-filter";
import { contentEditorEditorIssuesSectionMessages as messages } from "@/packages/content-editor/linking-queries/queries-panel.messages";
import type { IssueGroupedListItem } from "@/packages/queries/tracking-queries/issue-grouped-list";

type ContentEditorIssueSheetIssue = {
  id: string;
  identifier: string;
  title: string;
  status: string;
  targetLocale: string | null;
  key: string | null;
  assignee: string | null;
  assigneeUserId: string | null;
  updatedAt: string;
  values?: Record<string, unknown>;
};

/** Maximum accepted by the issue sheet list endpoint. */
const SEGMENT_ISSUE_PAGE_SIZE = 100;
/** Bounds the paging loop; one string in one locale never gets close to this. */
const SEGMENT_ISSUE_MAX_PAGES = 5;

function cellString(value: unknown) {
  if (value == null) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value) ?? "";
}

/** The queries of one string in one language, and those for all its languages, read once for its panel, its badge and its dialog. */
export function useContentEditorStringQueries({
  organizationSlug,
  projectId,
  translationKeyId,
  targetLocale,
  isListed = false,
}: {
  organizationSlug: string;
  projectId: string;
  /** Null for a string that queries can't be linked to. */
  translationKeyId: string | null;
  targetLocale: string | null;
  /** The list is on screen, so what others change in it shows at once. */
  isListed?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const requestFailed = intl.formatMessage(messages.requestFailed);

  // A translation key is shared across locales, so scope to the locale being
  // edited to match the segment the panel is showing.
  const apiQuery = useMemo(() => {
    const query: {
      status: "all";
      sort: "status";
      sortDir: "asc";
      limit: number;
      translationKeyId?: string;
      locale?: string;
    } = {
      status: "all",
      sort: "status",
      sortDir: "asc",
      limit: SEGMENT_ISSUE_PAGE_SIZE,
    };
    if (translationKeyId) {
      query.translationKeyId = translationKeyId;
    }
    if (targetLocale) {
      query.locale = targetLocale;
    }
    return query;
  }, [targetLocale, translationKeyId]);

  // Share the `issue-sheet` key prefix so issue mutations elsewhere (assignee
  // edits, status changes) patch and invalidate this list too.
  const queryKey = useMemo(
    () => ["issue-sheet", organizationSlug, projectId, apiQuery] as const,
    [apiQuery, organizationSlug, projectId],
  );

  const issuesQuery = useQuery({
    queryKey,
    enabled: Boolean(translationKeyId),
    // The endpoint's `summary` counts the whole project, so status group counts
    // and the open-issue badge have to come from the rows themselves. Page until
    // the segment's filtered `total` is covered rather than showing a truncated
    // first page as if it were everything.
    queryFn: async () => {
      const issues: ContentEditorIssueSheetIssue[] = [];

      for (let page = 0; page < SEGMENT_ISSUE_MAX_PAGES; page += 1) {
        try {
          const body = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
            ...apiQuery,
            offset: page * SEGMENT_ISSUE_PAGE_SIZE,
          });
          issues.push(...(body.issues as ContentEditorIssueSheetIssue[]));

          const total = body.total ?? issues.length;
          if (body.issues.length === 0 || issues.length >= total) {
            break;
          }
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, requestFailed), { cause: error });
        }
      }

      return { issues };
    },
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["issue-sheet", organizationSlug, projectId] }),
      // The bottom bar counts the file's open queries.
      queryClient.invalidateQueries({
        queryKey: contentEditorFileCountsQueryKeyRoot(organizationSlug, projectId),
      }),
    ]);
  };

  // Only while the panel shows them: most people who open the editor never do.
  const newerQuery = useSyncedQueryList({
    projectId,
    enabled: isListed && Boolean(translationKeyId),
    onChange: () => void refresh(),
  });
  const { data, dataUpdatedAt } = issuesQuery;
  const issues = useMemo(
    () => withSyncedFields(data?.issues ?? [], newerQuery, dataUpdatedAt),
    [data?.issues, dataUpdatedAt, newerQuery],
  );
  const listIssues: IssueGroupedListItem[] = useMemo(
    () =>
      issues.map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        projectId,
        title: issue.title,
        status: issue.status,
        targetLocale: issue.targetLocale,
        key: issue.key,
        assignee: issue.assignee,
        assigneeUserId: issue.assigneeUserId,
        updatedAt: issue.updatedAt,
        priority: cellString(issue.values?.priority) || null,
      })),
    [issues, projectId],
  );
  const openIssueCount = issues.filter((issue) => isOpenIssueStatus(issue.status)).length;

  return {
    issues: listIssues,
    openCount: openIssueCount,
    /** Undefined until the string's queries are read, and new each time they are. */
    data: issuesQuery.data,
    isLoading: issuesQuery.isLoading,
    isError: issuesQuery.isError,
    refresh,
  };
}
