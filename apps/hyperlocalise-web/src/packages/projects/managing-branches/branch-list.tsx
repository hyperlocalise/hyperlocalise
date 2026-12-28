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
import { CheckIcon, GitMergeIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon, PadlockIcon, SyncIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { NothingFound } from "@/components/ui/nothing-found";
import { PageActions } from "@/components/ui/page-actions";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowMenuButton } from "@/components/ui/row-menu";
import { SearchField } from "@/components/ui/search-field";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TreeList, TreeListItem, TreeListSkeleton } from "@/components/ui/tree-list";
import { Text } from "@/components/ui/typography";
import { ViewToolbar, ViewToolbarControls } from "@/components/ui/view-toolbar";

import { BranchMenuItems, type BranchActions } from "./branch-menu-items";
import { branchesPageMessages as messages } from "./branches-page.messages";
import {
  branchLabel,
  branchTree,
  openChildBranches,
  parentBranch,
  shortBranchLabel,
  type BranchFilters,
  type BranchNode,
  type ProjectBranch,
} from "./project-branch";

const MAX_NAMED_CHILDREN = 3;

/** The branches of a project, each under the one it came from, with their search and views. */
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
  const tree = branchTree(branches, filters);

  const renderNode = ({ branch, isMatch, children }: BranchNode): ReactElement => {
    const isGone = isRemoved?.(branch.id) ?? false;
    const isOpen = branch.status === "active";
    const parent = parentBranch(branch, branches);
    const openChildren = openChildBranches(branch, branches);
    return (
      <TreeListItem
        key={branch.id}
        id={branch.id}
        icon={isOpen ? <BranchesIcon /> : <CheckIcon weight="bold" />}
        tone={branch.isDefault ? "main" : isOpen ? "open" : "done"}
        faint={!isMatch}
        name={<BranchName branch={branch} link={isGone ? null : filesLink(branch)} />}
        fullName={branchLabel(branch)}
        secondName={branch.title?.trim() ? <SearchMatch text={branch.name} /> : null}
        mark={<BranchMarks branch={branch} done={markAt?.(branch.id)} />}
        facts={branchFacts(branch, parent, openChildren.length)}
        flash={isNew?.(branch.id)}
        failure={rowFailure?.(branch)}
        actions={
          actions && isOpen && parent && !isGone ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => actions.onSync(branch)}
              >
                <SyncIcon data-icon="inline-start" />
                <FormattedMessage {...messages.syncAction} />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabledReason={
                  openChildren.length > 0 ? (
                    <OpenChildrenReason branches={openChildren} />
                  ) : undefined
                }
                onClick={() => actions.onMerge(branch)}
              >
                <GitMergeIcon data-icon="inline-start" />
                <FormattedMessage {...messages.mergeAction} />
              </Button>
            </>
          ) : null
        }
        menuButton={<RowMenuButton />}
        rowMenu={
          isGone
            ? null
            : {
                label: intl.formatMessage(messages.rowMenu, { name: branchLabel(branch) }),
                items: (
                  <BranchMenuItems
                    branch={branch}
                    parent={parent}
                    hasOpenChildren={openChildren.length > 0}
                    filesLink={filesLink(branch)}
                    actions={actions}
                    onCopyName={() => onCopyName(branch)}
                  />
                ),
              }
        }
      >
        {children.map(renderNode)}
      </TreeListItem>
    );
  };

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
        {isLoading ? (
          <TreeListSkeleton rows={loadingRows} />
        ) : tree.length > 0 ? (
          <TreeList label={intl.formatMessage(messages.tableLabel)}>
            {tree.map(renderNode)}
          </TreeList>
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
            <FormattedMessage {...messages.protectedBadge} />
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

/** What is on a branch, where it stands and who made it. */
function branchFacts(
  branch: ProjectBranch,
  parent: ProjectBranch | undefined,
  openChildren: number,
): ReactNode[] {
  const { status, fileCount, keyCount, createdBy, lastSyncedAt, mergedAt } = branch;
  const isMerged = status === "merged";
  const parentName = parent ? shortBranchLabel(parent) : "";
  return [
    // A merged branch usually gave its files and strings to its parent.
    isMerged && fileCount === 0 ? null : (
      <FormattedMessage key="files" {...messages.fileCount} values={{ count: fileCount }} />
    ),
    isMerged && keyCount === 0 ? null : (
      <FormattedMessage key="strings" {...messages.stringCount} values={{ count: keyCount }} />
    ),
    isMerged ? (
      <FormattedMessage
        key="state"
        {...(mergedAt ? messages.mergedIntoAt : messages.mergedInto)}
        values={{
          name: parentName,
          time: mergedAt ? <RelativeTime inSentence value={mergedAt} /> : null,
        }}
      />
    ) : lastSyncedAt ? (
      <FormattedMessage
        key="state"
        {...messages.syncedAt}
        values={{ time: <RelativeTime inSentence value={lastSyncedAt} /> }}
      />
    ) : parent ? (
      <FormattedMessage key="state" {...messages.neverSynced} />
    ) : null,
    openChildren > 0 ? (
      <FormattedMessage
        key="children"
        {...messages.openBranches}
        values={{ count: openChildren }}
      />
    ) : null,
    createdBy ? (
      <Row key="person" spacing="0.5u" alignY="center" width="auto">
        <PersonAvatar
          size="xs"
          userId={createdBy.id}
          name={createdBy.name}
          avatarUrl={createdBy.avatarUrl}
        />
        <Text tagName="span" size="inherit" lineClamp={1}>
          <SearchMatch text={createdBy.name} />
        </Text>
      </Row>
    ) : null,
  ].filter((fact) => fact !== null);
}

function OpenChildrenReason({ branches }: { branches: readonly ProjectBranch[] }) {
  const intl = useIntl();
  return branches.length > MAX_NAMED_CHILDREN ? (
    <FormattedMessage {...messages.openChildrenMany} values={{ count: branches.length }} />
  ) : (
    <FormattedMessage
      {...messages.openChildren}
      values={{ names: intl.formatList(branches.map(shortBranchLabel)) }}
    />
  );
}
