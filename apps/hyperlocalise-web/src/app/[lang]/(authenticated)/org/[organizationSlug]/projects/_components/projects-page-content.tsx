"use client";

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
import { useNow } from "@/hooks/use-now";
import { useKeptFilters } from "@/components/app-shell/store/use-kept-filters";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { reaction } from "mobx";
import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState } from "react";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useFieldTable } from "@/components/custom-fields/use-field-table";
import { TmsUserConnectionErrorPanel } from "@/components/app-shell/tms-user-connection-prompt";
import { useOpenCreateFromUrl } from "@/hooks/use-open-create-from-url";
import { goSvcErrorMessage, withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { planLimitsQueryKey, usePlanLimit } from "@/components/billing/use-plan-limits";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { loadingError } from "@/lib/loading-error";
import { projectTemplatesQueryKey } from "@/lib/projects/project-templates/project-templates-query-key";
import { isTmsUserConnectionRequiredError } from "@/lib/providers/credentials/tms-user-connection-shared";
import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";
import {
  toProjectChanges,
  toProjectPayload,
} from "@/packages/projects/editing-projects/project-form";
import type {
  ProjectListLinks,
  ProjectListRow,
} from "@/packages/projects/tracking-projects/project-list";
import { ProjectsPageStore } from "@/packages/projects/tracking-projects/projects-page-store";
import { ProjectsPageView } from "@/packages/projects/tracking-projects/projects-page-view";

import { useActiveTmsProvider } from "../../_hooks/use-active-tms-provider";
import { fetchTmsLiveProjects, tmsLiveProjectsQueryKey } from "../../_hooks/use-tms-live-projects";
import { mapProjectToListRow } from "./project-list";
import { projectsPageContentMessages as messages } from "./projects-page-content.messages";
import { pinProject } from "./pin-project";
import { nativeProjectsQueryKey } from "./projects-page-queries";
import { renderProjectProviderMark } from "./workspace-project-avatar";

/** Whether the projects show as a list or a table, for this browser. */
const VIEW_STORAGE_KEY = "projects-view:v1";

const EMPTY_PROJECTS: ProjectListRow[] = [];

const provider = {
  name: (providerKind: string | null) => getTmsProviderBranding(providerKind).name,
  renderMark: renderProjectProviderMark,
};

function projectListLinks(organizationSlug: string): ProjectListLinks {
  const projects = `/org/${organizationSlug}/projects`;
  return {
    project: ({ projectId, ...link }) => <OrgNavLink href={`${projects}/${projectId}`} {...link} />,
    jobs: ({ projectId, ...link }) => (
      <OrgNavLink href={`${projects}/${projectId}/jobs`} {...link} />
    ),
    integrations: <OrgNavLink href={`/org/${organizationSlug}/integrations`} />,
  };
}

export const ProjectsPageContent = observer(function ProjectsPageContent({
  organizationSlug,
  canEditProjects = false,
  canManageTemplates = false,
}: {
  organizationSlug: string;
  /** Admins, localization managers and developers create, edit and delete projects. */
  canEditProjects?: boolean;
  /** Admins and localization managers save projects as templates and share any project. */
  canManageTemplates?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [pageStore] = useState(() => new ProjectsPageStore(organizationSlug));
  const fieldTable = useFieldTable({
    organizationSlug,
    target: "project",
    view: pageStore.tableView,
    onViewChange: (change) => pageStore.setTableView(change),
  });
  useEffect(() => {
    if (readBrowserLocalStorageItem(VIEW_STORAGE_KEY) === "table") pageStore.setView("table");
    return reaction(
      () => pageStore.view,
      (view) => writeBrowserLocalStorageItem(VIEW_STORAGE_KEY, view),
    );
  }, [pageStore]);
  const { searchQuery, sourceFilter, tableView, visibleCount } = pageStore;
  useKeptFilters("projects", { searchQuery, sourceFilter, tableView, visibleCount }, (kept) =>
    pageStore.restoreList(kept),
  );
  const links = useMemo(() => projectListLinks(organizationSlug), [organizationSlug]);

  const nativeProjectsQuery = useQuery({
    queryKey: nativeProjectsQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects.map((project) => mapProjectToListRow(project, intl));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadProjectsFailed)), {
          cause: error,
        });
      }
    },
  });
  const activeTmsProviderQuery = useActiveTmsProvider(organizationSlug);
  const activeTmsProvider = activeTmsProviderQuery.data;
  const tmsProjectsQuery = useQuery({
    queryKey: tmsLiveProjectsQueryKey(organizationSlug),
    enabled: Boolean(activeTmsProvider),
    queryFn: () => fetchTmsLiveProjects(goSvcClient.tms, organizationSlug),
    select: (projects) => projects.map((project) => mapProjectToListRow(project, intl)),
  });
  // Templates for the New project dialog; every member may list them.
  const projectTemplatesQuery = useQuery({
    queryKey: projectTemplatesQueryKey(organizationSlug),
    enabled: pageStore.isProjectDialogOpen && pageStore.projectDialogMode === "create",
    queryFn: async () =>
      (await goSvcClient.projectTemplate.list(organizationSlug)).projectTemplates,
  });

  // The command menu and a new workspace's overview link here with the dialog open.
  const projectLimit = usePlanLimit(organizationSlug, "projects", { enabled: canEditProjects });
  const refreshPlanLimits = () =>
    void queryClient.invalidateQueries({ queryKey: planLimitsQueryKey(organizationSlug) });

  const now = useNow();
  useOpenCreateFromUrl(() => pageStore.openCreateProjectDialog(), { ready: canEditProjects });

  return (
    <ProjectsPageView
      now={now}
      store={pageStore}
      links={links}
      provider={provider}
      nativeProjects={nativeProjectsQuery.data ?? EMPTY_PROJECTS}
      nativeQuery={{
        isLoading: nativeProjectsQuery.isLoading,
        isError: nativeProjectsQuery.isLoadingError,
        isSuccess: nativeProjectsQuery.data !== undefined,
        error: loadingError(nativeProjectsQuery),
        onRetry: () => void nativeProjectsQuery.refetch(),
      }}
      tms={{
        isKnown: activeTmsProviderQuery.isSuccess,
        isUnknown: activeTmsProviderQuery.isLoadingError,
        onRetry: () => void activeTmsProviderQuery.refetch(),
        isConnected: Boolean(activeTmsProvider),
        name: activeTmsProvider ? provider.name(activeTmsProvider.providerKind) : undefined,
        projects: tmsProjectsQuery.data ?? EMPTY_PROJECTS,
        query: {
          isLoading: tmsProjectsQuery.isLoading,
          isError: tmsProjectsQuery.isError,
          isSuccess: tmsProjectsQuery.isSuccess,
          error: tmsProjectsQuery.error,
          onRetry: () => void tmsProjectsQuery.refetch(),
        },
        isFetching: tmsProjectsQuery.isFetching,
        problem: isTmsUserConnectionRequiredError(tmsProjectsQuery.error) ? (
          <TmsUserConnectionErrorPanel
            organizationSlug={organizationSlug}
            resource="projects"
            error={tmsProjectsQuery.error}
          />
        ) : undefined,
      }}
      templates={projectTemplatesQuery.data ?? []}
      fields={fieldTable}
      canEditProjects={canEditProjects}
      projectLimit={projectLimit}
      canManageTemplates={canManageTemplates}
      onCreate={async (values) => {
        const body = await withGoSvcErrorReason(
          goSvcClient.project.create(
            organizationSlug,
            toProjectPayload(values, { mode: "create" }),
          ),
          // Also when it was refused: the last one can have gone meanwhile.
        ).finally(refreshPlanLimits);
        return body.project;
      }}
      onEdit={async (project, values) => {
        const isNative = project.source === "native";
        const changes = toProjectChanges(project, values, {
          includeLocales: isNative,
          includeMetadata: isNative,
          includeDueAt: isNative,
        });
        if (!changes) return;
        await withGoSvcErrorReason(
          goSvcClient.project.update(organizationSlug, project.id, changes),
        );
      }}
      onDelete={({ projectId, confirmName }) =>
        withGoSvcErrorReason(
          goSvcClient.project.delete(organizationSlug, projectId, confirmName),
        ).finally(refreshPlanLimits)
      }
      onSaveAsTemplate={async ({ projectId, name }) => {
        await withGoSvcErrorReason(
          goSvcClient.projectTemplate.create(organizationSlug, { name, fromProjectId: projectId }),
        );
        void queryClient.invalidateQueries({
          queryKey: projectTemplatesQueryKey(organizationSlug),
        });
      }}
      onPin={(project, isPinned) =>
        pinProject({ queryClient, client: goSvcClient, organizationSlug, project, isPinned })
      }
      onReload={async () => {
        const queryKey = nativeProjectsQueryKey(organizationSlug);
        await queryClient.invalidateQueries({ queryKey });
        return queryClient.getQueryData<ProjectListRow[]>(queryKey) ?? EMPTY_PROJECTS;
      }}
    />
  );
});
