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
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { Rows } from "@/components/ui/layout/rows";
import { goSvcErrorMessage, withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import type { ProjectGrantList } from "@/lib/go-svc/go-svc-project-grant-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { ProjectAccessPeopleSection } from "@/packages/projects/sharing-projects/project-access-people-section";
import { projectPeoplePanelMessages as messages } from "@/packages/projects/sharing-projects/project-sharing.messages";
import { ProjectSharingPanel } from "@/packages/projects/sharing-projects/project-sharing-panel";

export function projectGrantsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-access-grants", organizationSlug, projectId] as const;
}

export function projectAccessPeopleQueryKey(organizationSlug: string, projectId: string) {
  return ["project-access-people", organizationSlug, projectId] as const;
}

function isForbiddenOrMissing(error: unknown) {
  const cause = error instanceof Error ? error.cause : null;
  return cause instanceof GoSvcClientError && (cause.status === 403 || cause.status === 404);
}

/** Loads and saves who a project of the workspace is shared with, and lists who can see it. */
export function ProjectPeoplePanel({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const ownEmail = useOptionalAppShellSession()?.currentUser.email;
  const [isSharing, setIsSharing] = useState(false);
  const queryKey = projectGrantsQueryKey(organizationSlug, projectId);
  const accessPeopleQueryKey = projectAccessPeopleQueryKey(organizationSlug, projectId);

  const grantsQuery = useQuery({
    queryKey,
    enabled: !loading,
    retry: (count, error) => !isForbiddenOrMissing(error) && count < 2,
    queryFn: async (): Promise<ProjectGrantList> => {
      try {
        return await client.projectGrant.list(organizationSlug, projectId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  // Everyone who can see the project: read once the caller is known to manage sharing.
  const accessPeopleQuery = useQuery({
    queryKey: accessPeopleQueryKey,
    enabled: !loading && grantsQuery.isSuccess,
    queryFn: async () => {
      try {
        return (await client.projectGrant.accessPeople(organizationSlug, projectId)).people;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(messages.accessPeopleLoadFailed)),
          { cause: error },
        );
      }
    },
  });

  const teamsQuery = useQuery({
    queryKey: ["workspace-teams", organizationSlug, "project-people"],
    enabled: !loading && isSharing,
    queryFn: async () => (await client.team.list(organizationSlug)).teams,
  });

  const directoryQuery = useQuery({
    queryKey: ["team-member-directory", organizationSlug, "project-people"],
    enabled: !loading && isSharing,
    queryFn: async () => (await client.team.memberDirectory(organizationSlug)).members,
  });

  async function reload() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: accessPeopleQueryKey }),
      // Members settings counts each person's projects from the same grants
      // (`members-page-content.tsx`).
      queryClient.invalidateQueries({
        queryKey: ["workspace-members", organizationSlug, "project-access"],
      }),
    ]);
  }

  const cannotManage = grantsQuery.isError && isForbiddenOrMissing(grantsQuery.error);

  return (
    <Rows spacing="4u">
      <ProjectSharingPanel
        sharing={grantsQuery.data}
        isLoading={grantsQuery.isPending}
        cannotManage={cannotManage}
        loadError={grantsQuery.error?.message ?? null}
        choices={{
          teams: teamsQuery.data ?? [],
          people: directoryQuery.data ?? [],
          isLoading: teamsQuery.isPending || directoryQuery.isPending,
        }}
        ownEmail={ownEmail}
        renderTeamLink={(teamId, props) => (
          <OrgNavLink href={`/org/${organizationSlug}/settings/teams/${teamId}`} {...props} />
        )}
        onRetry={() => void grantsQuery.refetch()}
        onReload={reload}
        onShareOpenChange={setIsSharing}
        onSaveOwningTeamLocales={(locales) =>
          withGoSvcErrorReason(
            client.projectGrant.updateOwningTeamLocales(organizationSlug, projectId, locales),
          )
        }
        onAddGrant={async ({ principalKind, principalId, ...access }) => {
          const created = await withGoSvcErrorReason(
            client.projectGrant.create(
              organizationSlug,
              projectId,
              principalKind === "team"
                ? { teamId: principalId, ...access }
                : { workosUserId: principalId, ...access },
            ),
          );
          return created.grant;
        }}
        onChangeGrant={async (grantId, change) =>
          (
            await withGoSvcErrorReason(
              client.projectGrant.update(organizationSlug, projectId, grantId, change),
            )
          ).grant
        }
        onRemoveGrant={(grantId) =>
          withGoSvcErrorReason(client.projectGrant.delete(organizationSlug, projectId, grantId))
        }
      />
      {grantsQuery.data ? (
        <ProjectAccessPeopleSection
          people={accessPeopleQuery.data}
          isPending={accessPeopleQuery.isPending}
          error={accessPeopleQuery.isError ? accessPeopleQuery.error.message : null}
        />
      ) : null}
    </Rows>
  );
}
