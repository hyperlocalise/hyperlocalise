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
import { PlusIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { PageActions } from "@/components/ui/page-actions";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { withSyncedFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQueryList } from "@/lib/harmonia/use-synced-queries";
import type { IssueSheetImportFormat } from "@/packages/queries/creating-queries/issue-sheet-import-format";

import { buildIssueDetailHref } from "../../../../_components/issue-detail/issue-detail-utils";
import { WorkspaceIssueBulkActionBar } from "../../../../_components/workspace-issue-bulk-action-bar";
import { IssueListEmpty } from "@/packages/queries/tracking-queries/issue-list-empty";
import { WorkspaceIssueGroupedList } from "../../../../_components/workspace-issue-grouped-list";
import { IssueListToolbar } from "@/packages/queries/tracking-queries/issue-list-toolbar";
import {
  isIssueListFiltered,
  issueListViewFormat,
  issueListStateToApiQuery,
} from "../../../../_components/issue-list-url-state";
import { useWorkspaceSavedViews } from "@/components/saved-views/use-workspace-saved-views";
import { useIssueBulkActions } from "../../../../_components/use-issue-bulk-actions";
import { useIssueListSelection } from "../../../../_components/use-issue-list-selection";
import { useIssueListUrlState } from "../../../../_components/use-issue-list-url-state";
import { PageHeaderTitle } from "@/components/ui/page-header";
import { issueSheetPageContentMessages as messages } from "./issue-sheet-page-content.messages";

import { ProjectPageShell, useProjectPageQuery } from "../../_components/project-page-shell";
import { WorkspaceCreateIssueDialog } from "./workspace-create-issue-dialog";
import { WorkspaceCreateColumnDialog } from "./workspace-create-column-dialog";
import { WorkspaceImportIssuesDialog } from "./workspace-import-issues-dialog";
import { ImportIssuesMenu } from "@/packages/queries/creating-queries/import-issues-menu";
import { useRouter } from "next/navigation";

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

const viewFormat = issueListViewFormat();

export function IssueSheetPageContent({
  organizationSlug,
  projectId,
  canEditIssues = false,
  canManageColumns = false,
}: {
  organizationSlug: string;
  projectId: string;
  canEditIssues?: boolean;
  canManageColumns?: boolean;
}) {
  const projectQuery = useProjectPageQuery(organizationSlug, projectId);
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { state, searchDraft, setSearchDraft, updateState, replaceState, clearFilters } =
    useIssueListUrlState();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [columnDialogOpen, setColumnDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<IssueSheetImportFormat>("csv");

  const created = useDoneMark();
  const [createdIssueId, setCreatedIssueId] = useState<string | null>(null);

  const requestFailed = intl.formatMessage(messages.requestFailed);
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: "queries",
    format: viewFormat,
    state,
    onOpen: replaceState,
  });
  const apiQuery = issueListStateToApiQuery(state);
  const queryKey = ["issue-sheet", organizationSlug, projectId, apiQuery];
  const issueSheetQuery = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        return await goSvcClient.issueSheet.list(organizationSlug, projectId, apiQuery);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, requestFailed), { cause: error });
      }
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["issue-sheet", organizationSlug, projectId],
    });
  };

  const newerQuery = useSyncedQueryList({ projectId, onChange: () => void refresh() });
  const { data, dataUpdatedAt } = issueSheetQuery;
  const listIssues = useMemo(
    () =>
      withSyncedFields(data?.issues ?? [], newerQuery, dataUpdatedAt).map((issue) => ({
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
        priority: cellString(issue.values.priority) || null,
      })),
    [data?.issues, dataUpdatedAt, newerQuery, projectId],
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

  const {
    runBulkAction,
    isPending: isBulkPending,
    pendingCount,
    countedProgress,
    actionResult,
    actionFailure,
  } = useIssueBulkActions({
    organizationSlug,
    onSettled: selection.applyBulkResult,
  });

  const bulkIssues = selection.selectedTargets;

  return (
    <ProjectPageShell data-testid={issueSheetQuery.isSuccess ? "page-project-queries" : undefined}>
      <Rows spacing="2u">
        <PageHeaderTitle visibility="shell">
          {intl.formatMessage(messages.sectionTitle)}
        </PageHeaderTitle>

        <IssueListToolbar
          state={state}
          searchDraft={searchDraft}
          onSearchDraftChange={setSearchDraft}
          onStateChange={updateState}
          onClearFilters={clearFilters}
          savedViews={savedViews}
          locales={projectQuery.data?.targetLocales ?? []}
          actions={
            canEditIssues ? (
              <PageActions>
                <ImportIssuesMenu
                  variant="quiet"
                  size="compact"
                  onSelectFormat={(nextFormat) => {
                    setImportFormat(nextFormat);
                    setImportDialogOpen(true);
                  }}
                />
                {canManageColumns ? (
                  <Button
                    variant="quiet"
                    size="compact"
                    done={created.labelAt("column")}
                    onClick={() => setColumnDialogOpen(true)}
                  >
                    <PlusIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.column} />
                  </Button>
                ) : null}
                <Button
                  size="compact"
                  done={created.labelAt("query")}
                  onClick={() => setCreateDialogOpen(true)}
                >
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.issue} />
                </Button>
              </PageActions>
            ) : null
          }
        />

        <WorkspaceIssueGroupedList
          organizationSlug={organizationSlug}
          issues={listIssues}
          summary={data?.summary}
          activeStatus={state.status}
          isLoading={issueSheetQuery.isLoading}
          isError={issueSheetQuery.isError}
          selectionEnabled={canEditIssues}
          isIssueSelected={(issue) => selection.isIssueSelected(issue)}
          selectionDisabled={isBulkPending}
          disableInlineEdits={!canEditIssues || selection.someSelected || isBulkPending}
          onIssueSelectionChange={(issue, checked) => selection.toggleIssue(issue, checked)}
          newIssueId={created.labelAt("query") ? createdIssueId : null}
          onIssueActivate={(issue) => {
            router.push(
              buildIssueDetailHref({
                organizationSlug,
                projectId,
                issueId: issue.identifier,
              }),
            );
          }}
          empty={
            <IssueListEmpty
              isFiltered={isIssueListFiltered(state)}
              locales={projectQuery.data?.targetLocales ?? []}
            />
          }
          error={<FormattedMessage {...messages.loadIssuesError} />}
        />

        {canEditIssues ? (
          <WorkspaceIssueBulkActionBar
            organizationSlug={organizationSlug}
            selectedCount={selection.selectedCount}
            loadedCount={listIssues.length}
            selectedProjectIds={selection.selectedProjectIds}
            selectionLimitReached={selection.selectionLimitReached}
            isPending={isBulkPending}
            pendingCount={pendingCount}
            countedProgress={countedProgress}
            actionResult={actionResult}
            actionFailure={actionFailure}
            onSelectAllLoaded={selection.selectAllLoaded}
            onClearSelection={selection.clearSelection}
            onAssign={(assigneeUserId) =>
              runBulkAction({ action: "assign", assigneeUserId, issues: bulkIssues })
            }
            onUnassign={() => runBulkAction({ action: "unassign", issues: bulkIssues })}
            onSetStatus={(status) =>
              runBulkAction({ action: "set_status", status, issues: bulkIssues })
            }
            onSetPriority={(priority) =>
              runBulkAction({ action: "set_priority", priority, issues: bulkIssues })
            }
            onSetIssueType={(issueType) =>
              runBulkAction({ action: "set_issue_type", issueType, issues: bulkIssues })
            }
          />
        ) : null}
      </Rows>

      <WorkspaceCreateIssueDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        organizationSlug={organizationSlug}
        projectId={projectId}
        onCreated={async (issue) => {
          await refresh();
          setCreatedIssueId(issue.id);
          created.show(intl.formatMessage(doneMarkMessages.created), "query");
        }}
      />
      <WorkspaceCreateColumnDialog
        open={columnDialogOpen}
        onOpenChange={setColumnDialogOpen}
        organizationSlug={organizationSlug}
        projectId={projectId}
        existingKeys={(data?.columns ?? []).map((column) => column.key)}
        onCreated={async () => {
          await refresh();
          created.show(intl.formatMessage(doneMarkMessages.added), "column");
        }}
      />
      <WorkspaceImportIssuesDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        organizationSlug={organizationSlug}
        projectId={projectId}
        columns={data?.columns ?? []}
        onImported={refresh}
        format={importFormat}
      />
    </ProjectPageShell>
  );
}
