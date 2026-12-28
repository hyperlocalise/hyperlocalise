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
import {
  CircleDashedIcon,
  FlagIcon,
  TagIcon,
  UserCircleIcon,
  UserMinusIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { IssueStatusIcon } from "./issue-status-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { OperationProgressProps } from "@/components/ui/operation-progress";

import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import type { SelectionResultState } from "@/components/ui/selection-result";

import { IssuePriorityIcon } from "./issue-priority-icon";
import type { AssignableIssueMember } from "./issue-assignee-options";
import { IssueAssigneePicker } from "./issue-assignee-picker";
import {
  issuePriorityLabel,
  issuePriorityValues,
  issueStatusLabel,
  issueStatusValues,
  issueTypeLabel,
  type IssuePriorityValue,
  type IssueStatusValue,
} from "./issue-labels";
import { issueTypeValues, type IssueTypeValue } from "./issue-labels";
import { issueBulkActionBarMessages as messages } from "./issue-bulk-action-bar.messages";

/** What to do with the selected queries: give them to someone, or set their status, priority or type. */
export function IssueBulkActionBar({
  selectedCount,
  maxSelected,
  loadedCount,
  hasMore = false,
  canAssign,
  members,
  locales,
  isLoadingMembers,
  selectionLimitReached,
  isPending,
  pendingCount,
  countedProgress,
  actionResult,
  actionFailure,
  onSelectAllLoaded,
  onClearSelection,
  onAssign,
  onUnassign,
  onSetStatus,
  onSetPriority,
  onSetIssueType,
}: {
  selectedCount: number;
  /** How many queries one action takes at most. */
  maxSelected: number;
  /** How many issues the list shows, and whether it can load more. */
  loadedCount: number;
  hasMore?: boolean;
  /** Only queries of one project can go to the same person, because each project has its own people. */
  canAssign: boolean;
  members: readonly AssignableIssueMember[];
  /** The languages of the selected queries. */
  locales?: readonly string[];
  isLoadingMembers: boolean;
  selectionLimitReached: boolean;
  isPending: boolean;
  pendingCount: number;
  countedProgress: Partial<OperationProgressProps>;
  /** What the last action did, and the request that did not work: from the app. */
  actionResult?: SelectionResultState;
  actionFailure?: ReactNode;
  onSelectAllLoaded: () => void;
  onClearSelection: () => void;
  onAssign: (assigneeUserId: string) => void;
  onUnassign: () => void;
  onSetStatus: (status: IssueStatusValue) => void;
  onSetPriority: (priority: IssuePriorityValue) => void;
  onSetIssueType: (issueType: IssueTypeValue) => void;
}) {
  const intl = useIntl();

  return (
    <SelectionBar
      count={selectedCount}
      total={Math.min(loadedCount, maxSelected)}
      scope={hasMore || loadedCount > maxSelected ? "loaded" : "list"}
      onSelectAll={onSelectAllLoaded}
      onClear={onClearSelection}
      result={actionResult}
      failure={actionFailure}
      note={
        selectionLimitReached ? (
          <FormattedMessage {...messages.selectionLimitReached} values={{ max: maxSelected }} />
        ) : null
      }
      progress={
        isPending
          ? {
              label: (
                <FormattedMessage {...messages.bulkPending} values={{ count: pendingCount }} />
              ),
              ...countedProgress,
            }
          : null
      }
    >
      {!canAssign ? (
        <SelectionBarAction
          icon={<UserCircleIcon />}
          disabledReason={<FormattedMessage {...messages.assignDisabledMixedProjects} />}
        >
          <FormattedMessage {...messages.assign} />
        </SelectionBarAction>
      ) : (
        <IssueAssigneePicker
          value={null}
          members={members}
          locales={locales}
          isLoading={isLoadingMembers}
          align="end"
          trigger={
            <SelectionBarAction icon={<UserCircleIcon />} opensMenu>
              <FormattedMessage {...messages.assign} />
            </SelectionBarAction>
          }
          onChange={(assigneeUserId) => {
            if (assigneeUserId) onAssign(assigneeUserId);
            else onUnassign();
          }}
        />
      )}

      <SelectionBarAction icon={<UserMinusIcon />} onClick={onUnassign}>
        <FormattedMessage {...messages.unassign} />
      </SelectionBarAction>

      <DropdownMenu>
        <DropdownMenuTrigger render={<SelectionBarAction icon={<CircleDashedIcon />} opensMenu />}>
          <FormattedMessage {...messages.setStatus} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {issueStatusValues.map((status) => (
            <DropdownMenuItem key={status} onClick={() => onSetStatus(status)}>
              <IssueStatusIcon status={status} className="size-3.5" />
              {issueStatusLabel(intl, status)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger render={<SelectionBarAction icon={<FlagIcon />} opensMenu />}>
          <FormattedMessage {...messages.setPriority} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {issuePriorityValues.map((priority) => (
            <DropdownMenuItem key={priority} onClick={() => onSetPriority(priority)}>
              <IssuePriorityIcon priority={priority} size="sm" />
              {issuePriorityLabel(intl, priority)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger render={<SelectionBarAction icon={<TagIcon />} opensMenu />}>
          <FormattedMessage {...messages.setIssueType} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" maxHeight="medium">
          {issueTypeValues.map((issueType) => (
            <DropdownMenuItem key={issueType} onClick={() => onSetIssueType(issueType)}>
              {issueTypeLabel(intl, issueType)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SelectionBar>
  );
}
