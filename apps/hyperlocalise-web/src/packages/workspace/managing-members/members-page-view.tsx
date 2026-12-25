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
import { useState, type ReactElement, type ReactNode } from "react";
import { DotsThreeIcon, PlusIcon, UserMinusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { identityInitials } from "@/lib/primitives/identity-visuals";

import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";

import { ChangeRoleDialog } from "./change-role-dialog";
import { InviteMemberDialog, type InviteMemberInput } from "./invite-member-dialog";
import { membersPageContentMessages } from "./members-page-view.messages";
import {
  getMembershipStatusLabel,
  getRoleDescription,
  getRoleLabel,
  type MembersListMember,
  type MembersSettingsIntl,
  type InviteTeam,
  type WorkspaceRole,
} from "./members";
import { WorkspaceRoleSelect } from "./workspace-role-select";

function MemberAvatar({
  displayName,
  avatarUrl,
  identity,
}: {
  displayName: string;
  avatarUrl: string | null | undefined;
  identity: string;
}) {
  return (
    <Avatar>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt={displayName} /> : null}
      <AvatarFallback identity={identity}>{identityInitials(displayName)}</AvatarFallback>
    </Avatar>
  );
}

function StatusText({
  status,
  intl,
}: {
  status: MembersListMember["status"];
  intl: MembersSettingsIntl;
}) {
  const isPending = status === "invited";

  return (
    <Text tagName="span" size="small" weight="medium" tone={isPending ? "warn" : "positive"}>
      {getMembershipStatusLabel(status ?? "active", intl)}
    </Text>
  );
}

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
    return <Spinner size="xs" />;
  }
  // "—" means no projects for this member, so a failed load must not look like it.
  if (projectAccess.status === "error") {
    return (
      <Button
        type="button"
        variant="link"
        size="sm"
        tone="critical"
        weight="regular"
        onClick={projectAccess.onRetry}
      >
        <FormattedMessage {...membersPageContentMessages.projectsFailed} />
      </Button>
    );
  }
  const summary = projectAccess.byWorkosUserId[member.workosUserId];
  if (!summary) {
    return (
      <Text tagName="span" size="small" tone="subtle">
        —
      </Text>
    );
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

function LastActiveHeader({ lastActive }: { lastActive: MembersLastActive }) {
  const intl = useIntl();
  return (
    <Row spacing="0.5u" alignY="center" width="auto">
      <FormattedMessage {...membersPageContentMessages.columnLastActive} />
      {lastActive.status === "hidden" || lastActive.status === "error" ? (
        <Text tagName="span" size="inherit" aria-hidden>
          ·
        </Text>
      ) : null}
      {lastActive.status === "hidden" || lastActive.status === "error" ? (
        <Button
          type="button"
          variant="link"
          size="xs"
          tone="muted"
          weight="regular"
          aria-label={intl.formatMessage(membersPageContentMessages.showLastActiveLabel)}
          onClick={lastActive.onShow}
        >
          {lastActive.status === "error" ? (
            <FormattedMessage {...membersPageContentMessages.lastActiveFailed} />
          ) : (
            <FormattedMessage {...membersPageContentMessages.showLastActive} />
          )}
        </Button>
      ) : null}
      {lastActive.status === "loading" ? <Spinner size="xs" /> : null}
    </Row>
  );
}

function MembersTableHeader({
  lastActive,
  projectAccess,
}: {
  lastActive: MembersLastActive | null;
  projectAccess: MembersProjectAccess | null;
}) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead>
          <FormattedMessage {...membersPageContentMessages.columnMember} />
        </TableHead>
        <TableHead width="narrow">
          <FormattedMessage {...membersPageContentMessages.columnStatus} />
        </TableHead>
        <TableHead width="compact">
          <FormattedMessage {...membersPageContentMessages.columnRole} />
        </TableHead>
        {projectAccess ? (
          <TableHead width="narrow">
            <FormattedMessage {...membersPageContentMessages.columnProjects} />
          </TableHead>
        ) : null}
        {lastActive ? (
          <TableHead width="compact">
            <LastActiveHeader lastActive={lastActive} />
          </TableHead>
        ) : null}
        <TableHead width="icon" align="end" hideLabel>
          <FormattedMessage {...membersPageContentMessages.columnActions} />
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function MemberLastActive({
  lastActive,
  workosUserId,
}: {
  lastActive: MembersLastActive;
  workosUserId: string;
}) {
  const intl = useIntl();
  if (lastActive.status !== "loaded") {
    return (
      <>
        {/* The header holds the Show button; on small screens it is hidden, so each row has one. */}
        {lastActive.status === "hidden" || lastActive.status === "error" ? (
          <Box tagName="span" hideAbove="medium">
            <Button type="button" variant="link" size="xs" onClick={lastActive.onShow}>
              {lastActive.status === "error" ? (
                <FormattedMessage {...membersPageContentMessages.lastActiveFailed} />
              ) : (
                <FormattedMessage {...membersPageContentMessages.showLastActive} />
              )}
            </Button>
          </Box>
        ) : null}
        <Box
          tagName="span"
          aria-hidden
          textSize="small"
          textTone="subtle"
          hideBelow={lastActive.status === "loading" ? undefined : "medium"}
        >
          —
        </Box>
      </>
    );
  }
  const lastActiveAt = lastActive.byWorkosUserId[workosUserId];
  if (!lastActiveAt) {
    return (
      <Text tagName="span" size="small" tone="subtle">
        <FormattedMessage {...membersPageContentMessages.noRecentActivity} />
      </Text>
    );
  }
  return (
    <time dateTime={lastActiveAt} className="text-sm text-muted-foreground">
      {intl.formatDate(lastActiveAt, { dateStyle: "medium" })}
    </time>
  );
}

function MemberRowActions({
  contributionsLink,
  member,
  canUpdateRole,
  canRemove,
  isBusy,
  onChangeRole,
  onRemove,
  onLeave,
}: {
  /** Opens what this person did, for people who have joined. */
  contributionsLink: (userId: string) => ReactElement;
  member: MembersListMember;
  canUpdateRole: boolean;
  canRemove: boolean;
  isBusy: boolean;
  onChangeRole: (member: MembersListMember) => void;
  onRemove: (member: MembersListMember) => void;
  /** Set on the signed-in person's own row. */
  onLeave?: () => void;
}) {
  const intl = useIntl();
  const isPending = (member.status ?? "active") === "invited";
  const contributions = member.userId && !isPending ? contributionsLink(member.userId) : null;

  if (!canUpdateRole && !canRemove && !onLeave && !contributions) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={intl.formatMessage(membersPageContentMessages.actionsForMember, {
              name: member.displayName,
            })}
            disabled={isBusy}
          />
        }
      >
        <DotsThreeIcon className="size-4" weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {contributions ? (
          <DropdownMenuGroup>
            <DropdownMenuItem render={contributions}>
              <FormattedMessage {...membersPageContentMessages.viewContributions} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
        {contributions && (canUpdateRole || canRemove || onLeave) ? (
          <DropdownMenuSeparator />
        ) : null}
        {canUpdateRole ? (
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => onChangeRole(member)} disabled={isBusy}>
              <FormattedMessage {...membersPageContentMessages.changeRole} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
        {canUpdateRole && canRemove ? <DropdownMenuSeparator /> : null}
        {canRemove ? (
          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onRemove(member)}
              disabled={isBusy}
            >
              {isPending ? (
                <FormattedMessage {...membersPageContentMessages.revokeInvitationMenu} />
              ) : (
                <FormattedMessage {...membersPageContentMessages.removeMemberMenu} />
              )}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
        {onLeave ? (
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onClick={onLeave} disabled={isBusy}>
              <FormattedMessage {...membersPageContentMessages.leaveWorkspaceMenu} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Where a `DoneMark` shows in the list: beside a member's name, or beside their role. */
export function memberPlace(email: string, part: "name" | "role" = "name") {
  return `${part}:${email.toLowerCase()}`;
}

export function MembersPageView({
  navigation,
  permissionsLink,
  contributionsLink,
  members,
  done,
  removedMarkAt,
  assignableRoles,
  canInvite,
  lastActive = null,
  projectAccess = null,
  isLoading,
  loadError,
  isInviteOpen,
  inviteTeams,
  defaultInviteTeamId,
  isLoadingTeams,
  teamsLoadError,
  seesEveryTeam,
  removingMember,
  isRemoving,
  editingMember,
  isUpdatingRole,
  roleFailure,
  removeFailure,
  onInviteOpenChange,
  onInvite,
  onInvited,
  onRemovingMemberChange,
  onRemoveMember,
  onEditingMemberChange,
  onUpdateRole,
  onLeaveWorkspace,
}: {
  /** The switch between Teams and Members. */
  navigation?: ReactNode;
  permissionsLink: ReactElement;
  /** Opens what a member did. */
  contributionsLink: (userId: string) => ReactElement;
  members: MembersListMember[];
  /** What just worked, by `memberPlace`. */
  done?: DoneMarkState;
  /** The `markAt` of `useRemovedRow`, by email. */
  removedMarkAt?: (email: string) => ReactNode;
  assignableRoles: WorkspaceRole[];
  canInvite: boolean;
  /** Null hides the column: only people who manage members see it. */
  lastActive?: MembersLastActive | null;
  /** Null hides the column: only people who manage members see it. */
  projectAccess?: MembersProjectAccess | null;
  isLoading: boolean;
  loadError: string | null;
  isInviteOpen: boolean;
  inviteTeams: InviteTeam[];
  /** The team that is chosen when the dialog opens. */
  defaultInviteTeamId: string;
  isLoadingTeams: boolean;
  teamsLoadError: string | null;
  /** Whether people with this role see every team, so that they don't need to join one. */
  seesEveryTeam: (role: WorkspaceRole) => boolean;
  removingMember: MembersListMember | null;
  isRemoving: boolean;
  editingMember: MembersListMember | null;
  isUpdatingRole: boolean;
  /** Why the role of `editingMember` couldn't change. */
  roleFailure?: ReactNode;
  /** Why the person or invitation is still there. */
  removeFailure?: ReactNode;
  onInviteOpenChange: (open: boolean) => void;
  onInvite: (input: InviteMemberInput) => Promise<unknown>;
  onInvited: (emails: string[]) => void;
  onRemovingMemberChange: (member: MembersListMember | null) => void;
  onRemoveMember: (workosUserId: string) => void;
  onEditingMemberChange: (member: MembersListMember | null) => void;
  onUpdateRole: (input: { workosUserId: string; role: WorkspaceRole }) => void;
  /** Adds Leave workspace to the signed-in person's own row. */
  onLeaveWorkspace?: () => void;
}) {
  const intl = useIntl();
  const roleLabel = intl.formatMessage(membersPageContentMessages.roleLabel);
  const [selectedRole, setSelectedRole] = useState<WorkspaceRole | "all">("all");
  const roleOptions = Array.from(new Set(members.map((member) => member.role))).sort(
    (left, right) => getRoleLabel(left, intl).localeCompare(getRoleLabel(right, intl), intl.locale),
  );
  const activeRoleFilter =
    selectedRole !== "all" && !roleOptions.includes(selectedRole) ? "all" : selectedRole;
  const filteredMembers =
    activeRoleFilter === "all"
      ? members
      : members.filter(
          (member) =>
            member.role === activeRoleFilter ||
            // A new member or role can fall outside the filter. Show it while it says so.
            done?.markAt(memberPlace(member.email)) ||
            done?.markAt(memberPlace(member.email, "role")),
        );

  return (
    <PageShell data-testid="page-members">
      {navigation}

      <PageHeader
        title={intl.formatMessage(membersPageContentMessages.pageTitle)}
        actions={
          <Columns spacing="1u" alignY="center" collapseBelow="small">
            <Column width="containedContent">
              <Button variant="ghost" render={permissionsLink} width="full-on-mobile">
                <FormattedMessage {...membersPageContentMessages.rolePermissions} />
              </Button>
            </Column>
            {canInvite ? (
              <Column width="containedContent">
                <Button
                  type="button"
                  onClick={() => onInviteOpenChange(true)}
                  width="full-on-mobile"
                >
                  <PlusIcon />
                  <FormattedMessage {...membersPageContentMessages.inviteMember} />
                </Button>
              </Column>
            ) : null}
          </Columns>
        }
      />

      <Box
        tagName="section"
        aria-label={intl.formatMessage(membersPageContentMessages.sectionAriaLabel)}
        minWidth="0"
      >
        {isLoading ? (
          <Box paddingY="4u">
            <Text size="small" tone="subtle">
              <FormattedMessage {...membersPageContentMessages.loading} />
            </Text>
          </Box>
        ) : loadError ? (
          <Box display="flex" flexDirection="column" spacing="0.5u" paddingY="4u">
            <Text tone="critical" size="small" weight="medium">
              <FormattedMessage {...membersPageContentMessages.loadErrorTitle} />
            </Text>
            <Text size="xsmall" tone="subtle">
              {loadError}
            </Text>
          </Box>
        ) : members.length === 0 ? (
          <Box display="flex" flexDirection="column" spacing="1u" paddingY="5u">
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...membersPageContentMessages.emptyTitle} />
            </Text>
            <Text maxWidth="36rem" lineHeight="loose" size="small" tone="subtle">
              <FormattedMessage {...membersPageContentMessages.emptyDescription} />
            </Text>
          </Box>
        ) : (
          <Rows spacing="3u">
            <Box
              role="group"
              aria-label={intl.formatMessage(membersPageContentMessages.filterRole)}
              display="flex"
              flexWrap="wrap"
              minWidth="0"
              alignY="center"
              spacing="1u"
              border="bottom"
              paddingY="1.5u"
            >
              <Box
                tagName="span"
                paddingEnd="0.5u"
                textSize="xsmall"
                textWeight="medium"
                textTone="subtle"
              >
                <FormattedMessage {...membersPageContentMessages.filterRole} />
              </Box>
              <Button
                type="button"
                variant="pill"
                size="compact"
                aria-pressed={activeRoleFilter === "all"}
                onClick={() => setSelectedRole("all")}
              >
                <FormattedMessage {...membersPageContentMessages.allRoles} />
              </Button>
              {roleOptions.map((role) => (
                <Button
                  key={role}
                  type="button"
                  variant="pill"
                  size="compact"
                  aria-pressed={activeRoleFilter === role}
                  onClick={() => setSelectedRole(role)}
                >
                  {getRoleLabel(role, intl)}
                </Button>
              ))}
            </Box>
            <Table layout="fixed" rowHover stackBelow="medium">
              <MembersTableHeader lastActive={lastActive} projectAccess={projectAccess} />
              <TableBody>
                {filteredMembers.map((member) => {
                  const status = member.status ?? "active";
                  const removedMark = removedMarkAt?.(member.email);

                  return (
                    <TableRow
                      key={member.email}
                      flash={Boolean(done?.markAt(memberPlace(member.email)))}
                    >
                      <TableRowHeader>
                        <Row spacing="1.5u" alignY="center" minWidth="0">
                          <MemberAvatar
                            displayName={member.displayName}
                            avatarUrl={member.avatarUrl}
                            identity={member.workosUserId}
                          />
                          <Rows spacing="0.5u" minWidth="0">
                            <Row
                              spacing="1u"
                              spacingY="0.5u"
                              alignY="center"
                              wrap="wrap"
                              constrainChildren={false}
                            >
                              <Text lineClamp={1} size="small" weight="medium" tone="content">
                                {member.displayName}
                                {member.isCurrentUser ? (
                                  <>
                                    {" · "}
                                    <FormattedMessage {...membersPageContentMessages.youBadge} />
                                  </>
                                ) : null}
                              </Text>
                              {removedMark ?? done?.markAt(memberPlace(member.email))}
                            </Row>
                            <Text lineClamp={1} size="small" tone="subtle">
                              {member.email}
                            </Text>
                          </Rows>
                        </Row>
                      </TableRowHeader>

                      <TableCell
                        label={<FormattedMessage {...membersPageContentMessages.columnStatus} />}
                      >
                        <StatusText status={status} intl={intl} />
                      </TableCell>

                      <TableCell
                        label={<FormattedMessage {...membersPageContentMessages.columnRole} />}
                      >
                        <Row
                          spacing="1u"
                          spacingY="0.5u"
                          alignY="center"
                          wrap="wrap"
                          constrainChildren={false}
                        >
                          <RoleText role={member.role} intl={intl} />
                          {done?.markAt(memberPlace(member.email, "role"))}
                        </Row>
                      </TableCell>

                      {projectAccess ? (
                        <TableCell
                          label={
                            <FormattedMessage {...membersPageContentMessages.columnProjects} />
                          }
                        >
                          <MemberProjects projectAccess={projectAccess} member={member} />
                        </TableCell>
                      ) : null}

                      {lastActive ? (
                        <TableCell
                          label={
                            <FormattedMessage {...membersPageContentMessages.columnLastActive} />
                          }
                        >
                          <MemberLastActive
                            lastActive={lastActive}
                            workosUserId={member.workosUserId}
                          />
                        </TableCell>
                      ) : null}

                      <TableCell align="end">
                        {removedMark ? null : (
                          <MemberRowActions
                            contributionsLink={contributionsLink}
                            member={member}
                            canUpdateRole={member.canUpdateRole === true}
                            canRemove={member.canRemove === true}
                            isBusy={isRemoving || isUpdatingRole}
                            onChangeRole={onEditingMemberChange}
                            onRemove={onRemovingMemberChange}
                            onLeave={member.isCurrentUser ? onLeaveWorkspace : undefined}
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Rows>
        )}
      </Box>

      <InviteMemberDialog
        open={isInviteOpen}
        assignableRoles={assignableRoles}
        teams={inviteTeams}
        defaultTeamId={defaultInviteTeamId}
        isLoadingTeams={isLoadingTeams}
        teamsLoadError={teamsLoadError}
        seesEveryTeam={seesEveryTeam}
        onOpenChange={onInviteOpenChange}
        onInvite={onInvite}
        onInvited={onInvited}
      />

      <ChangeRoleDialog<WorkspaceRole>
        person={
          editingMember
            ? {
                name: editingMember.displayName,
                userId: editingMember.workosUserId,
                avatarUrl: editingMember.avatarUrl,
              }
            : null
        }
        email={editingMember?.email}
        role={editingMember?.role ?? "member"}
        title={<FormattedMessage {...membersPageContentMessages.changeRoleTitle} />}
        description={intl.formatMessage(membersPageContentMessages.changeRoleDescription, {
          name: editingMember?.displayName ?? "",
        })}
        roleLabel={roleLabel}
        roleHelp={(role) => getRoleDescription(role, intl)}
        roleSelect={(props) => (
          <WorkspaceRoleSelect {...props} label={roleLabel} roles={assignableRoles} />
        )}
        submitLabel={<FormattedMessage {...membersPageContentMessages.updateRole} />}
        isSaving={isUpdatingRole}
        failure={roleFailure}
        onOpenChange={(open) => {
          if (!open) {
            onEditingMemberChange(null);
          }
        }}
        onSubmit={(role) => {
          if (editingMember) {
            onUpdateRole({ workosUserId: editingMember.workosUserId, role });
          }
        }}
      />

      <DeleteDialog
        open={removingMember !== null}
        onOpenChange={(open) => !open && onRemovingMemberChange(null)}
        title={
          <FormattedMessage
            {...(removingMember?.status === "invited"
              ? membersPageContentMessages.revokeTitle
              : membersPageContentMessages.removeTitle)}
            values={{ name: removingMember?.displayName ?? "", email: removingMember?.email ?? "" }}
          />
        }
        description={
          <FormattedMessage
            {...(removingMember?.status === "invited"
              ? membersPageContentMessages.revokeDialogDescription
              : membersPageContentMessages.removeDialogDescription)}
          />
        }
        warning={
          <FormattedMessage
            {...(removingMember?.status === "invited"
              ? membersPageContentMessages.revokeWarning
              : membersPageContentMessages.removeWarning)}
          />
        }
        icon={UserMinusIcon}
        confirmLabel={
          <FormattedMessage
            {...(removingMember?.status === "invited"
              ? membersPageContentMessages.revokeInvitation
              : membersPageContentMessages.removeMember)}
          />
        }
        pending={isRemoving}
        failure={removeFailure}
        onConfirm={() => {
          if (removingMember) onRemoveMember(removingMember.workosUserId);
        }}
      />
    </PageShell>
  );
}
