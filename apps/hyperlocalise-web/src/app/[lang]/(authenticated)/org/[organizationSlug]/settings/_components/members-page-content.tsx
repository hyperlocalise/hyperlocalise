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
import { useMemo, useState } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { planLimitsQueryKey, usePlanLimit } from "@/components/billing/use-plan-limits";
import { useFailureNotice } from "@/components/ui/failure-notice";

import { createTeamsApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/teams/_components/teams-api";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { hasCapability } from "@/api/auth/policy";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "@/lib/teams/default-workspace-team-constants";

import type { InviteMemberInput } from "@/packages/workspace/managing-members/invite-member-dialog";
import { membersPageContentMessages } from "@/packages/workspace/managing-members/members-page-view.messages";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { WorkspacePeopleNav } from "../../_components/workspace-people-nav";
import { LeaveWorkspaceDialog } from "./leave-workspace-dialog";
import { MemberProjectAccessSheet } from "./member-project-access-sheet";
import { MembersPageView } from "@/packages/workspace/managing-members/members-page-view";
import { memberPlace } from "@/packages/workspace/managing-members/members-table";
import {
  resolveMembersPageState,
  type MembersListMember,
  type MembersListResponse,
} from "@/packages/workspace/managing-members/members";

const membersQueryKey = (organizationSlug: string) => ["workspace-members", organizationSlug];
const teamsQueryKey = (organizationSlug: string) => ["workspace-teams", organizationSlug];
// A vendor team is never offered first: it would shut the invited person out of the workspace.
function resolveDefaultTeamId(teams: { id: string; slug: string; isVendor?: boolean }[]) {
  return (
    teams.find((team) => team.slug === DEFAULT_WORKSPACE_TEAM_SLUG)?.id ??
    teams.find((team) => !team.isVendor)?.id ??
    ""
  );
}

const memberKey = (member: MembersListMember) => member.email;

export function MembersPageContent({
  organizationSlug,
  organizationName,
  isOnlyWorkspace,
}: {
  organizationSlug: string;
  organizationName: string;
  isOnlyWorkspace: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const teamsApi = useMemo(() => createTeamsApi(goSvcClient), [goSvcClient]);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [removingMember, setRemovingMember] = useState<MembersListMember | null>(null);
  const [editingMember, setEditingMember] = useState<MembersListMember | null>(null);
  const [isLeaveOpen, setIsLeaveOpen] = useState(false);
  // Last active reads the activity log, so it loads only when someone asks for it.
  const [showLastActive, setShowLastActive] = useState(false);

  const teamsQuery = useQuery({
    queryKey: teamsQueryKey(organizationSlug),
    queryFn: () => teamsApi.listTeams(organizationSlug),
  });

  const membersQuery = useQuery({
    queryKey: membersQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        return (await goSvcClient.member.list(organizationSlug)) as MembersListResponse;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(membersPageContentMessages.loadFailed)),
          { cause: error },
        );
      }
    },
  });

  const pageState = resolveMembersPageState(membersQuery.data, intl);
  const { assignableRoles, canInvite } = pageState;
  const done = useDoneMark();
  const removed = useRemovedRow(pageState.members, memberKey);
  const memberById = (workosUserId: string) =>
    pageState.members.find((member) => member.workosUserId === workosUserId);

  const lastActiveQuery = useQuery({
    queryKey: [...membersQueryKey(organizationSlug), "last-active"],
    queryFn: async () => (await goSvcClient.member.lastActive(organizationSlug)).lastActive,
    enabled: showLastActive && canInvite,
    staleTime: 60_000,
  });
  // Project counts for people who manage members; one member's projects open in a sheet.
  const projectAccessQuery = useQuery({
    queryKey: [...membersQueryKey(organizationSlug), "project-access"],
    queryFn: async () => (await goSvcClient.member.projectAccess(organizationSlug)).projectAccess,
    enabled: canInvite,
    staleTime: 60_000,
  });
  const [projectAccessMember, setProjectAccessMember] = useState<MembersListMember | null>(null);
  const inviteTeams = useMemo(() => teamsQuery.data ?? [], [teamsQuery.data]);
  const defaultInviteTeamId = resolveDefaultTeamId(inviteTeams);

  const seats = usePlanLimit(organizationSlug, "seats", { enabled: canInvite });
  const refreshSeats = () =>
    queryClient.invalidateQueries({ queryKey: planLimitsQueryKey(organizationSlug) });

  const inviteMember = async (input: InviteMemberInput) => {
    try {
      await goSvcClient.member.invite(organizationSlug, input);
    } catch (error) {
      throw new Error(
        goSvcErrorMessage(error, intl.formatMessage(membersPageContentMessages.inviteFailed)),
        { cause: error },
      );
    } finally {
      // Also when it was refused: the last seat can have gone meanwhile.
      void refreshSeats();
    }
  };

  const roleFailure = useFailureNotice();
  const updateRole = useMutation({
    onMutate: roleFailure.clear,
    mutationFn: async (input: { workosUserId: string; role: OrganizationMembershipRole }) => {
      try {
        return await goSvcClient.member.update(organizationSlug, input.workosUserId, {
          role: input.role,
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(membersPageContentMessages.updateRoleFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async (_data, { workosUserId }) => {
      const email = memberById(workosUserId)?.email ?? "";
      setEditingMember(null);
      await queryClient.invalidateQueries({ queryKey: membersQueryKey(organizationSlug) });
      done.show(intl.formatMessage(doneMarkMessages.saved), memberPlace(email, "role"));
    },
    onError: (error) => {
      roleFailure.show(
        intl.formatMessage(membersPageContentMessages.updateRoleFailed),
        error.message,
      );
    },
  });

  const removeFailure = useFailureNotice();
  const removeMember = useMutation({
    onMutate: removeFailure.clear,
    mutationFn: async (workosUserId: string) => {
      try {
        await goSvcClient.member.remove(organizationSlug, workosUserId);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(membersPageContentMessages.removeFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async (_data, workosUserId) => {
      const member = memberById(workosUserId);
      if (member) {
        removed.remove(
          member,
          intl.formatMessage(
            member.status === "invited"
              ? membersPageContentMessages.invitationRevoked
              : doneMarkMessages.removed,
          ),
        );
      }
      setRemovingMember(null);
      void refreshSeats();
      await queryClient.invalidateQueries({ queryKey: membersQueryKey(organizationSlug) });
    },
    onError: (error) => {
      // Refused because the list was out of date: show what is true now.
      if (
        error.cause instanceof GoSvcClientError &&
        error.cause.code === "invitation_already_accepted"
      ) {
        toast.error(error.message);
        setRemovingMember(null);
        void queryClient.invalidateQueries({ queryKey: membersQueryKey(organizationSlug) });
        return;
      }
      removeFailure.show(
        intl.formatMessage(membersPageContentMessages.removeFailed),
        error.message,
      );
    },
  });

  return (
    <>
      <MembersPageView
        navigation={<WorkspacePeopleNav organizationSlug={organizationSlug} />}
        permissionsLink={
          <OrgNavLink href={`/org/${organizationSlug}/settings/members/permissions`} />
        }
        // Reports decides what the viewer may see: someone without finance access sees only their own work.
        contributionsLink={(userId) => (
          <OrgNavLink
            href={`/org/${organizationSlug}/reports?${new URLSearchParams({ tab: "contributors", person: userId })}`}
          />
        )}
        seesEveryTeam={(role) => hasCapability(role, "teams:write")}
        members={removed.rows}
        done={done}
        removedMarkAt={removed.markAt}
        assignableRoles={assignableRoles}
        canInvite={canInvite}
        seats={seats}
        lastActive={
          canInvite
            ? {
                status: !showLastActive
                  ? "hidden"
                  : lastActiveQuery.isError
                    ? "error"
                    : lastActiveQuery.data
                      ? "loaded"
                      : "loading",
                byWorkosUserId: lastActiveQuery.data ?? {},
                onShow: () => {
                  setShowLastActive(true);
                  if (lastActiveQuery.isError) void lastActiveQuery.refetch();
                },
              }
            : null
        }
        projectAccess={
          canInvite
            ? {
                status: projectAccessQuery.isError
                  ? "error"
                  : projectAccessQuery.data
                    ? "loaded"
                    : "loading",
                byWorkosUserId: projectAccessQuery.data ?? {},
                onOpen: setProjectAccessMember,
                onRetry: () => void projectAccessQuery.refetch(),
              }
            : null
        }
        isLoading={membersQuery.isLoading}
        loadError={
          membersQuery.isError
            ? membersQuery.error instanceof Error
              ? membersQuery.error.message
              : intl.formatMessage(membersPageContentMessages.loadErrorFallback)
            : null
        }
        isInviteOpen={isInviteOpen}
        inviteTeams={inviteTeams}
        defaultInviteTeamId={defaultInviteTeamId}
        isLoadingTeams={teamsQuery.isLoading}
        teamsLoadError={
          teamsQuery.isError
            ? teamsQuery.error instanceof Error
              ? teamsQuery.error.message
              : intl.formatMessage(membersPageContentMessages.teamsLoadFailed)
            : null
        }
        removingMember={removingMember}
        isRemoving={removeMember.isPending}
        editingMember={editingMember}
        isUpdatingRole={updateRole.isPending}
        roleFailure={roleFailure.notice}
        removeFailure={removeFailure.notice}
        onInviteOpenChange={setIsInviteOpen}
        onInvite={inviteMember}
        onInvited={async (emails) => {
          await queryClient.invalidateQueries({ queryKey: membersQueryKey(organizationSlug) });
          done.show(
            intl.formatMessage(membersPageContentMessages.invitationSent),
            emails.map((email) => memberPlace(email)),
          );
        }}
        onRemovingMemberChange={(member) => {
          removeFailure.clear();
          setRemovingMember(member);
        }}
        onRemoveMember={(workosUserId) => removeMember.mutate(workosUserId)}
        onEditingMemberChange={(member) => {
          roleFailure.clear();
          setEditingMember(member);
        }}
        onUpdateRole={(input) => updateRole.mutate(input)}
        onLeaveWorkspace={() => setIsLeaveOpen(true)}
      />
      <MemberProjectAccessSheet
        organizationSlug={organizationSlug}
        member={projectAccessMember}
        onOpenChange={(open) => {
          if (!open) setProjectAccessMember(null);
        }}
      />
      <LeaveWorkspaceDialog
        open={isLeaveOpen}
        organizationSlug={organizationSlug}
        organizationName={organizationName}
        isOnlyWorkspace={isOnlyWorkspace}
        onClose={() => setIsLeaveOpen(false)}
      />
    </>
  );
}
