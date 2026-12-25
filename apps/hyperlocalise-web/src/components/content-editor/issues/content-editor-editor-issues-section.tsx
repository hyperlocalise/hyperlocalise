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
import { useEffect, useEffectEvent, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormattedMessage, useIntl } from "react-intl";

import { WorkspaceIssueGroupedList } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/workspace-issue-grouped-list";
import type { IssueGroupedListItem } from "@/packages/queries/tracking-queries/issue-grouped-list";
import { buildIssueDetailHref } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-detail-utils";
import { WorkspaceCreateIssueDialog } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/workspace-create-issue-dialog";
import type { NewIssueStringLink } from "@/packages/queries/creating-queries/create-issue-dialog";
import { issueSheetCreateIssueDialogMessages } from "@/packages/queries/creating-queries/create-issue-dialog.messages";
import {
  ContentEditorNoQueries,
  ContentEditorQueriesPanel,
} from "@/packages/content-editor/linking-queries/queries-panel";
import { useContentEditorResults } from "@/packages/content-editor/showing-results/use-results";
import { isOpenIssueStatus } from "@/packages/content-editor/filtering-strings/queue-filter";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { withSyncedFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQueryList } from "@/lib/harmonia/use-synced-queries";

import {
  CAT_ISSUE_GUIDANCE_OPEN_EVENT,
  EMPTY_CAT_ISSUE_GUIDANCE_STATUS,
  setCatIssueGuidanceStatus,
} from "@/packages/content-editor/linking-queries/queries-panel-status";
import { contentEditorEditorIssuesSectionMessages as messages } from "@/packages/content-editor/linking-queries/queries-panel.messages";

type ContentEditorIssueSheetIssue = {
  id: string;
  identifier: string;
  title: string;
  status: string;
  targetLocale: string | null;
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

export function ContentEditorEditorIssuesSection({
  organizationSlug,
  projectId,
  translationKeyId,
  targetLocale,
  stringLink,
  canCreate,
  onOpenIssueCountChange,
  open = false,
  onOpenChange,
  createOpen = false,
  onCreateOpenChange,
  onQueryCreated,
}: {
  organizationSlug: string;
  projectId: string;
  translationKeyId: string | null;
  targetLocale: string | null;
  stringLink: NewIssueStringLink | null;
  canCreate: boolean;
  onOpenIssueCountChange?: (openIssueCount: number) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The New query dialog. It opens with or without the panel. */
  createOpen?: boolean;
  onCreateOpenChange?: (open: boolean) => void;
  onQueryCreated?: () => void;
}) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const results = useContentEditorResults();
  const requestFailed = intl.formatMessage(messages.requestFailed);
  const openIssueGuidance = useEffectEvent(() => {
    onOpenChange?.(true);
  });
  const reportOpenIssueCount = useEffectEvent((openCount: number) => {
    onOpenIssueCountChange?.(openCount);
  });

  useEffect(() => {
    function handleOpenIssueGuidance() {
      openIssueGuidance();
    }

    window.addEventListener(CAT_ISSUE_GUIDANCE_OPEN_EVENT, handleOpenIssueGuidance);
    return () => {
      window.removeEventListener(CAT_ISSUE_GUIDANCE_OPEN_EVENT, handleOpenIssueGuidance);
    };
  }, []);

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
    await queryClient.invalidateQueries({
      queryKey: ["issue-sheet", organizationSlug, projectId],
    });
  };

  // Only while the panel shows them: most people who open the editor never do.
  const newerQuery = useSyncedQueryList({
    projectId,
    enabled: open && Boolean(translationKeyId),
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
        assignee: issue.assignee,
        assigneeUserId: issue.assigneeUserId,
        updatedAt: issue.updatedAt,
        priority: cellString(issue.values?.priority) || null,
      })),
    [issues, projectId],
  );
  const openIssueCount = issues.filter((issue) => isOpenIssueStatus(issue.status)).length;

  useEffect(() => {
    if (issuesQuery.data) {
      reportOpenIssueCount(openIssueCount);
    }
    setCatIssueGuidanceStatus({ available: true, openIssueCount });
  }, [issuesQuery.data, openIssueCount]);

  useEffect(() => {
    return () => setCatIssueGuidanceStatus(EMPTY_CAT_ISSUE_GUIDANCE_STATUS);
  }, []);

  const createDialog =
    canCreate && stringLink ? (
      <WorkspaceCreateIssueDialog
        open={createOpen}
        onOpenChange={(next) => onCreateOpenChange?.(next)}
        organizationSlug={organizationSlug}
        projectId={projectId}
        stringLink={stringLink}
        // CAT's fixed default, independent of the project's configured default template. Still
        // swappable or removable in the dialog before creating.
        initialTemplateKey="tpl_context_request"
        onCreated={async () => {
          onQueryCreated?.();
          results.showOnString(stringLink.segmentId, {
            title: intl.formatMessage(issueSheetCreateIssueDialogMessages.issueAdded),
          });
          await refresh();
        }}
      />
    ) : null;

  if (!open) {
    return createDialog;
  }

  return (
    <>
      <ContentEditorQueriesPanel
        available={Boolean(translationKeyId)}
        onCreate={canCreate && stringLink ? () => onCreateOpenChange?.(true) : undefined}
        onClose={() => onOpenChange?.(false)}
      >
        <WorkspaceIssueGroupedList
          organizationSlug={organizationSlug}
          issues={listIssues}
          showProject={false}
          isLoading={issuesQuery.isLoading}
          isError={issuesQuery.isError}
          onIssueActivate={(issue) => {
            router.push(
              buildIssueDetailHref({
                organizationSlug,
                projectId,
                issueId: issue.id,
              }),
            );
          }}
          empty={<ContentEditorNoQueries sourceText={stringLink?.defaultTitle} />}
          error={<FormattedMessage {...messages.loadError} />}
        />
      </ContentEditorQueriesPanel>
      {createDialog}
    </>
  );
}
