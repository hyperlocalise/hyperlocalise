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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  ArrowLeftIcon,
  CheckIcon,
  DotsThreeIcon,
  PlusIcon,
  UserMinusIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { TeamRole } from "@/lib/teams/team.schema";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import { WorkspacePeopleNav } from "../../../_components/workspace-people-nav";
import { PageHeader, WorkspacePageShell } from "../../../_components/workspace-resource-shared";

import { AddTeamMemberDialog } from "./add-team-member-dialog";
import { TeamDialog } from "./team-dialog";
import type { TeamProjectGrant } from "@/lib/go-svc/go-svc-project-grant-api";
import { List, ListItem } from "@/components/ui/list";

import type { OrganizationMemberDirectoryEntry, TeamDetail, TeamMemberRow } from "./teams-api";
import { createTeamFormFromSummary } from "./team-form";
import {
  canRemoveTeamMember,
  isLastVendorTeamManager,
  canUpdateTeamMemberRole,
  getTeamRoleDescription,
  getTeamRoleLabel,
  listAssignableMembers,
  resolveTeamDetailPageState,
} from "./teams-settings-view-model";
import { teamDetailPageViewMessages } from "./team-detail-page-view.messages";

// Static strings so Tailwind sees both layouts.
const TEAM_MEMBERS_GRID = "md:grid-cols-[minmax(0,1fr)_130px]";
const TEAM_MEMBERS_GRID_WITH_ACTIONS = "md:grid-cols-[minmax(0,1fr)_130px_35px]";

function MembersTableHeader({ showActions }: { showActions: boolean }) {
  return (
    <div
      role="row"
      className={cn(
        "hidden gap-3 bg-muted px-3.5 py-2.5 text-xs text-muted-foreground md:grid",
        showActions ? TEAM_MEMBERS_GRID_WITH_ACTIONS : TEAM_MEMBERS_GRID,
      )}
    >
      <div role="columnheader">
        <FormattedMessage {...teamDetailPageViewMessages.columnMember} />
      </div>
      <div role="columnheader">
        <FormattedMessage {...teamDetailPageViewMessages.columnRole} />
      </div>
      {showActions ? (
        <div role="columnheader" className="text-end">
          <VisuallyHidden>
            <FormattedMessage {...teamDetailPageViewMessages.columnActions} />
          </VisuallyHidden>
        </div>
      ) : null}
    </div>
  );
}

const teamRoles: TeamRole[] = ["manager", "member"];

function MemberRowActions({
  member,
  canUpdateRole,
  canRemove,
  isBusy,
  onChangeRole,
  onRemoveMember,
}: {
  member: TeamMemberRow;
  canUpdateRole: boolean;
  canRemove: boolean;
  isBusy: boolean;
  onChangeRole: (member: TeamMemberRow) => void;
  onRemoveMember: (member: TeamMemberRow) => void;
}) {
  const intl = useIntl();

  if (!canUpdateRole && !canRemove) {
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
            className="text-foreground hover:bg-accent"
            aria-label={intl.formatMessage(teamDetailPageViewMessages.actionsForMember, {
              email: member.email,
            })}
            disabled={isBusy}
          />
        }
      >
        <DotsThreeIcon className="size-4" weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {canUpdateRole ? (
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => onChangeRole(member)} disabled={isBusy}>
              <FormattedMessage {...teamDetailPageViewMessages.changeRole} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
        {canUpdateRole && canRemove ? <DropdownMenuSeparator /> : null}
        {canRemove ? (
          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onRemoveMember(member)}
              disabled={isBusy}
            >
              <FormattedMessage {...teamDetailPageViewMessages.removeFromTeam} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ChangeTeamMemberRoleDialog({
  member,
  isSaving,
  isVendorTeam,
  isLastManager,
  onOpenChange,
  onSubmit,
}: {
  member: TeamMemberRow | null;
  isVendorTeam: boolean;
  /** The vendor team's only manager: making them a member leaves its tasks unseen. */
  isLastManager: boolean;
  isSaving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: { workosUserId: string; role: TeamRole }) => void;
}) {
  const intl = useIntl();
  const [role, setRole] = useState<TeamRole>(member?.role ?? "member");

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
              <FormattedMessage {...teamDetailPageViewMessages.changeRoleTitle} />
            </DialogTitle>
            <DialogDescription>
              {member
                ? intl.formatMessage(teamDetailPageViewMessages.changeRoleDescription, {
                    email: member.email,
                  })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel>
              <FormattedMessage {...teamDetailPageViewMessages.roleLabel} />
            </FieldLabel>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as TeamRole)}
              disabled={isSaving}
            >
              <SelectTrigger className="border-border bg-muted">
                <SelectValue>{getTeamRoleLabel(role, intl)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {teamRoles.map((teamRole) => (
                  <SelectItem
                    key={teamRole}
                    value={teamRole}
                    label={getTeamRoleLabel(teamRole, intl)}
                  >
                    {getTeamRoleLabel(teamRole, intl)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>{getTeamRoleDescription(role, intl, isVendorTeam)}</FieldDescription>
            {isLastManager && role !== "manager" ? (
              <FieldDescription className="text-destructive">
                <FormattedMessage {...teamDetailPageViewMessages.lastVendorManagerWarning} />
              </FieldDescription>
            ) : null}
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...teamDetailPageViewMessages.cancel} />
            </Button>
            <Button type="submit" disabled={isSaving || !member || role === member.role}>
              {isSaving ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <CheckIcon data-icon="inline-start" />
              )}
              {isSaving ? (
                <FormattedMessage {...teamDetailPageViewMessages.updatingRole} />
              ) : (
                <FormattedMessage {...teamDetailPageViewMessages.updateRole} />
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TeamDetailPageView({
  organizationSlug,
  team,
  canManageTeams,
  currentUserWorkosId,
  memberDirectory,
  isLoading,
  error,
  isAddMemberOpen,
  isAddingMember,
  isEditOpen,
  isSavingTeam,
  isRemovingMember,
  isUpdatingMemberRole,
  editingMember,
  removingMember,
  onAddMemberOpenChange,
  onEditOpenChange,
  onAddMember,
  onUpdateTeam,
  onUpdateMemberRole,
  onEditingMemberChange,
  onRemoveMember,
  onRemovingMemberChange,
  sharedProjects = [],
}: {
  organizationSlug: string;
  team: TeamDetail | undefined;
  /** Projects shared with this team beyond the ones it owns (project access grants). */
  sharedProjects?: TeamProjectGrant[];
  canManageTeams: boolean;
  currentUserWorkosId: string;
  memberDirectory: OrganizationMemberDirectoryEntry[];
  isLoading: boolean;
  error?: unknown;
  isAddMemberOpen: boolean;
  isAddingMember: boolean;
  isEditOpen: boolean;
  isSavingTeam: boolean;
  isRemovingMember: boolean;
  isUpdatingMemberRole: boolean;
  editingMember: TeamMemberRow | null;
  removingMember: TeamMemberRow | null;
  onAddMemberOpenChange: (open: boolean) => void;
  onEditOpenChange: (open: boolean) => void;
  onAddMember: (input: { workosUserId: string; role: TeamRole }) => void;
  onUpdateTeam: (values: { name: string; slug: string }) => void;
  onUpdateMemberRole: (input: { workosUserId: string; role: TeamRole }) => void;
  onEditingMemberChange: (member: TeamMemberRow | null) => void;
  onRemoveMember: (workosUserId: string) => void;
  onRemovingMemberChange: (member: TeamMemberRow | null) => void;
}) {
  const intl = useIntl();
  const pageState = resolveTeamDetailPageState({
    team,
    canManageTeams,
    currentUserWorkosId,
  });
  const assignableMembers = listAssignableMembers({
    directory: memberDirectory,
    members: pageState.members,
  });

  return (
    <WorkspacePageShell>
      <WorkspacePeopleNav organizationSlug={organizationSlug} />

      <Rows spacing="1.5u">
        <Button
          nativeButton={false}
          render={<OrgNavLink href={`/org/${organizationSlug}/settings/teams`} />}
          variant="link"
          size="sm"
          width="content"
          tone="muted"
          className="gap-1 font-normal hover:no-underline"
        >
          <ArrowLeftIcon />
          <FormattedMessage {...teamDetailPageViewMessages.backToTeams} />
        </Button>

        <PageHeader
          title={team?.name ?? intl.formatMessage(teamDetailPageViewMessages.pageTitleFallback)}
          actions={
            pageState.canManageTeams && team ? (
              <Button
                type="button"
                variant="outline"
                width="full-on-mobile"
                onClick={() => onEditOpenChange(true)}
                disabled={isSavingTeam}
              >
                <FormattedMessage {...teamDetailPageViewMessages.editTeam} />
              </Button>
            ) : null
          }
        />
      </Rows>

      <Box
        tagName="section"
        aria-label={intl.formatMessage(teamDetailPageViewMessages.sectionLabel)}
        minWidth="0"
      >
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Rows spacing="0.5u">
            <Title tagName="h2" typographyRole="section-title" tone="content">
              <FormattedMessage {...teamDetailPageViewMessages.membersHeading} />
            </Title>
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...(team?.isVendor
                  ? teamDetailPageViewMessages.vendorMembersDescription
                  : teamDetailPageViewMessages.membersDescription)}
                values={{
                  invite: (chunks) => (
                    <OrgNavLink
                      href={`/org/${organizationSlug}/settings/members`}
                      className="font-medium text-subtle-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {chunks}
                    </OrgNavLink>
                  ),
                }}
              />
            </Text>
          </Rows>
          {pageState.canManageMembers ? (
            <Button
              type="button"
              onClick={() => onAddMemberOpenChange(true)}
              width="full-on-mobile"
              disabled={isAddingMember}
            >
              <PlusIcon />
              <FormattedMessage {...teamDetailPageViewMessages.addMember} />
            </Button>
          ) : null}
        </div>

        {isLoading ? (
          <Text className="py-8" size="small" tone="subtle">
            <FormattedMessage {...teamDetailPageViewMessages.loading} />
          </Text>
        ) : error ? (
          <Box paddingY="4u">
            <Text tone="critical" size="small" weight="medium">
              <FormattedMessage {...teamDetailPageViewMessages.loadFailed} />
            </Text>
            <Text className="mt-1" size="xsmall" tone="subtle">
              {error instanceof Error
                ? error.message
                : intl.formatMessage(teamDetailPageViewMessages.loadFailedFallback)}
            </Text>
          </Box>
        ) : pageState.members.length === 0 ? (
          <div className="py-10">
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...teamDetailPageViewMessages.emptyTitle} />
            </Text>
            <Text className="mt-2 max-w-xl leading-6" size="small" tone="subtle">
              <FormattedMessage {...teamDetailPageViewMessages.emptyDescription} />
            </Text>
          </div>
        ) : (
          <Box role="table" minWidth="0" overflow="hidden" borderRadius="panel" border="standard">
            <MembersTableHeader showActions={pageState.canManageMembers} />
            {pageState.members.map((member) => {
              const isCurrentUser = member.workosUserId === currentUserWorkosId;
              const canUpdateRole = canUpdateTeamMemberRole({
                member,
                members: pageState.members,
                canManageMembers: pageState.canManageMembers,
                isVendorTeam: team?.isVendor === true,
              });
              const canRemove = canRemoveTeamMember({
                member,
                members: pageState.members,
                canManageMembers: pageState.canManageMembers,
                isVendorTeam: team?.isVendor === true,
              });

              return (
                <div
                  key={member.workosUserId}
                  role="row"
                  className={cn(
                    "group/row grid gap-3 border-t border-border p-3.5 transition-colors hover:bg-muted/40 max-md:nth-2:border-t-0 md:items-center",
                    pageState.canManageMembers ? TEAM_MEMBERS_GRID_WITH_ACTIONS : TEAM_MEMBERS_GRID,
                  )}
                >
                  <Box role="cell" minWidth="0">
                    <Row spacing="1.5u" alignY="center">
                      <Avatar
                        size="sm"
                        aria-hidden
                        className="size-8 shrink-0 rounded-full border-0"
                      >
                        <AvatarFallback
                          className={cn(
                            "rounded-full text-xs font-semibold",
                            identityTintClass(member.workosUserId),
                          )}
                        >
                          {identityInitials(member.email)}
                        </AvatarFallback>
                      </Avatar>
                      <p className="min-w-0 truncate text-sm leading-[18px] font-medium text-foreground">
                        {member.email}
                        {isCurrentUser ? (
                          <>
                            {" · "}
                            <FormattedMessage {...teamDetailPageViewMessages.youBadge} />
                          </>
                        ) : null}
                      </p>
                    </Row>
                  </Box>

                  <Box role="cell" minWidth="0">
                    <div className="flex items-center justify-between gap-3 md:block">
                      <span className="text-xs text-muted-foreground md:hidden">
                        <FormattedMessage {...teamDetailPageViewMessages.columnRole} />
                      </span>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <span className="block max-w-full cursor-default truncate text-sm text-foreground">
                              {getTeamRoleLabel(member.role, intl)}
                            </span>
                          }
                        />
                        <TooltipContent side="bottom" align="start" className="max-w-xs">
                          {getTeamRoleDescription(member.role, intl, team?.isVendor === true)}
                        </TooltipContent>
                      </Tooltip>
                    </div>
                  </Box>

                  <Row role="cell" spacing="0" alignX="end" alignY="center" width="auto">
                    {pageState.canManageMembers ? (
                      <MemberRowActions
                        member={member}
                        canUpdateRole={canUpdateRole}
                        canRemove={canRemove}
                        isBusy={isRemovingMember || isUpdatingMemberRole}
                        onChangeRole={onEditingMemberChange}
                        onRemoveMember={onRemovingMemberChange}
                      />
                    ) : null}
                  </Row>
                </div>
              );
            })}
          </Box>
        )}
      </Box>

      {sharedProjects.length > 0 ? (
        <Rows
          tagName="section"
          aria-label={intl.formatMessage(teamDetailPageViewMessages.sharedProjectsHeading)}
          spacing="1.5u"
          minWidth="0"
        >
          <Title tagName="h2" typographyRole="section-title" tone="content">
            <FormattedMessage {...teamDetailPageViewMessages.sharedProjectsHeading} />
          </Title>
          <Text size="small" tone="subtle">
            <FormattedMessage {...teamDetailPageViewMessages.sharedProjectsDescription} />
          </Text>
          <List variant="divided" frame="outline">
            {sharedProjects.map((shared) => (
              <ListItem key={shared.grantId}>
                <Row
                  spacing="1u"
                  alignX="spaceBetween"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                >
                  <OrgNavLink
                    href={`/org/${organizationSlug}/projects/${shared.projectId}`}
                    className="min-w-0 flex-1 truncate text-sm leading-[18px] text-primary underline-offset-4 hover:underline"
                  >
                    {shared.projectName}
                  </OrgNavLink>
                  <Text tagName="span" size="small" tone="subtle">
                    {shared.locales.length === 0
                      ? intl.formatMessage(teamDetailPageViewMessages.sharedProjectsAllLanguages)
                      : shared.locales.join(", ")}
                  </Text>
                </Row>
              </ListItem>
            ))}
          </List>
        </Rows>
      ) : null}

      {team ? (
        <TeamDialog
          open={isEditOpen}
          mode="edit"
          title={intl.formatMessage(teamDetailPageViewMessages.editTeamTitle)}
          description={intl.formatMessage(teamDetailPageViewMessages.editTeamDescription)}
          initialValues={createTeamFormFromSummary(team)}
          isSaving={isSavingTeam}
          onOpenChange={onEditOpenChange}
          onSubmit={onUpdateTeam}
        />
      ) : null}

      <AddTeamMemberDialog
        open={isAddMemberOpen}
        assignableMembers={assignableMembers}
        isSaving={isAddingMember}
        isVendorTeam={team?.isVendor === true}
        onOpenChange={onAddMemberOpenChange}
        onSubmit={onAddMember}
      />

      <ChangeTeamMemberRoleDialog
        member={editingMember}
        isSaving={isUpdatingMemberRole}
        isVendorTeam={team?.isVendor === true}
        isLastManager={
          editingMember !== null &&
          isLastVendorTeamManager({
            member: editingMember,
            members: pageState.members,
            isVendorTeam: team?.isVendor === true,
          })
        }
        onOpenChange={(open) => {
          if (!open) {
            onEditingMemberChange(null);
          }
        }}
        onSubmit={onUpdateMemberRole}
      />

      <Dialog
        open={removingMember !== null}
        onOpenChange={(open) => !open && onRemovingMemberChange(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...teamDetailPageViewMessages.removeMemberTitle} />
            </DialogTitle>
            <DialogDescription>
              {removingMember
                ? intl.formatMessage(
                    team?.isVendor
                      ? teamDetailPageViewMessages.removeVendorMemberDescription
                      : teamDetailPageViewMessages.removeMemberDescription,
                    {
                      email: removingMember.email,
                    },
                  )
                : ""}
            </DialogDescription>
            {removingMember &&
            isLastVendorTeamManager({
              member: removingMember,
              members: pageState.members,
              isVendorTeam: team?.isVendor === true,
            }) ? (
              <DialogDescription tone="critical">
                <FormattedMessage {...teamDetailPageViewMessages.lastVendorManagerWarning} />
              </DialogDescription>
            ) : null}
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onRemovingMemberChange(null)}>
              <FormattedMessage {...teamDetailPageViewMessages.cancel} />
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!removingMember || isRemovingMember}
              onClick={() => {
                if (removingMember) {
                  onRemoveMember(removingMember.workosUserId);
                }
              }}
            >
              <UserMinusIcon data-icon="inline-start" />
              <FormattedMessage {...teamDetailPageViewMessages.removeMemberConfirm} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspacePageShell>
  );
}
