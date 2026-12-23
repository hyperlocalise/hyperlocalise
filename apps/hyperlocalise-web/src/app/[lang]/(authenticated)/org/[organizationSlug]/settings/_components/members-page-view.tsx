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
import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckIcon,
  DotsThreeIcon,
  PaperPlaneRightIcon,
  PlusIcon,
  UserMinusIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import type { OrganizationMembershipRole } from "@/lib/database/types";
import type { MemberProjectAccessSummary } from "@/lib/go-svc/go-svc-member-api";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import type { TeamSummaryRow } from "../teams/_components/teams-api";

import { WorkspacePeopleNav } from "../../_components/workspace-people-nav";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspacePageShell } from "../../_components/workspace-resource-shared";

import { membersPageContentMessages } from "./members-page-content.messages";
import {
  getMembershipStatusLabel,
  getRoleDescription,
  getRoleLabel,
  type MembersListMember,
  type MembersSettingsIntl,
} from "./members-settings-view-model";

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
    <Avatar className="size-8 shrink-0 rounded-full border-0 bg-background/60">
      {avatarUrl ? <AvatarImage src={avatarUrl} alt={displayName} /> : null}
      <AvatarFallback
        className={cn("rounded-full text-xs font-semibold", identityTintClass(identity))}
      >
        {identityInitials(displayName)}
      </AvatarFallback>
    </Avatar>
  );
}

function RoleSelectItem({
  role,
  intl,
}: {
  role: OrganizationMembershipRole;
  intl: MembersSettingsIntl;
}) {
  return (
    <SelectItem
      value={role}
      label={getRoleLabel(role, intl)}
      className="items-start py-2 [&>:first-child]:w-full [&>:first-child]:min-w-0 [&>:first-child]:shrink [&>:first-child]:whitespace-normal"
    >
      <Rows spacing="0.25u" minWidth="0" textAlign="start">
        <Text tagName="span" weight="medium" size="inherit">
          {getRoleLabel(role, intl)}
        </Text>
        <Text
          lineHeight="loose"
          wrapStyle="pretty"
          size="xsmall"
          breakBehavior="word"
          tone="subtle"
        >
          {getRoleDescription(role, intl)}
        </Text>
      </Rows>
    </SelectItem>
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
    <span className={cn("text-sm font-medium", isPending ? "text-warning" : "text-success-solid")}>
      {getMembershipStatusLabel(status ?? "active", intl)}
    </span>
  );
}

function RoleText({ role, intl }: { role: OrganizationMembershipRole; intl: MembersSettingsIntl }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="block max-w-full cursor-default truncate text-sm text-foreground">
            {getRoleLabel(role, intl)}
          </span>
        }
      />
      <TooltipContent side="bottom" align="start" className="max-w-xs">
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
  byWorkosUserId: Record<string, MemberProjectAccessSummary>;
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
    return <Spinner className="size-3" />;
  }
  // "—" means no projects for this member, so a failed load must not look like it.
  if (projectAccess.status === "error") {
    return (
      <Button
        type="button"
        variant="link"
        size="xs"
        className="text-sm font-normal text-destructive"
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
      className="text-sm font-normal underline-offset-[3px]"
      aria-label={intl.formatMessage(membersPageContentMessages.projectCountLabel, {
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
        <span aria-hidden>·</span>
      ) : null}
      {lastActive.status === "hidden" || lastActive.status === "error" ? (
        <Button
          type="button"
          variant="link"
          size="xs"
          tone="muted"
          className="text-xs font-normal"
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
      {lastActive.status === "loading" ? <Spinner className="size-3" /> : null}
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
          <Button
            type="button"
            variant="link"
            size="xs"
            className="md:hidden"
            onClick={lastActive.onShow}
          >
            {lastActive.status === "error" ? (
              <FormattedMessage {...membersPageContentMessages.lastActiveFailed} />
            ) : (
              <FormattedMessage {...membersPageContentMessages.showLastActive} />
            )}
          </Button>
        ) : null}
        <span
          aria-hidden
          className={cn(
            "text-sm text-muted-foreground",
            lastActive.status !== "loading" && "hidden md:block",
          )}
        >
          —
        </span>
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
  organizationSlug,
  member,
  canUpdateRole,
  canRemove,
  isBusy,
  onChangeRole,
  onRemove,
  onLeave,
}: {
  organizationSlug: string;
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
  // Reports decides what the viewer may see: someone without finance access sees only their own work.
  const contributionsHref =
    member.userId && !isPending
      ? `/org/${organizationSlug}/reports?${new URLSearchParams({ tab: "contributors", person: member.userId })}`
      : null;

  if (!canUpdateRole && !canRemove && !onLeave && !contributionsHref) {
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
            className="text-foreground hover:bg-accent-muted"
            aria-label={intl.formatMessage(membersPageContentMessages.actionsForMember, {
              name: member.displayName,
            })}
            disabled={isBusy}
          />
        }
      >
        <DotsThreeIcon className="size-4" weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {contributionsHref ? (
          <DropdownMenuGroup>
            <DropdownMenuItem render={<Link href={contributionsHref} />}>
              <FormattedMessage {...membersPageContentMessages.viewContributions} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
        {contributionsHref && (canUpdateRole || canRemove || onLeave) ? (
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

function ChangeMemberRoleDialog({
  member,
  assignableRoles,
  isSaving,
  onOpenChange,
  onSubmit,
}: {
  member: MembersListMember | null;
  assignableRoles: OrganizationMembershipRole[];
  isSaving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: { workosUserId: string; role: OrganizationMembershipRole }) => void;
}) {
  const intl = useIntl();
  const [role, setRole] = useState<OrganizationMembershipRole>(member?.role ?? "member");

  useEffect(() => {
    if (member) {
      setRole(member.role);
    }
  }, [member]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!member || role === member.role) {
      return;
    }

    onSubmit({ workosUserId: member.workosUserId, role });
  }

  return (
    <Dialog
      open={member !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isSaving) {
          return;
        }

        onOpenChange(nextOpen);
      }}
    >
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...membersPageContentMessages.changeRoleTitle} />
            </DialogTitle>
            <DialogDescription>
              {member
                ? intl.formatMessage(membersPageContentMessages.changeRoleDescription, {
                    name: member.displayName,
                  })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel>
              <FormattedMessage {...membersPageContentMessages.roleLabel} />
            </FieldLabel>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as OrganizationMembershipRole)}
              disabled={isSaving}
            >
              <SelectTrigger className="border-border bg-muted">
                <SelectValue>{getRoleLabel(role, intl)}</SelectValue>
              </SelectTrigger>
              <SelectContent className="max-w-sm">
                {assignableRoles.map((assignableRole) => (
                  <RoleSelectItem key={assignableRole} role={assignableRole} intl={intl} />
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>{getRoleDescription(role, intl)}</FieldDescription>
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...membersPageContentMessages.cancel} />
            </Button>
            <Button
              type="submit"
              pending={isSaving}
              pendingLabel={<FormattedMessage {...membersPageContentMessages.updatingRole} />}
              disabled={!member || role === member.role}
            >
              <CheckIcon data-icon="inline-start" />
              <FormattedMessage {...membersPageContentMessages.updateRole} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MembersPageView({
  organizationSlug,
  members,
  assignableRoles,
  canInvite,
  lastActive = null,
  projectAccess = null,
  isLoading,
  loadError,
  isInviteOpen,
  inviteEmail,
  inviteRole,
  inviteTeams,
  inviteTeamId,
  inviteRequiresTeam,
  isLoadingTeams,
  teamsLoadError,
  isInviting,
  removingMember,
  isRemoving,
  editingMember,
  isUpdatingRole,
  onInviteOpenChange,
  onInviteEmailChange,
  onInviteRoleChange,
  onInviteTeamIdChange,
  onInviteSubmit,
  onRemovingMemberChange,
  onRemoveMember,
  onEditingMemberChange,
  onUpdateRole,
  onLeaveWorkspace,
}: {
  organizationSlug: string;
  members: MembersListMember[];
  assignableRoles: OrganizationMembershipRole[];
  canInvite: boolean;
  /** Null hides the column: only people who manage members see it. */
  lastActive?: MembersLastActive | null;
  /** Null hides the column: only people who manage members see it. */
  projectAccess?: MembersProjectAccess | null;
  isLoading: boolean;
  loadError: string | null;
  isInviteOpen: boolean;
  inviteEmail: string;
  inviteRole: OrganizationMembershipRole;
  inviteTeams: TeamSummaryRow[];
  inviteTeamId: string;
  inviteRequiresTeam: boolean;
  isLoadingTeams: boolean;
  teamsLoadError: string | null;
  isInviting: boolean;
  removingMember: MembersListMember | null;
  isRemoving: boolean;
  editingMember: MembersListMember | null;
  isUpdatingRole: boolean;
  onInviteOpenChange: (open: boolean) => void;
  onInviteEmailChange: (email: string) => void;
  onInviteRoleChange: (role: OrganizationMembershipRole) => void;
  onInviteTeamIdChange: (teamId: string) => void;
  onInviteSubmit: (event: React.SyntheticEvent) => void;
  onRemovingMemberChange: (member: MembersListMember | null) => void;
  onRemoveMember: (workosUserId: string) => void;
  onEditingMemberChange: (member: MembersListMember | null) => void;
  onUpdateRole: (input: { workosUserId: string; role: OrganizationMembershipRole }) => void;
  /** Adds Leave workspace to the signed-in person's own row. */
  onLeaveWorkspace?: () => void;
}) {
  const intl = useIntl();
  const [selectedRole, setSelectedRole] = useState<OrganizationMembershipRole | "all">("all");
  const roleOptions = Array.from(new Set(members.map((member) => member.role))).sort(
    (left, right) => getRoleLabel(left, intl).localeCompare(getRoleLabel(right, intl), intl.locale),
  );
  const activeRoleFilter =
    selectedRole !== "all" && !roleOptions.includes(selectedRole) ? "all" : selectedRole;
  const filteredMembers =
    activeRoleFilter === "all"
      ? members
      : members.filter((member) => member.role === activeRoleFilter);

  return (
    <WorkspacePageShell data-testid="page-members">
      <WorkspacePeopleNav organizationSlug={organizationSlug} />

      <PageHeader
        title={intl.formatMessage(membersPageContentMessages.pageTitle)}
        actions={
          <Columns spacing="1u" alignY="center" collapseBelow="small">
            <Column width="containedContent">
              <Button
                variant="ghost"
                render={<Link href={`/org/${organizationSlug}/settings/members/permissions`} />}
                width="full-on-mobile"
              >
                <FormattedMessage {...membersPageContentMessages.rolePermissions} />
              </Button>
            </Column>
            {canInvite ? (
              <Column width="containedContent">
                <Button
                  type="button"
                  onClick={() => onInviteOpenChange(true)}
                  width="full-on-mobile"
                  disabled={isInviting}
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
          <Text className="py-8" size="small" tone="subtle">
            <FormattedMessage {...membersPageContentMessages.loading} />
          </Text>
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
          <div className="flex flex-col gap-2 py-10">
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...membersPageContentMessages.emptyTitle} />
            </Text>
            <Text lineHeight="loose" className="max-w-xl" size="small" tone="subtle">
              <FormattedMessage {...membersPageContentMessages.emptyDescription} />
            </Text>
          </div>
        ) : (
          <Rows spacing="3u">
            <div
              role="group"
              aria-label={intl.formatMessage(membersPageContentMessages.filterRole)}
              className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border py-3.5"
            >
              <span className="me-1 text-xs font-medium text-muted-foreground">
                <FormattedMessage {...membersPageContentMessages.filterRole} />
              </span>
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
            </div>
            <Table layout="fixed" rowHover stackBelow="medium">
              <MembersTableHeader lastActive={lastActive} projectAccess={projectAccess} />
              <TableBody>
                {filteredMembers.map((member) => {
                  const status = member.status ?? "active";

                  return (
                    <TableRow key={member.email}>
                      <TableRowHeader>
                        <Row spacing="1.5u" alignY="center" minWidth="0">
                          <MemberAvatar
                            displayName={member.displayName}
                            avatarUrl={member.avatarUrl}
                            identity={member.workosUserId}
                          />
                          <Rows spacing="0.5u" minWidth="0">
                            <Text lineClamp={1} size="small" weight="medium" tone="content">
                              {member.displayName}
                              {member.isCurrentUser ? (
                                <>
                                  {" · "}
                                  <FormattedMessage {...membersPageContentMessages.youBadge} />
                                </>
                              ) : null}
                            </Text>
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
                        <RoleText role={member.role} intl={intl} />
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
                        <MemberRowActions
                          organizationSlug={organizationSlug}
                          member={member}
                          canUpdateRole={member.canUpdateRole === true}
                          canRemove={member.canRemove === true}
                          isBusy={isRemoving || isUpdatingRole}
                          onChangeRole={onEditingMemberChange}
                          onRemove={onRemovingMemberChange}
                          onLeave={member.isCurrentUser ? onLeaveWorkspace : undefined}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Rows>
        )}
      </Box>

      <Dialog open={isInviteOpen} onOpenChange={onInviteOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...membersPageContentMessages.inviteDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...membersPageContentMessages.inviteDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onInviteSubmit} className="grid gap-4">
            <Field>
              <FieldLabel>
                <FormattedMessage {...membersPageContentMessages.emailLabel} />
              </FieldLabel>
              <Input
                type="email"
                value={inviteEmail}
                onChange={(e) => onInviteEmailChange(e.target.value)}
                placeholder={intl.formatMessage(membersPageContentMessages.emailPlaceholder)}
                className="border-border bg-muted"
                required
              />
            </Field>
            <Field>
              <FieldLabel>
                <FormattedMessage {...membersPageContentMessages.roleLabel} />
              </FieldLabel>
              <Select
                value={inviteRole}
                onValueChange={(value) => onInviteRoleChange(value as OrganizationMembershipRole)}
              >
                <SelectTrigger className="border-border bg-muted">
                  <SelectValue>{getRoleLabel(inviteRole, intl)}</SelectValue>
                </SelectTrigger>
                <SelectContent className="max-w-sm">
                  {assignableRoles.map((role) => (
                    <RoleSelectItem key={role} role={role} intl={intl} />
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>{getRoleDescription(inviteRole, intl)}</FieldDescription>
            </Field>
            {inviteRequiresTeam ? (
              <Field>
                <FieldLabel>
                  <FormattedMessage {...membersPageContentMessages.teamLabel} />
                </FieldLabel>
                {teamsLoadError ? (
                  <Text tone="critical" size="small">
                    {teamsLoadError}
                  </Text>
                ) : inviteTeams.length === 0 && !isLoadingTeams ? (
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...membersPageContentMessages.teamEmptyFallback} />
                  </Text>
                ) : (
                  <Select
                    value={inviteTeamId}
                    onValueChange={(value) => {
                      if (value) {
                        onInviteTeamIdChange(value);
                      }
                    }}
                    disabled={isInviting || isLoadingTeams}
                  >
                    <SelectTrigger className="border-border bg-muted">
                      <SelectValue>
                        {inviteTeams.find((team) => team.id === inviteTeamId)?.name ??
                          intl.formatMessage(membersPageContentMessages.loading)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {inviteTeams.map((team) => (
                        <SelectItem key={team.id} value={team.id} label={team.name}>
                          {team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {inviteTeams.length > 0 ? (
                  <FieldDescription>
                    <FormattedMessage {...membersPageContentMessages.teamDescription} />
                  </FieldDescription>
                ) : null}
              </Field>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onInviteOpenChange(false)}>
                <FormattedMessage {...membersPageContentMessages.cancel} />
              </Button>
              <Button
                type="submit"
                disabled={
                  isInviting || (inviteRequiresTeam && (isLoadingTeams || Boolean(teamsLoadError)))
                }
              >
                <PaperPlaneRightIcon data-icon="inline-start" />
                <FormattedMessage {...membersPageContentMessages.sendInvitation} />
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ChangeMemberRoleDialog
        member={editingMember}
        assignableRoles={assignableRoles}
        isSaving={isUpdatingRole}
        onOpenChange={(open) => {
          if (!open) {
            onEditingMemberChange(null);
          }
        }}
        onSubmit={onUpdateRole}
      />

      <Dialog
        open={removingMember !== null}
        onOpenChange={(open) => !open && onRemovingMemberChange(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {removingMember?.status === "invited" ? (
                <FormattedMessage {...membersPageContentMessages.revokeInvitation} />
              ) : (
                <FormattedMessage {...membersPageContentMessages.removeMember} />
              )}
            </DialogTitle>
            <DialogDescription>
              {removingMember
                ? removingMember.status === "invited"
                  ? intl.formatMessage(membersPageContentMessages.revokeDialogDescription, {
                      email: removingMember.email,
                    })
                  : intl.formatMessage(membersPageContentMessages.removeDialogDescription, {
                      name: removingMember.displayName,
                    })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onRemovingMemberChange(null)}>
              <FormattedMessage {...membersPageContentMessages.cancel} />
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!removingMember || isRemoving}
              onClick={() => {
                if (removingMember) {
                  onRemoveMember(removingMember.workosUserId);
                }
              }}
            >
              <UserMinusIcon data-icon="inline-start" />
              {removingMember?.status === "invited" ? (
                <FormattedMessage {...membersPageContentMessages.revokeInvitation} />
              ) : (
                <FormattedMessage {...membersPageContentMessages.removeMember} />
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspacePageShell>
  );
}
