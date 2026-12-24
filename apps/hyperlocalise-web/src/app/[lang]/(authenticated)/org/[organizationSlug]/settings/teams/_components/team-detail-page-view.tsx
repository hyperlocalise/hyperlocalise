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
import type { ReactNode } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { DotsThreeIcon, PlusIcon, UserMinusIcon } from "@phosphor-icons/react";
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
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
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

import { ChangeRoleDialog } from "../../_components/change-role-dialog";
import { TeamRoleSelect } from "../../_components/role-selects";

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
  isLoadingDirectory = false,
  directoryError = null,
  isEditOpen,
  isSavingTeam,
  teamFailure,
  roleFailure,
  isRemovingMember,
  isUpdatingMemberRole,
  editingMember,
  removingMember,
  onAddMemberOpenChange,
  onEditOpenChange,
  onAddMember,
  onMembersAdded,
  onRetryDirectory,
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
  /** The people who can be added are on their way. */
  isLoadingDirectory?: boolean;
  directoryError?: string | null;
  isEditOpen: boolean;
  isSavingTeam: boolean;
  /** Why the last save of the team dialog didn't work. */
  teamFailure?: ReactNode;
  /** Why the role of `editingMember` couldn't change. */
  roleFailure?: ReactNode;
  isRemovingMember: boolean;
  isUpdatingMemberRole: boolean;
  editingMember: TeamMemberRow | null;
  removingMember: TeamMemberRow | null;
  onAddMemberOpenChange: (open: boolean) => void;
  onEditOpenChange: (open: boolean) => void;
  onAddMember: (input: { workosUserId: string; role: TeamRole }) => Promise<unknown>;
  onMembersAdded: (workosUserIds: string[]) => void;
  onRetryDirectory?: () => void;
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
  const isVendorTeam = team?.isVendor === true;
  const roleLabel = intl.formatMessage(teamDetailPageViewMessages.roleLabel);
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
        isLoading={isLoadingDirectory}
        loadError={directoryError}
        isVendorTeam={isVendorTeam}
        onOpenChange={onAddMemberOpenChange}
        onRetry={onRetryDirectory}
        onAdd={onAddMember}
        onAdded={onMembersAdded}
      />

      <ChangeRoleDialog<TeamRole>
        person={
          editingMember ? { name: editingMember.email, userId: editingMember.workosUserId } : null
        }
        role={editingMember?.role ?? "member"}
        title={<FormattedMessage {...teamDetailPageViewMessages.changeRoleTitle} />}
        description={intl.formatMessage(teamDetailPageViewMessages.changeRoleDescription, {
          email: editingMember?.email ?? "",
        })}
        roleLabel={roleLabel}
        roleHelp={(role) => getTeamRoleDescription(role, intl, isVendorTeam)}
        roleSelect={(props) => (
          <TeamRoleSelect {...props} label={roleLabel} isVendorTeam={isVendorTeam} />
        )}
        warning={(role) =>
          role !== "manager" &&
          editingMember !== null &&
          isLastVendorTeamManager({
            member: editingMember,
            members: pageState.members,
            isVendorTeam,
          }) ? (
            <FormattedMessage {...teamDetailPageViewMessages.lastVendorManagerWarning} />
          ) : null
        }
        submitLabel={<FormattedMessage {...teamDetailPageViewMessages.updateRole} />}
        isSaving={isUpdatingMemberRole}
        failure={roleFailure}
        onOpenChange={(open) => {
          if (!open) {
            onEditingMemberChange(null);
          }
        }}
        onSubmit={(role) => {
          if (editingMember) {
            onUpdateMemberRole({ workosUserId: editingMember.workosUserId, role });
          }
        }}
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
