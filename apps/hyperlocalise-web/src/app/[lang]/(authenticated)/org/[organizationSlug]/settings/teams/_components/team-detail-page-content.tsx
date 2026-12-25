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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { WorkspacePeopleNav } from "../../../_components/workspace-people-nav";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { aiSwitchMessages } from "@/packages/ai/switching-ai/ai-switch.messages";
import { useOptionalAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TeamRole } from "@/lib/teams/team.schema";
import { createTeamsApi, type TeamsApi } from "./teams-api";
import type { TeamMemberRow } from "@/packages/workspace/organizing-teams/teams";
import { toUpdateTeamPayload } from "@/packages/workspace/organizing-teams/team-form";
import {
  TeamDetailPageView,
  teamMemberPlace,
} from "@/packages/workspace/organizing-teams/team-detail-page-view";
import { teamDetailPageContentMessages } from "./team-detail-page-content.messages";

function teamQueryKey(organizationSlug: string, teamId: string) {
  return ["workspace-team", organizationSlug, teamId] as const;
}

function memberDirectoryQueryKey(organizationSlug: string) {
  return ["workspace-team-member-directory", organizationSlug] as const;
}

const NO_MEMBERS: TeamMemberRow[] = [];
const memberKey = (member: TeamMemberRow) => member.workosUserId;

export function TeamDetailPageContent({
  organizationSlug,
  teamId,
  canManageTeams,
  currentUserWorkosId,
  teamsApi: injectedTeamsApi,
}: {
  organizationSlug: string;
  teamId: string;
  canManageTeams: boolean;
  currentUserWorkosId: string;
  teamsApi?: TeamsApi;
}) {
  const intl = useIntl();
  const aiSwitchFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const appShell = useOptionalAppShellStore();
  const defaultTeamsApi = useMemo(() => createTeamsApi(goSvcClient), [goSvcClient]);
  const activeTeamsApi = injectedTeamsApi ?? defaultTeamsApi;
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMemberRow | null>(null);
  const [removingMember, setRemovingMember] = useState<TeamMemberRow | null>(null);

  const teamQuery = useQuery({
    queryKey: teamQueryKey(organizationSlug, teamId),
    queryFn: async () => {
      try {
        return await activeTeamsApi.getTeam(organizationSlug, teamId);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(teamDetailPageContentMessages.loadFailed)),
          { cause: error },
        );
      }
    },
  });

  const sharedProjectsQuery = useQuery({
    queryKey: ["team-project-grants", organizationSlug, teamId],
    queryFn: async () =>
      (await goSvcClient.projectGrant.listForTeam(organizationSlug, teamId)).projects,
  });

  const memberDirectoryQuery = useQuery({
    queryKey: memberDirectoryQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        return await activeTeamsApi.listMemberDirectory(organizationSlug);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(teamDetailPageContentMessages.loadFailed)),
          { cause: error },
        );
      }
    },
    enabled: isAddMemberOpen,
  });

  const invalidateTeam = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: teamQueryKey(organizationSlug, teamId) }),
      queryClient.invalidateQueries({ queryKey: ["workspace-teams", organizationSlug] }),
    ]);
  };

  const done = useDoneMark();
  const removed = useRemovedRow(teamQuery.data?.members ?? NO_MEMBERS, memberKey);
  // The rows, so that a removed member stays in the list while it says so.
  const team = teamQuery.data && { ...teamQuery.data, members: removed.rows };

  const teamFailure = useFailureNotice();
  const updateTeam = useMutation({
    onMutate: teamFailure.clear,
    mutationFn: (values: { name: string; slug: string }) =>
      activeTeamsApi.updateTeam(organizationSlug, teamId, toUpdateTeamPayload(values)),
    onSuccess: async () => {
      setIsEditOpen(false);
      await invalidateTeam();
      done.show(intl.formatMessage(doneMarkMessages.saved), "team");
    },
    onError: (error) => {
      const title = intl.formatMessage(teamDetailPageContentMessages.updateFailed);
      teamFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const updateAiDisabled = useMutation({
    onMutate: aiSwitchFailure.clear,
    mutationFn: (aiDisabled: boolean) =>
      activeTeamsApi.updateTeam(organizationSlug, teamId, { aiDisabled }),
    onSuccess: async () => {
      await Promise.all([
        invalidateTeam(),
        // The team's projects say which wider switch has AI off.
        queryClient.invalidateQueries({
          queryKey: ["project-content-editor-behavior", organizationSlug],
        }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.saved), "ai");
    },
    onError: (error) => {
      const title = intl.formatMessage(aiSwitchMessages.saveFailed);
      aiSwitchFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const addMember = async (input: { workosUserId: string; role: TeamRole }) => {
    try {
      await activeTeamsApi.addTeamMember(organizationSlug, teamId, input);
    } catch (error) {
      throw new Error(
        goSvcErrorMessage(error, intl.formatMessage(teamDetailPageContentMessages.addMemberFailed)),
        { cause: error },
      );
    }
  };

  const roleFailure = useFailureNotice();
  const updateMemberRole = useMutation({
    onMutate: roleFailure.clear,
    mutationFn: (input: { workosUserId: string; role: TeamRole }) =>
      activeTeamsApi.addTeamMember(organizationSlug, teamId, input),
    onSuccess: async (_data, { workosUserId }) => {
      setEditingMember(null);
      await invalidateTeam();
      done.show(intl.formatMessage(doneMarkMessages.saved), teamMemberPlace(workosUserId, "role"));
    },
    onError: (error) => {
      const title = intl.formatMessage(teamDetailPageContentMessages.roleUpdateFailed);
      roleFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const removeFailure = useFailureNotice();
  const removeMember = useMutation({
    onMutate: removeFailure.clear,
    mutationFn: (workosUserId: string) =>
      activeTeamsApi.removeTeamMember(organizationSlug, teamId, workosUserId),
    onSuccess: async (_data, workosUserId) => {
      const member = teamQuery.data?.members.find((item) => memberKey(item) === workosUserId);
      if (member) {
        removed.remove(member, intl.formatMessage(doneMarkMessages.removed));
      }
      setRemovingMember(null);
      await invalidateTeam();
    },
    onError: (error) => {
      const title = intl.formatMessage(teamDetailPageContentMessages.removeMemberFailed);
      removeFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  return (
    <TeamDetailPageView
      navigation={<WorkspacePeopleNav organizationSlug={organizationSlug} />}
      teamsLink={<OrgNavLink href={`/org/${organizationSlug}/settings/teams`} />}
      renderProjectLink={(projectId, props) => (
        <OrgNavLink {...props} href={`/org/${organizationSlug}/projects/${projectId}`} />
      )}
      renderMembersLink={(props) => (
        <OrgNavLink {...props} href={`/org/${organizationSlug}/settings/members`} />
      )}
      team={team}
      done={done}
      removedMarkAt={removed.markAt}
      canManageTeams={canManageTeams}
      currentUserWorkosId={currentUserWorkosId}
      memberDirectory={memberDirectoryQuery.data ?? []}
      isLoading={teamQuery.isLoading}
      error={teamQuery.error}
      isAddMemberOpen={isAddMemberOpen}
      isLoadingDirectory={memberDirectoryQuery.isLoading}
      directoryError={memberDirectoryQuery.error?.message ?? null}
      isEditOpen={isEditOpen}
      isSavingTeam={updateTeam.isPending}
      teamFailure={teamFailure.notice}
      roleFailure={roleFailure.notice}
      removeFailure={removeFailure.notice}
      isRemovingMember={removeMember.isPending}
      isUpdatingMemberRole={updateMemberRole.isPending}
      editingMember={editingMember}
      removingMember={removingMember}
      onAddMemberOpenChange={setIsAddMemberOpen}
      onEditOpenChange={(open) => {
        teamFailure.clear();
        setIsEditOpen(open);
      }}
      onAddMember={addMember}
      onMembersAdded={async (workosUserIds) => {
        await invalidateTeam();
        done.show(
          intl.formatMessage(doneMarkMessages.added),
          workosUserIds.map((workosUserId) => teamMemberPlace(workosUserId)),
        );
      }}
      onRetryDirectory={() => void memberDirectoryQuery.refetch()}
      onUpdateTeam={(values) => updateTeam.mutate(values)}
      onUpdateMemberRole={(input) => updateMemberRole.mutate(input)}
      onEditingMemberChange={(member) => {
        roleFailure.clear();
        setEditingMember(member);
      }}
      onRemoveMember={(workosUserId) => removeMember.mutate(workosUserId)}
      onRemovingMemberChange={(member) => {
        removeFailure.clear();
        setRemovingMember(member);
      }}
      workspaceAiDisabled={appShell?.workspaceFeatureFlags.aiDisabled ?? false}
      isSavingAiSwitch={updateAiDisabled.isPending}
      aiSwitchFailure={aiSwitchFailure.notice}
      onAiDisabledChange={(aiDisabled) => updateAiDisabled.mutate(aiDisabled)}
      sharedProjects={sharedProjectsQuery.data ?? []}
    />
  );
}
