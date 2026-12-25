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
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";

import { buildAutomationsPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { SyncPage } from "@/packages/projects/tracking-syncs/sync-page";
import { sourcesTableMessages } from "@/packages/projects/tracking-syncs/sources-table.messages";

import { contentSourcePath } from "./content-source-path";
import { ProjectCreateSyncDialog } from "./project-create-sync-dialog";
import {
  projectContentSourcesQueryKey,
  useProjectContentSources,
} from "./use-project-content-sources";

/** Loads what feeds a project, and starts its repository syncs. */
export function ProjectSyncPageContent({
  organizationSlug,
  projectId,
  canManage,
  canManageWorkspace,
  isAddingSync = false,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
  canManageWorkspace: boolean;
  /** The page has an address of its own that opens with the dialog for a new repository sync. */
  isAddingSync?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const route = apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["content-sync"];
  const param = { organizationSlug, projectId };
  const queryKey = projectContentSourcesQueryKey(organizationSlug, projectId);

  const router = useOrgRouter();
  const [isCreateOpen, setIsCreateOpen] = useState(isAddingSync);

  const sources = useProjectContentSources(organizationSlug, projectId);

  const syncPath = buildProjectPath(organizationSlug, projectId, "sync");
  const integrationsPath = `/org/${organizationSlug}/integrations`;

  return (
    <>
      <SyncPage
        project={sources.data ?? null}
        loadFailed={sources.isError}
        onRetry={() => void sources.refetch()}
        retrying={sources.isFetching}
        canManage={canManage}
        canManageWorkspace={canManageWorkspace}
        links={{
          source: (source) => (
            <OrgNavLink href={contentSourcePath(source, { organizationSlug, projectId })} />
          ),
          newAutomation: (
            <OrgNavLink
              href={buildAutomationsPath(organizationSlug, { projectId, section: "new" })}
            />
          ),
          integrations: <OrgNavLink href={integrationsPath} />,
          files: <OrgNavLink href={buildProjectPath(organizationSlug, projectId, "files")} />,
        }}
        onAddRepositorySync={() => setIsCreateOpen(true)}
        onSyncNow={async (source) => {
          const response = await route.runs.$post({ param, query: { syncId: source.targetId } });
          if (!response.ok) {
            throw await readApiResponseError(
              response,
              intl.formatMessage(sourcesTableMessages.syncFailed),
            );
          }
          await queryClient.invalidateQueries({ queryKey });
        }}
      />
      {isCreateOpen && canManage ? (
        <ProjectCreateSyncDialog
          organizationSlug={organizationSlug}
          projectId={projectId}
          onClose={() => {
            setIsCreateOpen(false);
            if (isAddingSync) router.replace(syncPath);
          }}
        />
      ) : null}
    </>
  );
}
