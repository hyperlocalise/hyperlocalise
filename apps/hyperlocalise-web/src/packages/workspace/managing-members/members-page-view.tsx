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
import { matchesWords, wordsMatcher } from "@/components/ui/search-match-ranges";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { NothingFound } from "@/components/ui/nothing-found";
import { ViewToolbarViews } from "@/components/ui/view-toolbar";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { useState, type ReactElement, type ReactNode } from "react";
import { ClockIcon, PlusIcon, UserMinusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { ListTable } from "@/components/ui/grouped-table";
import { Box } from "@/components/ui/layout/box";
import { PageShell } from "@/components/ui/page-shell";
import { PlanLimitedAction, type PlanLimitProps } from "@/components/ui/plan-limit";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Text } from "@/components/ui/typography";
import { useTableLayout } from "@/components/ui/use-table-layout";

import { ChangeRoleDialog } from "./change-role-dialog";
import { InviteMemberDialog, type InviteMemberInput } from "./invite-member-dialog";
import { membersPageContentMessages } from "./members-page-view.messages";
import {
  getRoleDescription,
  getRoleLabel,
  type InviteTeam,
  type MembersListMember,
  type WorkspaceRole,
} from "./members";
import {
  memberMenuItems,
  memberPlace,
  useMembersColumns,
  type MembersLastActive,
  type MembersProjectAccess,
} from "./members-table";
import { WorkspaceRoleSelect } from "./workspace-role-select";

export function MembersPageView({
  navigation,
  permissionsLink,
  contributionsLink,
  members,
  done,
  removedMarkAt,
  assignableRoles,
  canInvite,
  seats,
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
  /** The seats that are left. Null while it is not known. */
  seats?: PlanLimitProps | null;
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
  const [search, setSearch] = useState("");
  const roleOptions = Array.from(new Set(members.map((member) => member.role))).sort(
    (left, right) => getRoleLabel(left, intl).localeCompare(getRoleLabel(right, intl), intl.locale),
  );
  const activeRoleFilter =
    selectedRole !== "all" && !roleOptions.includes(selectedRole) ? "all" : selectedRole;
  const filteredMembers = members.filter(
    (member) =>
      ((activeRoleFilter === "all" || member.role === activeRoleFilter) &&
        matchesWords(search, [member.displayName, member.email])) ||
      // A new member or role can fall outside the filter. Show it while it says so.
      done?.markAt(memberPlace(member.email)) ||
      done?.markAt(memberPlace(member.email, "role")),
  );
  const hasList = !loadError && (isLoading || members.length > 0);
  const viewLabel = (label: string, people: readonly MembersListMember[]) =>
    isLoading
      ? label
      : intl.formatMessage(membersPageContentMessages.viewCount, {
          label,
          count: intl.formatNumber(people.length),
        });

  const table = useTableLayout("members");
  const columns = useMembersColumns({ done, removedMarkAt, lastActive, projectAccess });

  return (
    <PageShell data-testid="page-members">
      {navigation}

      <ListToolbar
        title={intl.formatMessage(membersPageContentMessages.pageTitle)}
        views={
          hasList ? (
            <ViewToolbarViews
              views={[
                {
                  id: "all",
                  kind: "system",
                  label: viewLabel(
                    intl.formatMessage(membersPageContentMessages.allRoles),
                    members,
                  ),
                },
                ...roleOptions.map((role) => ({
                  id: role,
                  kind: "system" as const,
                  label: viewLabel(
                    getRoleLabel(role, intl),
                    members.filter((member) => member.role === role),
                  ),
                })),
              ]}
              selectedViewId={activeRoleFilter}
              onSelectView={(role) => setSelectedRole(role as WorkspaceRole | "all")}
            />
          ) : undefined
        }
        search={
          hasList
            ? {
                value: search,
                onChange: setSearch,
                placeholder: intl.formatMessage(membersPageContentMessages.searchPlaceholder),
              }
            : undefined
        }
        controls={
          hasList ? (
            <>
              {lastActive?.status === "hidden" || lastActive?.status === "error" ? (
                <Button type="button" variant="quiet" size="compact" onClick={lastActive.onShow}>
                  <ClockIcon data-icon="inline-start" />
                  <FormattedMessage
                    {...(lastActive.status === "error"
                      ? membersPageContentMessages.lastActiveFailed
                      : membersPageContentMessages.showLastActive)}
                  />
                </Button>
              ) : null}
              <TableColumnsMenu columns={columns} table={table} />
            </>
          ) : null
        }
        actions={
          <>
            <Button variant="outline" size="sm" render={permissionsLink}>
              <FormattedMessage {...membersPageContentMessages.rolePermissions} />
            </Button>
            {canInvite ? (
              <PlanLimitedAction planLimit={seats}>
                <Button type="button" size="sm" onClick={() => onInviteOpenChange(true)}>
                  <PlusIcon />
                  <FormattedMessage {...membersPageContentMessages.inviteMember} />
                </Button>
              </PlanLimitedAction>
            ) : null}
          </>
        }
      />

      <Box
        tagName="section"
        aria-label={intl.formatMessage(membersPageContentMessages.sectionAriaLabel)}
        minWidth="0"
      >
        {loadError ? (
          <Box display="flex" flexDirection="column" spacing="0.5u" paddingY="4u">
            <Text tone="critical" size="small" weight="medium">
              <FormattedMessage {...membersPageContentMessages.loadErrorTitle} />
            </Text>
            <Text size="xsmall" tone="subtle">
              {loadError}
            </Text>
          </Box>
        ) : !isLoading && members.length === 0 ? (
          <Box display="flex" flexDirection="column" spacing="1u" paddingY="5u">
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...membersPageContentMessages.emptyTitle} />
            </Text>
            <Text maxWidth="36rem" lineHeight="loose" size="small" tone="subtle">
              <FormattedMessage {...membersPageContentMessages.emptyDescription} />
            </Text>
          </Box>
        ) : !isLoading && filteredMembers.length === 0 ? (
          <NothingFound
            things="members"
            query={search}
            isFiltered={activeRoleFilter !== "all"}
            onClearSearch={() => setSearch("")}
            onClearFilters={() => setSelectedRole("all")}
          />
        ) : (
          <SearchMatchProvider matcher={wordsMatcher(search)}>
            <ListTable
              ariaLabel={intl.formatMessage(membersPageContentMessages.sectionAriaLabel)}
              columns={columns}
              table={table}
              isLoading={isLoading}
              rows={filteredMembers}
              things="members"
              resetKey={`${activeRoleFilter}:${search}`}
              getRowId={(member) => member.email}
              isNewRow={(member) => Boolean(done?.markAt(memberPlace(member.email)))}
              rowMenu={(member) => ({
                label: intl.formatMessage(membersPageContentMessages.actionsForMember, {
                  name: member.displayName,
                }),
                disabled: isRemoving || isUpdatingRole,
                items: removedMarkAt?.(member.email)
                  ? null
                  : memberMenuItems({
                      contributionsLink,
                      member,
                      onChangeRole: onEditingMemberChange,
                      onRemove: onRemovingMemberChange,
                      onLeave: member.isCurrentUser ? onLeaveWorkspace : undefined,
                    }),
              })}
            />
          </SearchMatchProvider>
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
        seats={seats}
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
