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

import { ISSUE_BULK_ACTION_MAX_ITEMS } from "@/api/routes/issues/issues-bulk.schema";
import { IssueStatusIcon } from "@/components/issue-status-icon/issue-status-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { OperationProgressProps } from "@/components/ui/operation-progress";

import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import type { SelectionResultState } from "@/components/ui/selection-result";

import { IssuePriorityIcon } from "./issue-detail/issue-priority-icon";
import { IssueAssigneePicker } from "./issue-detail/issue-assignee-picker";
import {
  issuePriorityLabel,
  issuePriorityValues,
  issueStatusLabel,
  issueStatusValues,
  issueTypeLabel,
  type IssuePriorityValue,
  type IssueStatusValue,
} from "./issue-detail/issue-detail-utils";
import {
  issueTypeValues,
  type IssueTypeValue,
} from "../projects/[projectId]/issue-sheet/_components/issue-sheet-constants";
import { useAssignableIssueMembersQuery } from "./issue-detail/use-assignable-issue-members";
import { issueBulkActionBarMessages as messages } from "./issue-bulk-action-bar.messages";

export function IssueBulkActionBar({
  organizationSlug,
  selectedCount,
  loadedCount,
  hasMore = false,
  selectedProjectIds,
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
  organizationSlug: string;
  selectedCount: number;
  /** How many issues the list shows, and whether it can load more. */
  loadedCount: number;
  hasMore?: boolean;
  selectedProjectIds: Set<string>;
  selectionLimitReached: boolean;
  isPending: boolean;
  pendingCount: number;
  countedProgress: Partial<OperationProgressProps>;
  /** What the last action did, and the request that did not work: from `useIssueBulkActions`. */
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
  const singleProjectId = selectedProjectIds.size === 1 ? [...selectedProjectIds][0] : undefined;
  const assignDisabled = selectedProjectIds.size !== 1;
  const membersQuery = useAssignableIssueMembersQuery({
    organizationSlug,
    projectId: singleProjectId,
    enabled: Boolean(singleProjectId) && selectedCount > 0,
  });

  return (
    <SelectionBar
      count={selectedCount}
      total={Math.min(loadedCount, ISSUE_BULK_ACTION_MAX_ITEMS)}
      scope={hasMore || loadedCount > ISSUE_BULK_ACTION_MAX_ITEMS ? "loaded" : "list"}
      onSelectAll={onSelectAllLoaded}
      onClear={onClearSelection}
      result={actionResult}
      failure={actionFailure}
      note={
        selectionLimitReached ? (
          <FormattedMessage
            {...messages.selectionLimitReached}
            values={{ max: ISSUE_BULK_ACTION_MAX_ITEMS }}
          />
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
      {assignDisabled ? (
        <SelectionBarAction
          icon={<UserCircleIcon />}
          disabledReason={<FormattedMessage {...messages.assignDisabledMixedProjects} />}
        >
          <FormattedMessage {...messages.assign} />
        </SelectionBarAction>
      ) : (
        <IssueAssigneePicker
          value={null}
          members={membersQuery.data?.members ?? []}
          isLoading={membersQuery.isLoading}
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
