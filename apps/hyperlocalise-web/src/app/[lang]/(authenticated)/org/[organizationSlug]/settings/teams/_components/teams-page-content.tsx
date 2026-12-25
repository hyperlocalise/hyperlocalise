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
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { createTeamsApi, type TeamsApi } from "./teams-api";
import type { TeamSummaryRow } from "@/packages/workspace/organizing-teams/teams";
import {
  toCreateTeamPayload,
  toUpdateTeamPayload,
  type TeamFormValues,
} from "@/packages/workspace/organizing-teams/team-form";
import { TeamsPageView } from "@/packages/workspace/organizing-teams/teams-page-view";
import { teamsPageContentMessages } from "./teams-page-content.messages";

function teamsQueryKey(organizationSlug: string) {
  return ["workspace-teams", organizationSlug] as const;
}

const NO_TEAMS: TeamSummaryRow[] = [];
const teamKey = (team: TeamSummaryRow) => team.id;

export function TeamsPageContent({
  organizationSlug,
  canManageTeams,
  teamsApi: injectedTeamsApi,
}: {
  organizationSlug: string;
  canManageTeams: boolean;
  teamsApi?: TeamsApi;
}) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const defaultTeamsApi = useMemo(() => createTeamsApi(goSvcClient), [goSvcClient]);
  const activeTeamsApi = injectedTeamsApi ?? defaultTeamsApi;
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamSummaryRow | null>(null);
  const [deletingTeam, setDeletingTeam] = useState<TeamSummaryRow | null>(null);

  const teamsQuery = useQuery({
    queryKey: teamsQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        return await activeTeamsApi.listTeams(organizationSlug);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(teamsPageContentMessages.loadFailed)),
          { cause: error },
        );
      }
    },
  });

  const invalidateTeams = async () => {
    await queryClient.invalidateQueries({ queryKey: teamsQueryKey(organizationSlug) });
  };

  const done = useDoneMark();
  const removed = useRemovedRow(teamsQuery.data ?? NO_TEAMS, teamKey);
  const teamFailure = useFailureNotice();
  const createTeam = useMutation({
    onMutate: teamFailure.clear,
    mutationFn: (values: TeamFormValues) =>
      activeTeamsApi.createTeam(organizationSlug, toCreateTeamPayload(values)),
    onSuccess: async (team) => {
      setIsCreateOpen(false);
      await invalidateTeams();
      router.push(`/org/${organizationSlug}/settings/teams/${team.id}`);
    },
    onError: (error) => {
      const title = intl.formatMessage(teamsPageContentMessages.createFailed);
      teamFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const updateTeam = useMutation({
    onMutate: teamFailure.clear,
    mutationFn: (values: { name: string; slug: string }) => {
      if (!editingTeam) {
        throw new Error("No team selected for update.");
      }

      return activeTeamsApi.updateTeam(
        organizationSlug,
        editingTeam.id,
        toUpdateTeamPayload(values),
      );
    },
    onSuccess: async (team) => {
      setEditingTeam(null);
      await invalidateTeams();
      done.show(intl.formatMessage(doneMarkMessages.saved), team.id);
    },
    onError: (error) => {
      const title = intl.formatMessage(teamsPageContentMessages.updateFailed);
      teamFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const deleteTeam = useMutation({
    mutationFn: () => {
      if (!deletingTeam) {
        throw new Error("No team selected for deletion.");
      }

      return activeTeamsApi.deleteTeam(organizationSlug, deletingTeam.id);
    },
    onSuccess: async () => {
      if (deletingTeam) {
        removed.remove(deletingTeam, intl.formatMessage(doneMarkMessages.removed));
      }
      setDeletingTeam(null);
      await invalidateTeams();
    },
  });

  return (
    <TeamsPageView
      navigation={<WorkspacePeopleNav organizationSlug={organizationSlug} />}
      renderTeamLink={(teamId, props) => (
        <OrgNavLink {...props} href={`/org/${organizationSlug}/settings/teams/${teamId}`} />
      )}
      renderMembersLink={(props) => (
        <OrgNavLink {...props} href={`/org/${organizationSlug}/settings/members`} />
      )}
      teams={removed.rows}
      done={done}
      removedMarkAt={removed.markAt}
      canManageTeams={canManageTeams}
      isLoading={teamsQuery.isLoading}
      error={teamsQuery.error}
      isCreateOpen={isCreateOpen}
      isCreating={createTeam.isPending}
      editingTeam={editingTeam}
      isUpdatingTeam={updateTeam.isPending}
      teamFailure={teamFailure.notice}
      deletingTeam={deletingTeam}
      isDeletingTeam={deleteTeam.isPending}
      deleteFailure={
        deleteTeam.error ? (
          <FailureNotice
            title={intl.formatMessage(teamsPageContentMessages.deleteFailed)}
            reason={goSvcErrorMessage(deleteTeam.error, "")}
          />
        ) : null
      }
      onCreateOpenChange={(open) => {
        teamFailure.clear();
        setIsCreateOpen(open);
      }}
      onCreateTeam={(values) => createTeam.mutate(values)}
      onEditingTeamChange={(team) => {
        teamFailure.clear();
        setEditingTeam(team);
      }}
      onUpdateTeam={(values) => updateTeam.mutate(values)}
      onDeletingTeamChange={(team) => {
        setDeletingTeam(team);
        deleteTeam.reset();
      }}
      onDeleteTeam={() => deleteTeam.mutate()}
    />
  );
}
