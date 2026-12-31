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
"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import type { OrganizationIssuesListQuery } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { buildIssueDetailHref } from "../../_components/issue-detail/issue-detail-utils";
import { WorkspaceIssueActions } from "../../_components/workspace-issue-actions";
import { IssueListToolbar } from "@/packages/queries/tracking-queries/issue-list-toolbar";
import {
  isIssueListFiltered,
  issueListViewFormat,
  issueListStateToApiQuery,
} from "../../_components/issue-list-url-state";
import { useWorkspaceSavedViews } from "@/components/saved-views/use-workspace-saved-views";
import { useIssueListSelection } from "../../_components/use-issue-list-selection";
import { useIssueListUrlState } from "../../_components/use-issue-list-url-state";
import { IssuesActions } from "./issues-actions";
import { ISSUES_PAGE_SIZE, IssuesPageView, type OrganizationIssue } from "./issues-page-view";
import { issuesPageViewMessages } from "./issues-page-view.messages";

const issuesQueryKey = (organizationSlug: string, query: OrganizationIssuesListQuery) =>
  ["organization-issues", organizationSlug, query] as const;

const viewFormat = issueListViewFormat({ includeProject: true });

export function IssuesPageContent({
  organizationSlug,
  canEditIssues = false,
}: {
  organizationSlug: string;
  canEditIssues?: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { state, searchDraft, setSearchDraft, updateState, replaceState, clearFilters } =
    useIssueListUrlState({
      includeProject: true,
    });
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: "queries",
    format: viewFormat,
    state,
    onOpen: replaceState,
  });
  const apiQuery = issueListStateToApiQuery(state, {
    includeProject: true,
    limit: ISSUES_PAGE_SIZE,
    offset: 0,
  });

  const projectsQuery = useQuery({
    queryKey: ["organization-issues-projects", organizationSlug],
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects.map((project) => ({
          id: project.id,
          name: project.name,
          targetLocales: project.targetLocales ?? [],
        }));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't load projects"), { cause: error });
      }
    },
  });

  const issuesQuery = useInfiniteQuery({
    queryKey: issuesQueryKey(organizationSlug, apiQuery),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const query = issueListStateToApiQuery(state, {
        includeProject: true,
        limit: ISSUES_PAGE_SIZE,
        offset: pageParam,
      });
      try {
        return await goSvcClient.issueSheet.listOrg(organizationSlug, query);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't load issues"), { cause: error });
      }
    },
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.issues.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
  });

  const issues = useMemo(
    () => issuesQuery.data?.pages.flatMap((page) => page.issues) ?? [],
    [issuesQuery.data?.pages],
  );
  const summary = issuesQuery.data?.pages[0]?.summary;
  const total = issuesQuery.data?.pages[0]?.total ?? 0;
  const hasMore = issues.length < total;
  const localeOptions = useMemo(() => {
    const locales = new Set<string>();
    for (const project of projectsQuery.data ?? []) {
      for (const locale of project.targetLocales ?? []) {
        const trimmed = locale.trim();
        if (trimmed) {
          locales.add(trimmed);
        }
      }
    }
    if (state.locale?.trim()) {
      locales.add(state.locale.trim());
    }
    return [...locales].toSorted((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [projectsQuery.data, state.locale]);

  const listIssues = useMemo(
    () =>
      issues.map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        projectId: issue.projectId,
        projectName: issue.projectName,
        title: issue.title,
        status: issue.status,
        targetLocale: issue.targetLocale,
        key: issue.key,
        assignee: issue.assignee,
        assigneeUserId: issue.assigneeUserId,
        updatedAt: issue.updatedAt,
        priority: issue.priority ?? null,
        issueType: issue.issueType,
        sourcePath: issue.sourcePath,
        segmentId: issue.segmentId,
        translationKeyId: issue.translationKeyId,
      })),
    [issues],
  );

  const selection = useIssueListSelection(listIssues);
  const { resetSelectionForFilterChange } = selection;
  const filterKey = useMemo(() => JSON.stringify(apiQuery), [apiQuery]);
  const filterKeyRef = useRef(filterKey);
  useEffect(() => {
    if (filterKeyRef.current !== filterKey) {
      filterKeyRef.current = filterKey;
      resetSelectionForFilterChange();
    }
  }, [filterKey, resetSelectionForFilterChange]);

  const created = useDoneMark();
  const [createdIssueId, setCreatedIssueId] = useState<string | null>(null);

  const refreshIssues = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["organization-issues", organizationSlug],
    });
  };

  const openIssueRow = (issue: OrganizationIssue) => {
    router.push(
      buildIssueDetailHref({
        organizationSlug,
        issueId: issue.identifier,
        scope: "organization",
      }),
    );
  };

  return (
    <WorkspaceIssueActions
      organizationSlug={organizationSlug}
      issues={listIssues}
      selection={selection}
      hasMore={hasMore}
    >
      {({ bulkActionBar, editing, isPending }) => (
        <IssuesPageView
          organizationSlug={organizationSlug}
          issues={issues}
          summary={summary}
          isLoading={issuesQuery.isLoading}
          isError={issuesQuery.isError}
          isFetchingMore={issuesQuery.isFetchingNextPage}
          hasMore={hasMore}
          activeStatus={state.status}
          nothingFound={
            isIssueListFiltered(state)
              ? {
                  query: state.search,
                  isFiltered: isIssueListFiltered({ ...state, search: "" }),
                  onClearSearch: () => setSearchDraft(""),
                  onClearFilters: () => clearFilters({ keepSearch: true }),
                }
              : null
          }
          locales={localeOptions}
          canEditIssues={canEditIssues}
          selectionEnabled={canEditIssues}
          isIssueSelected={(issue) => selection.isIssueSelected(issue)}
          selectionDisabled={isPending}
          disableInlineEdits={!canEditIssues || selection.someSelected || isPending}
          onIssueSelectionChange={(issue, checked) => selection.toggleIssue(issue, checked)}
          bulkActionBar={bulkActionBar}
          editing={canEditIssues ? editing : undefined}
          newIssueId={created.labelAt() ? createdIssueId : null}
          onIssueRowClick={openIssueRow}
          filterBar={
            <IssueListToolbar
              state={state}
              searchDraft={searchDraft}
              onSearchDraftChange={setSearchDraft}
              onStateChange={updateState}
              onClearFilters={() => clearFilters()}
              savedViews={savedViews}
              projects={projectsQuery.data ?? []}
              locales={localeOptions}
              searchPlaceholder={intl.formatMessage(issuesPageViewMessages.searchPlaceholder)}
              actions={
                canEditIssues ? (
                  <IssuesActions
                    organizationSlug={organizationSlug}
                    onIssuesChanged={refreshIssues}
                    createdLabel={created.labelAt()}
                    onIssueCreated={async (issue) => {
                      await refreshIssues();
                      setCreatedIssueId(issue.id);
                      created.show(intl.formatMessage(doneMarkMessages.created));
                    }}
                  />
                ) : null
              }
            />
          }
          onLoadMore={() => {
            void issuesQuery.fetchNextPage();
          }}
        />
      )}
    </WorkspaceIssueActions>
  );
}
