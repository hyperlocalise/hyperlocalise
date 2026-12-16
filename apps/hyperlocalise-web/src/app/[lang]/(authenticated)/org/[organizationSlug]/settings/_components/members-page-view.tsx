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
  DotsThreeCircleIcon,
  PaperPlaneRightIcon,
  PlusIcon,
  UserMinusIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { TypographyP } from "@/components/ui/typography";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import type { TeamSummaryRow } from "../../teams/_components/teams-api";

import { WorkspacePeopleNav } from "../../_components/workspace-people-nav";
import { PageHeader, WorkspacePageShell } from "../../_components/workspace-resource-shared";

import { membersPageContentMessages } from "./members-page-content.messages";
import {
  getMembershipStatusLabel,
  getRoleBadgeClassName,
  getRoleBadgeVariant,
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
      <div className="flex min-w-0 flex-col gap-0.5 text-start">
        <span className="font-medium">{getRoleLabel(role, intl)}</span>
        <p className="text-pretty text-xs leading-5 wrap-break-word text-muted-foreground">
          {getRoleDescription(role, intl)}
        </p>
      </div>
    </SelectItem>
  );
}

function StatusBadge({
  status,
  intl,
}: {
  status: MembersListMember["status"];
  intl: MembersSettingsIntl;
}) {
  const isPending = status === "invited";

  return (
    <Badge
      variant="outline"
      className={cn(
        "w-fit rounded-full border px-2.5 py-0.5 text-xs font-medium",
        isPending
          ? "border-warning-border bg-warning-muted text-warning"
          : "border-success-border bg-success-muted text-success",
      )}
    >
      {getMembershipStatusLabel(status ?? "active", intl)}
    </Badge>
  );
}

function RoleBadge({
  role,
  intl,
}: {
  role: OrganizationMembershipRole;
  intl: MembersSettingsIntl;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            variant={getRoleBadgeVariant(role)}
            className={cn(
              "h-auto max-w-[12rem] truncate rounded-lg px-3 py-1.5 text-sm",
              getRoleBadgeClassName(role),
            )}
          >
            {getRoleLabel(role, intl)}
          </Badge>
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

// Static strings so Tailwind sees both layouts.
const MEMBERS_GRID = "md:grid-cols-[minmax(0,1.5fr)_9rem_minmax(12rem,1fr)_3rem]";
const MEMBERS_GRID_WITH_LAST_ACTIVE =
  "md:grid-cols-[minmax(0,1.5fr)_9rem_minmax(12rem,1fr)_10rem_3rem]";

function LastActiveHeader({ lastActive }: { lastActive: MembersLastActive }) {
  const intl = useIntl();
  return (
    <div role="columnheader" className="flex items-center gap-2">
      <FormattedMessage {...membersPageContentMessages.columnLastActive} />
      {lastActive.status === "hidden" || lastActive.status === "error" ? (
        <Button
          type="button"
          variant="link"
          size="xs"
          className="h-auto p-0 text-xs normal-case tracking-normal"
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
    </div>
  );
}

function MembersTableHeader({ lastActive }: { lastActive: MembersLastActive | null }) {
  return (
    <div
      role="row"
      className={cn(
        "hidden gap-4 border-b border-border px-1 py-2.5 text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase md:grid",
        lastActive ? MEMBERS_GRID_WITH_LAST_ACTIVE : MEMBERS_GRID,
      )}
    >
      <div role="columnheader">
        <FormattedMessage {...membersPageContentMessages.columnMember} />
      </div>
      <div role="columnheader">
        <FormattedMessage {...membersPageContentMessages.columnStatus} />
      </div>
      <div role="columnheader">
        <FormattedMessage {...membersPageContentMessages.columnRole} />
      </div>
      {lastActive ? <LastActiveHeader lastActive={lastActive} /> : null}
      <div role="columnheader" className="text-end">
        <FormattedMessage {...membersPageContentMessages.columnActions} />
      </div>
    </div>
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
            className="h-auto p-0 md:hidden"
            onClick={lastActive.onShow}
          >
            {lastActive.status === "error" ? (
              <FormattedMessage {...membersPageContentMessages.lastActiveFailed} />
            ) : (
              <FormattedMessage {...membersPageContentMessages.showLastActive} />
            )}
          </Button>
        ) : null}
        <TypographyP
          size="small"
          tone="subtle"
          aria-hidden
          className={cn(lastActive.status !== "loading" && "hidden md:block")}
        >
          —
        </TypographyP>
      </>
    );
  }
  const lastActiveAt = lastActive.byWorkosUserId[workosUserId];
  if (!lastActiveAt) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...membersPageContentMessages.noRecentActivity} />
      </TypographyP>
    );
  }
  return (
    <TypographyP size="small" tone="content">
      <time dateTime={lastActiveAt}>{intl.formatDate(lastActiveAt, { dateStyle: "medium" })}</time>
    </TypographyP>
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
            className="rounded-full text-muted-foreground hover:bg-accent/20 hover:text-foreground"
            aria-label={intl.formatMessage(membersPageContentMessages.actionsForMember, {
              name: member.displayName,
            })}
            disabled={isBusy}
          />
        }
      >
        <DotsThreeCircleIcon className="size-4" />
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
      <DialogContent className="border-border bg-background text-foreground sm:max-w-md">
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
            <Button type="submit" disabled={isSaving || !member || role === member.role}>
              {isSaving ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <CheckIcon data-icon="inline-start" />
              )}
              {isSaving ? (
                <FormattedMessage {...membersPageContentMessages.updatingRole} />
              ) : (
                <FormattedMessage {...membersPageContentMessages.updateRole} />
              )}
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
                nativeButton={false}
                variant="ghost"
                render={<Link href={`/org/${organizationSlug}/members/permissions`} />}
                className="w-full sm:w-fit"
              >
                <FormattedMessage {...membersPageContentMessages.rolePermissions} />
              </Button>
            </Column>
            {canInvite ? (
              <Column width="containedContent">
                <Button
                  type="button"
                  onClick={() => onInviteOpenChange(true)}
                  className="w-full sm:w-fit"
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

      <section
        aria-label={intl.formatMessage(membersPageContentMessages.sectionAriaLabel)}
        className="min-w-0"
      >
        {isLoading ? (
          <TypographyP className="py-8" size="small" tone="subtle">
            <FormattedMessage {...membersPageContentMessages.loading} />
          </TypographyP>
        ) : loadError ? (
          <div className="py-8">
            <TypographyP className="text-destructive" size="small" weight="medium">
              <FormattedMessage {...membersPageContentMessages.loadErrorTitle} />
            </TypographyP>
            <TypographyP className="mt-1" size="xsmall" tone="subtle">
              {loadError}
            </TypographyP>
          </div>
        ) : members.length === 0 ? (
          <div className="py-10">
            <TypographyP size="small" weight="medium" tone="content">
              <FormattedMessage {...membersPageContentMessages.emptyTitle} />
            </TypographyP>
            <TypographyP className="mt-2 max-w-xl leading-6" size="small" tone="subtle">
              <FormattedMessage {...membersPageContentMessages.emptyDescription} />
            </TypographyP>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              role="group"
              aria-label={intl.formatMessage(membersPageContentMessages.filterRole)}
              className="flex min-w-0 flex-wrap items-center gap-1.5 border-b border-border pb-3"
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
            <div role="table" className="min-w-0">
              <MembersTableHeader lastActive={lastActive} />
              {filteredMembers.map((member) => {
                const status = member.status ?? "active";

                return (
                  <div
                    key={member.email}
                    role="row"
                    className={cn(
                      "group/row grid gap-4 border-t border-border px-1 py-4 transition-colors hover:bg-muted/40 md:items-center",
                      lastActive ? MEMBERS_GRID_WITH_LAST_ACTIVE : MEMBERS_GRID,
                    )}
                  >
                    <div role="cell" className="flex min-w-0 items-start gap-3">
                      <MemberAvatar
                        displayName={member.displayName}
                        avatarUrl={member.avatarUrl}
                        identity={member.workosUserId}
                      />
                      <div className="min-w-0">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <TypographyP lineClamp={1} size="small" weight="medium" tone="content">
                            {member.displayName}
                          </TypographyP>
                          {member.isCurrentUser ? (
                            <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                              <FormattedMessage {...membersPageContentMessages.youBadge} />
                            </span>
                          ) : null}
                        </div>
                        <TypographyP className="mt-0.5" lineClamp={1} size="small" tone="subtle">
                          {member.email}
                        </TypographyP>
                      </div>
                    </div>

                    <div role="cell" className="min-w-0">
                      <div className="flex items-center justify-between gap-3 md:block">
                        <span className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase md:hidden">
                          <FormattedMessage {...membersPageContentMessages.columnStatus} />
                        </span>
                        <StatusBadge status={status} intl={intl} />
                      </div>
                    </div>

                    <div role="cell" className="min-w-0">
                      <div className="flex items-center justify-between gap-3 md:block">
                        <span className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase md:hidden">
                          <FormattedMessage {...membersPageContentMessages.columnRole} />
                        </span>
                        <RoleBadge role={member.role} intl={intl} />
                      </div>
                    </div>

                    {lastActive ? (
                      <div role="cell" className="min-w-0">
                        <div className="flex items-center justify-between gap-3 md:block">
                          <span className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase md:hidden">
                            <FormattedMessage {...membersPageContentMessages.columnLastActive} />
                          </span>
                          <MemberLastActive
                            lastActive={lastActive}
                            workosUserId={member.workosUserId}
                          />
                        </div>
                      </div>
                    ) : null}

                    <div role="cell" className="flex items-center justify-end">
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
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <Dialog open={isInviteOpen} onOpenChange={onInviteOpenChange}>
        <DialogContent className="border-border bg-background text-foreground sm:max-w-md">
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
                  <TypographyP className="text-destructive" size="small">
                    {teamsLoadError}
                  </TypographyP>
                ) : inviteTeams.length === 0 && !isLoadingTeams ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...membersPageContentMessages.teamEmptyFallback} />
                  </TypographyP>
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
        <DialogContent className="border-border bg-background text-foreground sm:max-w-md">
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
