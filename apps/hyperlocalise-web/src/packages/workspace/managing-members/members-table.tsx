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
import {
  ChartBarIcon,
  IdentificationBadgeIcon,
  SignOutIcon,
  UserMinusIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import type { GroupedTableColumn } from "@/components/ui/grouped-table";
import { Row } from "@/components/ui/layout/row";
import { NoValue, ValueLoadError } from "@/components/ui/no-value";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { RowMenuButton } from "@/components/ui/row-menu";
import { RowName } from "@/components/ui/row-name";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge, statusSortValue } from "@/components/ui/status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import {
  getMembershipStatusLabel,
  getRoleDescription,
  getRoleLabel,
  type MembersListMember,
  type MembersSettingsIntl,
  type WorkspaceRole,
} from "./members";
import { membersPageContentMessages } from "./members-page-view.messages";
import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { RelativeTime } from "@/components/ui/relative-time";

const statusKind = (member: MembersListMember) =>
  member.status === "invited" ? "waiting" : "done";

function RoleText({ role, intl }: { role: WorkspaceRole; intl: MembersSettingsIntl }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Text tagName="span" display="block" lineClamp={1} size="small" tone="content">
            {getRoleLabel(role, intl)}
          </Text>
        }
      />
      <TooltipContent side="bottom" align="start">
        {getRoleDescription(role, intl)}
      </TooltipContent>
    </Tooltip>
  );
}

/** Last active, for people who manage members: loaded only when they ask for it. */
export type MembersLastActive = {
  status: "hidden" | "loading" | "loaded" | "error";
  byWorkosUserId: Record<string, string>;
  onShow: () => void;
};

/** How many projects each member sees, for people who manage members. */
export type MembersProjectAccess = {
  status: "loading" | "loaded" | "error";
  byWorkosUserId: Record<string, { allProjects: boolean; projectCount: number }>;
  onOpen: (member: MembersListMember) => void;
  onRetry: () => void;
};

function MemberProjects({
  projectAccess,
  member,
}: {
  projectAccess: MembersProjectAccess;
  member: MembersListMember;
}) {
  const intl = useIntl();
  if (projectAccess.status === "loading") {
    return <Skeleton height={4} width={16} />;
  }
  if (projectAccess.status === "error") {
    return <ValueLoadError onRetry={projectAccess.onRetry} />;
  }
  const summary = projectAccess.byWorkosUserId[member.workosUserId];
  if (!summary) {
    return <NoValue label={intl.formatMessage(membersPageContentMessages.noProjects)} />;
  }
  if (summary.allProjects) {
    return (
      <Text tagName="span" size="small" tone="subtle">
        <FormattedMessage {...membersPageContentMessages.allProjects} />
      </Text>
    );
  }
  return (
    <Button
      type="button"
      variant="link"
      underline="always"
      weight="regular"
      aria-label={intl.formatMessage(membersPageContentMessages.projectCountLabel, {
        count: summary.projectCount,
        name: member.displayName,
      })}
      onClick={() => projectAccess.onOpen(member)}
    >
      <FormattedMessage
        {...membersPageContentMessages.projectCount}
        values={{ count: summary.projectCount }}
      />
    </Button>
  );
}

function MemberLastActive({
  lastActive,
  workosUserId,
}: {
  lastActive: MembersLastActive;
  workosUserId: string;
}) {
  if (lastActive.status === "loading") return <Skeleton height={4} width={16} />;
  const lastActiveAt = lastActive.byWorkosUserId[workosUserId];
  if (!lastActiveAt) return <FormattedMessage {...membersPageContentMessages.noRecentActivity} />;
  return <RelativeTime value={lastActiveAt} />;
}

/** What people can do with a member, or null when there is nothing. */
export function memberMenuItems({
  contributionsLink,
  member,
  onChangeRole,
  onRemove,
  onLeave,
}: {
  /** Opens what this person did, for people who have joined. */
  contributionsLink: (userId: string) => ReactElement;
  member: MembersListMember;
  onChangeRole: (member: MembersListMember) => void;
  onRemove: (member: MembersListMember) => void;
  /** Set on the signed-in person's own row. */
  onLeave?: () => void;
}) {
  const canUpdateRole = member.canUpdateRole === true;
  const canRemove = member.canRemove === true;
  const isPending = (member.status ?? "active") === "invited";
  const contributions = member.userId && !isPending ? contributionsLink(member.userId) : null;
  const hasFirstGroup = contributions !== null || canUpdateRole;

  if (!hasFirstGroup && !canRemove && !onLeave) return null;

  return (
    <>
      {contributions ? (
        <DropdownMenuItem render={contributions}>
          <ChartBarIcon />
          <FormattedMessage {...membersPageContentMessages.viewContributions} />
        </DropdownMenuItem>
      ) : null}
      {canUpdateRole ? (
        <DropdownMenuItem onClick={() => onChangeRole(member)}>
          <IdentificationBadgeIcon />
          <FormattedMessage {...membersPageContentMessages.changeRole} />
        </DropdownMenuItem>
      ) : null}
      {hasFirstGroup && (canRemove || onLeave) ? <DropdownMenuSeparator /> : null}
      {canRemove ? (
        <DropdownMenuItem variant="destructive" onClick={() => onRemove(member)}>
          <UserMinusIcon />
          {isPending ? (
            <FormattedMessage {...membersPageContentMessages.revokeInvitationMenu} />
          ) : (
            <FormattedMessage {...membersPageContentMessages.removeMemberMenu} />
          )}
        </DropdownMenuItem>
      ) : null}
      {onLeave ? (
        <DropdownMenuItem variant="destructive" onClick={onLeave}>
          <SignOutIcon />
          <FormattedMessage {...membersPageContentMessages.leaveWorkspaceMenu} />
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

/** Where a `DoneMark` shows in the list: beside a member's name, or beside their role. */
export function memberPlace(email: string, part: "name" | "role" = "name") {
  return `${part}:${email.toLowerCase()}`;
}

/** The columns of the members of a workspace. */
export function useMembersColumns({
  done,
  removedMarkAt,
  lastActive,
  projectAccess,
}: {
  done?: DoneMarkState;
  removedMarkAt?: (email: string) => ReactNode;
  lastActive: MembersLastActive | null;
  projectAccess: MembersProjectAccess | null;
}): GroupedTableColumn<MembersListMember>[] {
  const intl = useIntl();
  const showsLastActive = lastActive?.status === "loading" || lastActive?.status === "loaded";

  return [
    {
      id: "name",
      label: intl.formatMessage(membersPageContentMessages.columnMember),
      primary: true,
      loadingShape: "identity",
      sortValue: (member) => member.displayName,
      cell: (member) => (
        <RowName
          leading={
            <PersonAvatar
              userId={member.userId ?? member.workosUserId}
              name={member.displayName}
              avatarUrl={member.avatarUrl}
            />
          }
          name={
            <>
              {member.displayName}
              {member.isCurrentUser ? (
                <>
                  {" · "}
                  <FormattedMessage {...membersPageContentMessages.youBadge} />
                </>
              ) : null}
            </>
          }
          fullName={member.displayName}
          mark={removedMarkAt?.(member.email) ?? done?.markAt(memberPlace(member.email))}
          detail={member.email}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(membersPageContentMessages.columnStatus),
      kind: "status",
      width: "narrow",
      sortValue: (member) => statusSortValue(statusKind(member)),
      cell: (member) => (
        <StatusBadge status={statusKind(member)}>
          {getMembershipStatusLabel(member.status ?? "active", intl)}
        </StatusBadge>
      ),
    },
    {
      id: "role",
      label: intl.formatMessage(membersPageContentMessages.columnRole),
      width: "medium",
      sortValue: (member) => getRoleLabel(member.role, intl),
      cell: (member) => (
        <Row spacing="1u" alignY="center" constrainChildren={false}>
          <RoleText role={member.role} intl={intl} />
          {done?.markAt(memberPlace(member.email, "role"))}
        </Row>
      ),
    },
    ...(projectAccess
      ? [
          {
            id: "projects",
            label: intl.formatMessage(membersPageContentMessages.columnProjects),
            kind: "number" as const,
            width: "compact" as const,
            sortValue: (member: MembersListMember) => {
              const summary = projectAccess.byWorkosUserId[member.workosUserId];
              return summary?.allProjects ? Number.MAX_SAFE_INTEGER : summary?.projectCount;
            },
            cell: (member: MembersListMember) => (
              <MemberProjects projectAccess={projectAccess} member={member} />
            ),
          },
        ]
      : []),
    ...(showsLastActive
      ? [
          {
            id: "last-active",
            label: intl.formatMessage(membersPageContentMessages.columnLastActive),
            kind: "date" as const,
            ...TIME_COLUMN_SIZE,
            sortValue: (member: MembersListMember) => {
              const at = lastActive.byWorkosUserId[member.workosUserId];
              return at ? Date.parse(at) : null;
            },
            cell: (member: MembersListMember) => (
              <MemberLastActive lastActive={lastActive} workosUserId={member.workosUserId} />
            ),
          },
        ]
      : []),
    {
      id: "actions",
      label: intl.formatMessage(membersPageContentMessages.columnActions),
      hideLabel: true,
      actions: true,
      width: "icon",
      align: "end",
      cell: () => <RowMenuButton />,
    },
  ];
}
