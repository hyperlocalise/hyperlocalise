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
import { type FormEvent, useEffect, useState, type ReactNode } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { CheckIcon, DotsThreeIcon, PlusIcon, UserMinusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { TeamRole } from "@/lib/teams/team.schema";
import { AiSwitch } from "@/components/ai-switch/ai-switch";
import { aiSwitchMessages } from "@/components/ai-switch/ai-switch.messages";
import { SettingsSection } from "@/components/settings/settings-section";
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
import type { DoneMarkState } from "@/components/ui/done-mark";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Section } from "@/components/ui/section";
import { Text, Title } from "@/components/ui/typography";
import { identityInitials } from "@/lib/primitives/identity-visuals";

import { WorkspacePeopleNav } from "../../../_components/workspace-people-nav";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";

import { AddTeamMemberDialog } from "./add-team-member-dialog";
import { TeamDialog } from "./team-dialog";
import type { TeamProjectGrant } from "@/lib/go-svc/go-svc-project-grant-api";
import { List, ListItem } from "@/components/ui/list";
import { LanguageList } from "@/components/ui/language";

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

function MembersTableHeader({ showActions }: { showActions: boolean }) {
  return (
    <TableHeader background="muted">
      <TableRow>
        <TableHead>
          <FormattedMessage {...teamDetailPageViewMessages.columnMember} />
        </TableHead>
        <TableHead width="compact">
          <FormattedMessage {...teamDetailPageViewMessages.columnRole} />
        </TableHead>
        {showActions ? (
          <TableHead width="icon" align="end" hideLabel>
            <FormattedMessage {...teamDetailPageViewMessages.columnActions} />
          </TableHead>
        ) : null}
      </TableRow>
    </TableHeader>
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
            aria-label={intl.formatMessage(teamDetailPageViewMessages.actionsForMember, {
              email: member.email,
            })}
            disabled={isBusy}
          />
        }
      >
        <DotsThreeIcon className="size-4" weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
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
              <SelectTrigger>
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
              <FieldDescription tone="critical">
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
            <Button
              type="submit"
              pending={isSaving}
              pendingLabel={<FormattedMessage {...teamDetailPageViewMessages.updatingRole} />}
              disabled={!member || role === member.role}
            >
              <CheckIcon data-icon="inline-start" />
              <FormattedMessage {...teamDetailPageViewMessages.updateRole} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Where a `DoneMark` shows in the list: beside a member's name, or beside their role. */
export function teamMemberPlace(workosUserId: string, part: "name" | "role" = "name") {
  return `${part}:${workosUserId}`;
}

export function TeamDetailPageView({
  organizationSlug,
  team,
  done,
  removedMarkAt,
  canManageTeams,
  currentUserWorkosId,
  memberDirectory,
  isLoading,
  error,
  isAddMemberOpen,
  isAddingMember,
  isEditOpen,
  isSavingTeam,
  teamFailure,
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
  workspaceAiDisabled = false,
  isSavingAiSwitch = false,
  aiSwitchFailure,
  onAiDisabledChange,
}: {
  organizationSlug: string;
  team: TeamDetail | undefined;
  /** What just worked: "team", "ai", or a `teamMemberPlace`. */
  done?: DoneMarkState;
  /** The `markAt` of `useRemovedRow`, by WorkOS user id. */
  removedMarkAt?: (workosUserId: string) => ReactNode;
  /** Projects shared with this team beyond the ones it owns (project access grants). */
  sharedProjects?: TeamProjectGrant[];
  /** AI is off for the whole workspace, which wins over the team's own switch. */
  workspaceAiDisabled?: boolean;
  isSavingAiSwitch?: boolean;
  aiSwitchFailure?: ReactNode;
  onAiDisabledChange?: (aiDisabled: boolean) => void;
  canManageTeams: boolean;
  currentUserWorkosId: string;
  memberDirectory: OrganizationMemberDirectoryEntry[];
  isLoading: boolean;
  error?: unknown;
  isAddMemberOpen: boolean;
  isAddingMember: boolean;
  isEditOpen: boolean;
  isSavingTeam: boolean;
  /** Why the last save of the team dialog didn't work. */
  teamFailure?: ReactNode;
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
    <PageShell>
      <WorkspacePeopleNav organizationSlug={organizationSlug} />

      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...teamDetailPageViewMessages.backToTeams} />,
          link: <OrgNavLink href={`/org/${organizationSlug}/settings/teams`} />,
        }}
        title={team?.name ?? intl.formatMessage(teamDetailPageViewMessages.pageTitleFallback)}
        badge={done?.markAt("team")}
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

      <Box
        tagName="section"
        aria-label={intl.formatMessage(teamDetailPageViewMessages.sectionLabel)}
        minWidth="0"
      >
        <Box
          paddingBottom="1.5u"
          display="flex"
          spacing="1.5u"
          alignY="center"
          alignX="spaceBetween"
          collapseBelow="small"
        >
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
        </Box>

        {isLoading ? (
          <Box paddingY="4u">
            <Text size="small" tone="subtle">
              <FormattedMessage {...teamDetailPageViewMessages.loading} />
            </Text>
          </Box>
        ) : error ? (
          <Box display="flex" flexDirection="column" spacing="0.5u" paddingY="4u">
            <Text tone="critical" size="small" weight="medium">
              <FormattedMessage {...teamDetailPageViewMessages.loadFailed} />
            </Text>
            <Text size="xsmall" tone="subtle">
              {error instanceof Error
                ? error.message
                : intl.formatMessage(teamDetailPageViewMessages.loadFailedFallback)}
            </Text>
          </Box>
        ) : pageState.members.length === 0 ? (
          <Box display="flex" flexDirection="column" spacing="1u" paddingY="5u">
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...teamDetailPageViewMessages.emptyTitle} />
            </Text>
            <Text maxWidth="36rem" lineHeight="loose" size="small" tone="subtle">
              <FormattedMessage {...teamDetailPageViewMessages.emptyDescription} />
            </Text>
          </Box>
        ) : (
          <Table layout="fixed" frame="outline" rowHover stackBelow="medium">
            <MembersTableHeader showActions={pageState.canManageMembers} />
            <TableBody>
              {pageState.members.map((member) => {
                const isCurrentUser = member.workosUserId === currentUserWorkosId;
                const removedMark = removedMarkAt?.(member.workosUserId);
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
                  <TableRow
                    key={member.workosUserId}
                    flash={Boolean(done?.markAt(teamMemberPlace(member.workosUserId)))}
                  >
                    <TableRowHeader>
                      <Row spacing="1.5u" alignY="center">
                        <Avatar aria-hidden>
                          <AvatarFallback identity={member.workosUserId}>
                            {identityInitials(member.email)}
                          </AvatarFallback>
                        </Avatar>
                        <Row
                          spacing="1u"
                          spacingY="0.5u"
                          alignY="center"
                          wrap="wrap"
                          constrainChildren={false}
                        >
                          <Text
                            tagName="p"
                            size="small"
                            minWidth="0"
                            lineClamp={1}
                            weight="medium"
                            tone="content"
                          >
                            {member.email}
                            {isCurrentUser ? (
                              <>
                                {" · "}
                                <FormattedMessage {...teamDetailPageViewMessages.youBadge} />
                              </>
                            ) : null}
                          </Text>
                          {removedMark ?? done?.markAt(teamMemberPlace(member.workosUserId))}
                        </Row>
                      </Row>
                    </TableRowHeader>

                    <TableCell
                      label={<FormattedMessage {...teamDetailPageViewMessages.columnRole} />}
                    >
                      <Row
                        spacing="1u"
                        spacingY="0.5u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                      >
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Text
                                tagName="span"
                                display="block"
                                lineClamp={1}
                                size="small"
                                tone="content"
                              >
                                {getTeamRoleLabel(member.role, intl)}
                              </Text>
                            }
                          />
                          <TooltipContent side="bottom" align="start">
                            {getTeamRoleDescription(member.role, intl, team?.isVendor === true)}
                          </TooltipContent>
                        </Tooltip>
                        {done?.markAt(teamMemberPlace(member.workosUserId, "role"))}
                      </Row>
                    </TableCell>

                    {pageState.canManageMembers ? (
                      <TableCell align="end">
                        <MemberRowActions
                          member={member}
                          canUpdateRole={canUpdateRole && !removedMark}
                          canRemove={canRemove && !removedMark}
                          isBusy={isRemovingMember || isUpdatingMemberRole}
                          onChangeRole={onEditingMemberChange}
                          onRemoveMember={onRemovingMemberChange}
                        />
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Box>

      {sharedProjects.length > 0 ? (
        <Section
          title={<FormattedMessage {...teamDetailPageViewMessages.sharedProjectsHeading} />}
          description={
            <FormattedMessage {...teamDetailPageViewMessages.sharedProjectsDescription} />
          }
        >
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
                    <LanguageList
                      locales={shared.locales}
                      empty={intl.formatMessage(
                        teamDetailPageViewMessages.sharedProjectsAllLanguages,
                      )}
                    />
                  </Text>
                </Row>
              </ListItem>
            ))}
          </List>
        </Section>
      ) : null}

      {/* A vendor team owns no projects, so there is nothing for its switch to cover. */}
      {team && !team.isVendor && onAiDisabledChange ? (
        <SettingsSection title={intl.formatMessage(aiSwitchMessages.sectionTitle)}>
          <AiSwitch
            scope="team"
            aiDisabled={team.aiDisabled}
            offAbove={workspaceAiDisabled ? "workspace" : null}
            canChange={pageState.canManageTeams}
            isSaving={isSavingAiSwitch}
            done={done?.markAt("ai")}
            failure={aiSwitchFailure}
            onChange={onAiDisabledChange}
          />
        </SettingsSection>
      ) : null}

      {team ? (
        <TeamDialog
          open={isEditOpen}
          mode="edit"
          title={intl.formatMessage(teamDetailPageViewMessages.editTeamTitle)}
          description={intl.formatMessage(teamDetailPageViewMessages.editTeamDescription)}
          initialValues={createTeamFormFromSummary(team)}
          isSaving={isSavingTeam}
          failure={teamFailure}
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
    </PageShell>
  );
}
