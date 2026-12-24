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
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { IssueColumnIconPicker } from "@/components/issue-column-icon/issue-column-icon-picker";
import { Rows } from "@/components/ui/layout/rows";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { withSyncedFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQueryList } from "@/lib/harmonia/use-synced-queries";
import type { IssueSheetImportFormat } from "@/lib/projects/issue-sheet/issue-sheet-import-format";

import { buildIssueDetailHref } from "../../../../_components/issue-detail/issue-detail-utils";
import { IssueBulkActionBar } from "../../../../_components/issue-bulk-action-bar";
import { IssueListEmpty } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-list-empty";
import { IssueGroupedList } from "../../../../_components/issue-grouped-list";
import { IssueListToolbar } from "../../../../_components/issue-list-toolbar";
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
import { issueSheetSharedMessages as sharedMessages } from "./issue-sheet-shared.messages";

import { ProjectPageShell, useProjectPageQuery } from "../../_components/project-page-shell";
import { IssueSheetCreateIssueDialog } from "./issue-sheet-create-issue-dialog";
import { IssueSheetImportDialog } from "./issue-sheet-import-dialog";
import { IssueSheetImportMenu } from "./issue-sheet-import-menu";
import { useRouter } from "next/navigation";

const columnTypeValues = ["text", "long_text", "select", "user"] as const;
type ColumnTypeValue = (typeof columnTypeValues)[number];

function formString(formData: FormData, key: string, fallback = "") {
  const value = formData.get(key);
  return typeof value === "string" ? value : fallback;
}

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

function columnTypeLabel(intl: IntlShape, value: ColumnTypeValue) {
  switch (value) {
    case "text":
      return intl.formatMessage(sharedMessages.columnTypeText);
    case "long_text":
      return intl.formatMessage(sharedMessages.columnTypeLongText);
    case "select":
      return intl.formatMessage(sharedMessages.columnTypeSelect);
    case "user":
      return intl.formatMessage(sharedMessages.columnTypeUserId);
  }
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
              <Row spacing="1u" alignY="center" width="auto">
                <IssueSheetImportMenu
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
              </Row>
            ) : null
          }
        />

        <IssueGroupedList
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
          empty={<IssueListEmpty isFiltered={isIssueListFiltered(state)} />}
          error={<FormattedMessage {...messages.loadIssuesError} />}
        />

        {canEditIssues ? (
          <IssueBulkActionBar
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

      <IssueSheetCreateIssueDialog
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
      <CreateColumnDialog
        open={columnDialogOpen}
        onOpenChange={setColumnDialogOpen}
        organizationSlug={organizationSlug}
        projectId={projectId}
        onCreated={async () => {
          await refresh();
          created.show(intl.formatMessage(doneMarkMessages.added), "column");
        }}
      />
      <IssueSheetImportDialog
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

function CreateColumnDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  onCreated: () => Promise<void>;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const requestFailed = intl.formatMessage(messages.requestFailed);
  const [icon, setIcon] = useState<string | null>(null);

  const columnTypeItems = columnTypeValues.map((value) => ({
    value,
    label: columnTypeLabel(intl, value),
  }));

  const createColumn = useMutation({
    mutationFn: async (formData: FormData) => {
      const type = formString(formData, "type", "text");
      const rawOptions = formString(formData, "options");
      const options = rawOptions
        .split(",")
        .map((option) => option.trim())
        .filter(Boolean)
        .map((option) => ({ id: option, label: option }));
      try {
        return await goSvcClient.issueSheet.columns.create(organizationSlug, projectId, {
          key: formString(formData, "key"),
          label: formString(formData, "label"),
          type,
          icon,
          config: type === "select" ? { options } : {},
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, requestFailed), { cause: error });
      }
    },
    onSuccess: async () => {
      onOpenChange(false);
      setIcon(null);
      await onCreated();
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.columnCreateFailed),
      ),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createColumn.mutate(new FormData(event.currentTarget));
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen) {
          setIcon(null);
        }
      }}
    >
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.addColumnTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.addColumnDescription} />
            </DialogDescription>
          </DialogHeader>
          <Row spacing="1.5u" alignY="start">
            <Box display="flex" flexSize="fixed" flexDirection="column" alignY="start" spacing="1u">
              <FieldLabel>
                <FormattedMessage {...messages.columnIconLabel} />
              </FieldLabel>
              <IssueColumnIconPicker value={icon} onChange={setIcon} />
            </Box>
            <Field density="compact" width="fill">
              <FieldLabel htmlFor="issue-sheet-column-label">
                <FormattedMessage {...messages.columnLabelField} />
              </FieldLabel>
              <Input
                id="issue-sheet-column-label"
                name="label"
                placeholder={intl.formatMessage(messages.columnLabelPlaceholder)}
                required
              />
            </Field>
          </Row>
          <Input
            aria-label={intl.formatMessage(messages.columnKeyName)}
            name="key"
            placeholder={intl.formatMessage(messages.columnKeyPlaceholder)}
            required
          />
          <Select name="type" defaultValue="text" items={columnTypeItems}>
            <SelectTrigger
              aria-label={intl.formatMessage(messages.columnTypePlaceholder)}
              width="full"
            >
              <SelectValue placeholder={intl.formatMessage(messages.columnTypePlaceholder)} />
            </SelectTrigger>
            <SelectContent>
              {columnTypeItems.map((type) => (
                <SelectItem key={type.value} value={type.value} label={type.label}>
                  {type.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            aria-label={intl.formatMessage(messages.columnOptionsName)}
            name="options"
            placeholder={intl.formatMessage(messages.columnOptionsPlaceholder)}
          />
          <DialogFooter>
            <Button type="submit" disabled={createColumn.isPending}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addColumnSubmit} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
