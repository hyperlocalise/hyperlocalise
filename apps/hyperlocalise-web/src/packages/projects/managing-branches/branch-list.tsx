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
import type { ReactElement, ReactNode } from "react";
import { cloneElement } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon, PadlockIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CellText } from "@/components/ui/cell-text";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { NoValue } from "@/components/ui/no-value";
import { NothingFound } from "@/components/ui/nothing-found";
import { PageActions } from "@/components/ui/page-actions";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowMenuButton } from "@/components/ui/row-menu";
import { RowName } from "@/components/ui/row-name";
import { SearchField } from "@/components/ui/search-field";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { ViewToolbar, ViewToolbarControls } from "@/components/ui/view-toolbar";

import { BranchMenuItems, type BranchActions } from "./branch-menu-items";
import { branchesPageMessages as messages } from "./branches-page.messages";
import {
  branchLabel,
  filterBranches,
  openChildBranches,
  parentBranch,
  shortBranchLabel,
  type BranchFilters,
  type ProjectBranch,
} from "./project-branch";

const MAX_NAMED_CHILDREN = 3;

/** The branches of a project, with their search and views. */
export function BranchList({
  branches,
  isLoading,
  loadingRows,
  filters,
  onFiltersChange,
  filesLink,
  actions,
  onCopyName,
  markAt,
  isNew,
  isRemoved,
  rowFailure,
}: {
  branches: readonly ProjectBranch[];
  isLoading: boolean;
  loadingRows: number;
  filters: BranchFilters;
  onFiltersChange: (filters: BranchFilters) => void;
  /** A link to the files on a branch, without children. */
  filesLink: (branch: ProjectBranch) => ReactElement;
  /** Null for someone who may only read the branches. */
  actions: BranchActions | null;
  onCopyName: (branch: ProjectBranch) => void;
  /** What just worked, such as "Synced". */
  markAt?: (branchId: string) => ReactNode;
  isNew?: (branchId: string) => boolean;
  /** The branch was just deleted, and its row is on its way out. */
  isRemoved?: (branchId: string) => boolean;
  rowFailure?: (branch: ProjectBranch) => ReactNode;
}) {
  const intl = useIntl();
  const table = useTableLayout("branches");
  const shown = filterBranches(branches, filters);
  const copiedFrom = (branch: ProjectBranch) =>
    branches.find(({ id }) => id === branch.baseBranchId);

  const columns: GroupedTableColumn<ProjectBranch>[] = [
    {
      id: "name",
      label: intl.formatMessage(messages.columnName),
      primary: true,
      sortValue: branchLabel,
      cell: (branch) => (
        <RowName
          leading={<BranchesIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
          name={
            <BranchName branch={branch} link={isRemoved?.(branch.id) ? null : filesLink(branch)} />
          }
          fullName={branchLabel(branch)}
          mark={<BranchMarks branch={branch} done={markAt?.(branch.id)} />}
          detail={branch.title?.trim() ? <SearchMatch text={branch.name} /> : null}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(messages.columnStatus),
      kind: "status",
      width: "narrow",
      minRem: 6,
      sortValue: ({ status }) => (status === "active" ? 0 : 1),
      cell: ({ status }) =>
        status === "active" ? (
          <StatusBadge status="running">
            <FormattedMessage {...messages.statusOpen} />
          </StatusBadge>
        ) : (
          <StatusBadge status="done">
            <FormattedMessage {...messages.mergedBadge} />
          </StatusBadge>
        ),
    },
    {
      id: "from",
      label: intl.formatMessage(messages.columnFrom),
      width: "compact",
      minRem: 7,
      sortValue: (branch) => {
        const parent = copiedFrom(branch);
        return parent ? branchLabel(parent) : null;
      },
      cell: (branch) => {
        const parent = copiedFrom(branch);
        return parent ? (
          <CellText tone="subtle" lang="">
            {shortBranchLabel(parent)}
          </CellText>
        ) : (
          <NoValue label={intl.formatMessage(messages.notCopied)} />
        );
      },
    },
    {
      id: "made-by",
      label: intl.formatMessage(messages.columnMadeBy),
      width: "compact",
      minRem: 8,
      sortValue: ({ createdBy }) => createdBy?.name ?? null,
      cell: ({ createdBy }) =>
        createdBy ? (
          <Row spacing="0.5u" alignY="center" width="auto">
            <PersonAvatar
              size="xs"
              userId={createdBy.id}
              name={createdBy.name}
              avatarUrl={createdBy.avatarUrl}
            />
            <CellText tone="subtle" lang="">
              <SearchMatch text={createdBy.name} />
            </CellText>
          </Row>
        ) : (
          <NoValue label={intl.formatMessage(messages.makerUnknown)} />
        ),
    },
    {
      id: "files",
      label: intl.formatMessage(messages.columnFiles),
      numeric: true,
      width: "narrow",
      minRem: 5,
      sortValue: ({ fileCount }) => fileCount,
      cell: (branch) => <BranchCount branch={branch} count={branch.fileCount} />,
    },
    {
      id: "strings",
      label: intl.formatMessage(messages.columnStrings),
      numeric: true,
      width: "narrow",
      minRem: 7,
      sortValue: ({ keyCount }) => keyCount,
      cell: (branch) => <BranchCount branch={branch} count={branch.keyCount} />,
    },
    {
      id: "last-synced",
      label: intl.formatMessage(messages.columnSynced),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: ({ lastSyncedAt }) => (lastSyncedAt ? Date.parse(lastSyncedAt) : null),
      cell: ({ lastSyncedAt, baseBranchId, status }) =>
        lastSyncedAt ? (
          <RelativeTime value={lastSyncedAt} />
        ) : baseBranchId && status === "active" ? (
          <FormattedMessage {...messages.neverSynced} />
        ) : null,
    },
    {
      id: "actions",
      label: intl.formatMessage(messages.columnActions),
      hideLabel: true,
      actions: true,
      width: actions ? "medium" : "icon",
      minRem: actions ? 10.5 : undefined,
      align: "end",
      cell: (branch) => {
        if (isRemoved?.(branch.id)) return <></>;
        const children = openChildBranches(branch, branches);
        return (
          <Row spacing="0.5u" alignX="end" alignY="center" constrainChildren={false}>
            {actions && branch.status === "active" && !branch.isDefault ? (
              <>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => actions.onSync(branch)}
                >
                  <FormattedMessage {...messages.syncAction} />
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabledReason={
                    children.length > 0 ? (
                      children.length > MAX_NAMED_CHILDREN ? (
                        <FormattedMessage
                          {...messages.openChildrenMany}
                          values={{ count: children.length }}
                        />
                      ) : (
                        <FormattedMessage
                          {...messages.openChildren}
                          values={{ names: intl.formatList(children.map(shortBranchLabel)) }}
                        />
                      )
                    ) : undefined
                  }
                  onClick={() => actions.onMerge(branch)}
                >
                  <FormattedMessage {...messages.mergeAction} />
                </Button>
              </>
            ) : null}
            <RowMenuButton />
          </Row>
        );
      },
    },
  ];

  return (
    <Rows spacing="1.5u">
      <ViewToolbar variant="page">
        <Row spacing="1.5u" alignY="center" wrap="wrap" width="auto" constrainChildren={false}>
          <SegmentedControl
            size="compact"
            variant="pill"
            aria-label={intl.formatMessage(messages.viewLabel)}
            value={filters.view}
            onValueChange={(view) => onFiltersChange({ ...filters, view })}
          >
            <SegmentedControlItem value="all">
              <FormattedMessage {...messages.viewAll} />
            </SegmentedControlItem>
            <SegmentedControlItem value="active">
              <FormattedMessage {...messages.viewOpen} />
            </SegmentedControlItem>
            <SegmentedControlItem value="merged">
              <FormattedMessage {...messages.viewMerged} />
            </SegmentedControlItem>
          </SegmentedControl>
          <SearchField
            pageSearch
            size="compact"
            width="medium"
            value={filters.query}
            onValueChange={(query) => onFiltersChange({ ...filters, query })}
            label={intl.formatMessage(messages.searchLabel)}
            placeholder={intl.formatMessage(messages.searchLabel)}
          />
        </Row>
        <ViewToolbarControls>
          <TableColumnsMenu columns={columns} table={table} />
          {actions ? (
            <PageActions>
              <Button type="button" size="sm" disabled={isLoading} onClick={() => actions.onNew()}>
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.newBranch} />
              </Button>
            </PageActions>
          ) : null}
        </ViewToolbarControls>
      </ViewToolbar>

      <SearchMatchProvider matcher={wordsMatcher(filters.query)}>
        {isLoading || shown.length > 0 ? (
          <ListTable
            ariaLabel={intl.formatMessage(messages.tableLabel)}
            columns={columns}
            table={table}
            rows={shown}
            isLoading={isLoading}
            loadingRows={loadingRows}
            getRowId={({ id }) => id}
            isNewRow={({ id }) => isNew?.(id) ?? false}
            rowFailure={rowFailure}
            rowMenu={(branch) =>
              isRemoved?.(branch.id)
                ? null
                : {
                    label: intl.formatMessage(messages.rowMenu, { name: branchLabel(branch) }),
                    items: (
                      <BranchMenuItems
                        branch={branch}
                        parent={parentBranch(branch, branches)}
                        hasOpenChildren={openChildBranches(branch, branches).length > 0}
                        filesLink={filesLink(branch)}
                        actions={actions}
                        onCopyName={() => onCopyName(branch)}
                      />
                    ),
                  }
            }
          />
        ) : (
          <NothingFound
            things="branches"
            query={filters.query}
            isFiltered={filters.view !== "all"}
            onClearSearch={() => onFiltersChange({ ...filters, query: "" })}
            onClearFilters={() => onFiltersChange({ ...filters, view: "all" })}
          />
        )}
      </SearchMatchProvider>
    </Rows>
  );
}

function BranchName({ branch, link }: { branch: ProjectBranch; link: ReactElement | null }) {
  const text = <SearchMatch text={branchLabel(branch)} />;
  // The files of a merged branch are on its parent now.
  return link && branch.status === "active" ? cloneElement(link, undefined, text) : text;
}

/** What is special about a branch, and what just happened to it. */
function BranchMarks({ branch, done }: { branch: ProjectBranch; done: ReactNode }) {
  // Nothing can change on a merged branch anyway.
  const isProtected = branch.isProtected && branch.status === "active";
  if (!branch.isDefault && !isProtected && !done) return null;
  return (
    <Row spacing="0.5u" alignY="center" width="auto" constrainChildren={false}>
      {branch.isDefault ? (
        <Badge variant="outline">
          <FormattedMessage {...messages.defaultBadge} />
        </Badge>
      ) : null}
      {isProtected ? (
        <Tooltip>
          <TooltipTrigger render={<Badge variant="outline" />}>
            <PadlockIcon aria-hidden weight="fill" />
            {/* In a narrow list the name needs the room, and the padlock says it. */}
            <VisuallyHidden inNarrowTable>
              <FormattedMessage {...messages.protectedBadge} />
            </VisuallyHidden>
          </TooltipTrigger>
          <TooltipContent>
            <FormattedMessage {...messages.protectedHint} />
          </TooltipContent>
        </Tooltip>
      ) : null}
      {done}
    </Row>
  );
}

/** A merged branch usually gave its files and strings to its parent. */
function BranchCount({ branch, count }: { branch: ProjectBranch; count: number }) {
  const intl = useIntl();
  return branch.status === "merged" && count === 0 ? <NoValue /> : intl.formatNumber(count);
}
