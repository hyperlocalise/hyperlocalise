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
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { hasCapability } from "@/api/auth/policy";
import { createTeamsApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/teams/_components/teams-api";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "@/lib/teams/default-workspace-team-constants";

import { membersPageContentMessages } from "./members-page-content.messages";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { LeaveWorkspaceDialog } from "./leave-workspace-dialog";
import { MemberProjectAccessSheet } from "./member-project-access-sheet";
import { memberPlace, MembersPageView } from "./members-page-view";
import {
  resolveMembersPageState,
  type MembersListMember,
  type MembersListResponse,
} from "./members-settings-view-model";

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
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrganizationMembershipRole>("member");
  const [inviteTeamId, setInviteTeamId] = useState("");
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
  const inviteRequiresTeam = !hasCapability(inviteRole, "teams:write");

  useEffect(() => {
    if (!isInviteOpen || inviteTeams.length === 0) {
      return;
    }

    setInviteTeamId((currentTeamId) => {
      if (currentTeamId && inviteTeams.some((team) => team.id === currentTeamId)) {
        return currentTeamId;
      }

      return defaultInviteTeamId;
    });
  }, [defaultInviteTeamId, inviteTeams, isInviteOpen]);

  const inviteMember = useMutation({
    mutationFn: async (input: {
      email: string;
      role: OrganizationMembershipRole;
      teamId?: string;
    }) => {
      try {
        return await goSvcClient.member.invite(organizationSlug, input);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(membersPageContentMessages.inviteFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async (_data, { email }) => {
      setInviteEmail("");
      setInviteRole("member");
      setInviteTeamId(defaultInviteTeamId);
      setIsInviteOpen(false);
      await queryClient.invalidateQueries({ queryKey: membersQueryKey(organizationSlug) });
      done.show(intl.formatMessage(membersPageContentMessages.invitationSent), memberPlace(email));
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const updateRole = useMutation({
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
      toast.error(error.message);
    },
  });

  const removeMember = useMutation({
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
      await queryClient.invalidateQueries({ queryKey: membersQueryKey(organizationSlug) });
    },
    onError: (error) => {
      toast.error(error.message);
      // Refused because the list was out of date: show what is true now.
      if (
        error.cause instanceof GoSvcClientError &&
        error.cause.code === "invitation_already_accepted"
      ) {
        setRemovingMember(null);
        void queryClient.invalidateQueries({ queryKey: membersQueryKey(organizationSlug) });
      }
    },
  });

  function handleInviteSubmit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) {
      return;
    }

    inviteMember.mutate({
      email: inviteEmail.trim(),
      role: inviteRole,
      ...(inviteRequiresTeam && inviteTeamId ? { teamId: inviteTeamId } : {}),
    });
  }

  function handleInviteOpenChange(open: boolean) {
    setIsInviteOpen(open);
    if (open && defaultInviteTeamId) {
      setInviteTeamId(defaultInviteTeamId);
    }
  }

  return (
    <>
      <MembersPageView
        organizationSlug={organizationSlug}
        members={removed.rows}
        done={done}
        removedMarkAt={removed.markAt}
        assignableRoles={assignableRoles}
        canInvite={canInvite}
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
        inviteEmail={inviteEmail}
        inviteRole={inviteRole}
        inviteTeams={inviteTeams}
        inviteTeamId={inviteTeamId}
        inviteRequiresTeam={inviteRequiresTeam}
        isLoadingTeams={teamsQuery.isLoading}
        teamsLoadError={
          teamsQuery.isError
            ? teamsQuery.error instanceof Error
              ? teamsQuery.error.message
              : intl.formatMessage(membersPageContentMessages.teamsLoadFailed)
            : null
        }
        isInviting={inviteMember.isPending}
        removingMember={removingMember}
        isRemoving={removeMember.isPending}
        editingMember={editingMember}
        isUpdatingRole={updateRole.isPending}
        onInviteOpenChange={handleInviteOpenChange}
        onInviteEmailChange={setInviteEmail}
        onInviteRoleChange={setInviteRole}
        onInviteTeamIdChange={setInviteTeamId}
        onInviteSubmit={handleInviteSubmit}
        onRemovingMemberChange={setRemovingMember}
        onRemoveMember={(workosUserId) => removeMember.mutate(workosUserId)}
        onEditingMemberChange={setEditingMember}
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
