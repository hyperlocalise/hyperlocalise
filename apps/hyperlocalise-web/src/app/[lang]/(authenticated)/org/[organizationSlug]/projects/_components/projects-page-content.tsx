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
import { useOpenCreateFromUrl } from "@/hooks/use-open-create-from-url";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react-lite";
import { PlusIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { projectsTableMessages } from "./projects-table.messages";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text, TypographyP } from "@/components/ui/typography";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { projectTemplatesQueryKey } from "@/lib/projects/project-templates/project-templates-query-key";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";
import { Table } from "@/components/ui/table";

import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { PageShell } from "@/components/ui/page-shell";
import { useActiveTmsProvider } from "../../_hooks/use-active-tms-provider";
import { fetchTmsLiveProjects, tmsLiveProjectsQueryKey } from "../../_hooks/use-tms-live-projects";
import { DeleteProjectDialog } from "./delete-project-dialog";
import { ProjectAvatar } from "./project-avatar";
import { ProjectDialog } from "./project-dialog";
import { SaveAsTemplateDialog } from "./save-as-template-dialog";
import {
  createEmptyProjectForm,
  createProjectCopyForm,
  createProjectFormFromRow,
  toProjectPayload,
  type ProjectFormValues,
} from "./project-form";
import { mapProjectToListRow, type ProjectListRow } from "./project-list";
import { ProjectsTable, ProjectsTableHeader } from "./projects-table";
import { ProjectsEmptyState, ProjectsEmptyStateReadOnly } from "./projects-empty-state";
import { nativeProjectsQueryKey } from "./projects-page-queries";
import { projectsPageContentMessages } from "./projects-page-content.messages";
import { ProjectsPageStore, type ProjectSourceFilter } from "./projects-page-store";

const EMPTY_PROJECTS: ProjectListRow[] = [];
const projectKey = (project: ProjectListRow) => project.id;

function ProjectsSectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <Rows spacing="0.5u">
      <TypographyP size="small" weight="medium" tone="content">
        {title}
      </TypographyP>
      <TypographyP lineHeight="loose" size="small" tone="subtle">
        {description}
      </TypographyP>
    </Rows>
  );
}

function RecentProjectsStrip({
  organizationSlug,
  projects,
  onOpenProject,
  allProjects,
}: {
  allProjects: ProjectListRow[];
  organizationSlug: string;
  projects: Array<{ id: string; name: string }>;
  onOpenProject: (projectId: string) => void;
}) {
  if (projects.length === 0) {
    return null;
  }

  return (
    <Rows tagName="section" spacing="1u">
      <TypographyP capitalization="label" size="xsmall" weight="medium" tone="subtle">
        <FormattedMessage {...projectsPageContentMessages.recentlyOpened} />
      </TypographyP>
      <Row spacing="1u" wrap="wrap" constrainChildren={false}>
        {projects.map((project) => (
          <Button
            key={project.id}
            render={
              <OrgNavLink
                href={`/org/${organizationSlug}/projects/${project.id}`}
                onClick={() => onOpenProject(project.id)}
              />
            }
            variant="outline"
            size="sm"
            width="shrink"
          >
            <ProjectAvatar
              compact
              project={
                allProjects.find((row) => row.id === project.id) ?? {
                  id: project.id,
                  name: project.name,
                  icon: null,
                  logoUrl: null,
                  source: "native",
                  externalProviderKind: null,
                }
              }
            />
            <Text tagName="span" lineClamp={1} size="inherit">
              {project.name}
            </Text>
          </Button>
        ))}
      </Row>
    </Rows>
  );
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

  const nativeProjectsQuery = useQuery({
    queryKey: nativeProjectsQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects.map((project) => mapProjectToListRow(project, intl));
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(projectsPageContentMessages.loadProjectsFailed),
          ),
          { cause: error },
        );
      }
    },
  });
  const activeTmsProviderQuery = useActiveTmsProvider(organizationSlug);
  const hasTmsConnection = Boolean(activeTmsProviderQuery.data);
  const tmsProjectsQuery = useQuery({
    queryKey: tmsLiveProjectsQueryKey(organizationSlug),
    enabled: hasTmsConnection,
    queryFn: () => fetchTmsLiveProjects(goSvcClient.tms, organizationSlug),
    select: (projects) => projects.map((project) => mapProjectToListRow(project, intl)),
  });
  const projectFailure = useFailureNotice();
  const done = useDoneMark();
  const refreshProjects = () =>
    queryClient.invalidateQueries({ queryKey: nativeProjectsQueryKey(organizationSlug) });
  const createProject = useMutation({
    onMutate: projectFailure.clear,
    mutationFn: async (values: ProjectFormValues) => {
      try {
        return await goSvcClient.project.create(
          organizationSlug,
          toProjectPayload(values, { mode: "create" }),
        );
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(
              values.copyFromProjectId
                ? projectsPageContentMessages.copyProjectFailed
                : projectsPageContentMessages.createProjectFailed,
            ),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: async (body, values) => {
      pageStore.closeProjectDialog(false);
      await refreshProjects();
      const rows = queryClient.getQueryData<ProjectListRow[]>(
        nativeProjectsQueryKey(organizationSlug),
      );
      if (pageStore.showsNativeProject(body.project.id, rows ?? [])) {
        done.show(intl.formatMessage(doneMarkMessages.created), body.project.id);
        return;
      }
      // A search or a filter hides the new row, so nothing on the page would say it.
      toast.success(
        intl.formatMessage(
          values.copyFromProjectId
            ? projectsPageContentMessages.projectCopied
            : projectsPageContentMessages.projectCreated,
        ),
      );
    },
    onError: (error, values) => {
      projectFailure.show(
        intl.formatMessage(
          values.copyFromProjectId
            ? projectsPageContentMessages.copyProjectFailed
            : projectsPageContentMessages.createProjectFailed,
        ),
        error,
      );
    },
  });
  // Templates for the New project dialog; every member may list them.
  const projectTemplatesQuery = useQuery({
    queryKey: projectTemplatesQueryKey(organizationSlug),
    enabled: pageStore.isProjectDialogOpen && pageStore.projectDialogMode === "create",
    queryFn: async () =>
      (await goSvcClient.projectTemplate.list(organizationSlug)).projectTemplates,
  });
  const saveAsTemplate = useMutation({
    mutationFn: async ({ projectId, name }: { projectId: string; name: string }) => {
      try {
        return await goSvcClient.projectTemplate.create(organizationSlug, {
          name,
          fromProjectId: projectId,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, ""), { cause: error });
      }
    },
    onSuccess: (_data, { projectId }) => {
      void queryClient.invalidateQueries({ queryKey: projectTemplatesQueryKey(organizationSlug) });
      pageStore.setTemplateSourceProject(null);
      done.show(intl.formatMessage(projectsPageContentMessages.templateSaved), projectId);
    },
  });
  const updateProject = useMutation({
    onMutate: projectFailure.clear,
    mutationFn: async ({ projectId, values }: { projectId: string; values: ProjectFormValues }) => {
      try {
        return await goSvcClient.project.update(
          organizationSlug,
          projectId,
          toProjectPayload(values, {
            mode: "edit",
            includeLocales: pageStore.editingProject?.source === "native",
            includeMetadata: pageStore.editingProject?.source === "native",
            includeDueAt: pageStore.editingProject?.source === "native",
          }),
        );
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(projectsPageContentMessages.updateProjectFailed),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: async (_data, { projectId }) => {
      pageStore.closeProjectDialog(false);
      await refreshProjects();
      done.show(intl.formatMessage(doneMarkMessages.saved), projectId);
    },
    onError: (error) => {
      projectFailure.show(
        intl.formatMessage(projectsPageContentMessages.updateProjectFailed),
        error,
      );
    },
  });
  const deleteProjectMutation = useMutation({
    mutationFn: async ({ projectId, confirmName }: { projectId: string; confirmName: string }) => {
      try {
        await goSvcClient.project.delete(organizationSlug, projectId, confirmName);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(projectsPageContentMessages.deleteProjectFailed),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: async (_data, { projectId }) => {
      const project = nativeProjects.find((row) => row.id === projectId);
      if (project) removed.remove(project, intl.formatMessage(doneMarkMessages.deleted));
      pageStore.setDeleteProject(null);
      await refreshProjects();
    },
  });

  const nativeProjects = nativeProjectsQuery.data ?? EMPTY_PROJECTS;
  const tmsProjects = tmsProjectsQuery.data ?? EMPTY_PROJECTS;
  const allProjects = useMemo(
    () => [...tmsProjects, ...nativeProjects],
    [nativeProjects, tmsProjects],
  );
  const filteredNativeProjects = pageStore.filterProjects(nativeProjects);
  const filteredTmsProjects = pageStore.filterProjects(tmsProjects);
  const visibleNativeProjects = filteredNativeProjects.slice(0, pageStore.nativeVisibleCount);
  const visibleTmsProjects = filteredTmsProjects.slice(0, pageStore.tmsVisibleCount);
  const removed = useRemovedRow(visibleNativeProjects, projectKey, pageStore.searchQuery);
  const hasMoreNativeProjects = visibleNativeProjects.length < filteredNativeProjects.length;
  const hasMoreTmsProjects = visibleTmsProjects.length < filteredTmsProjects.length;

  useEffect(() => {
    pageStore.syncRecentProjects(allProjects);
  }, [allProjects, pageStore]);

  // The command menu and a new workspace's overview link here with the dialog open.
  useOpenCreateFromUrl(() => pageStore.openCreateProjectDialog(), { ready: canEditProjects });

  const isSavingProject = createProject.isPending || updateProject.isPending;
  const { copiedProject } = pageStore;
  const projectDialogTitle =
    pageStore.projectDialogMode === "edit"
      ? intl.formatMessage(projectsPageContentMessages.editProjectTitle)
      : copiedProject
        ? intl.formatMessage(projectsPageContentMessages.copyProjectTitle)
        : intl.formatMessage(projectsPageContentMessages.createProjectTitle);
  const projectDialogDescription =
    pageStore.projectDialogMode === "edit"
      ? intl.formatMessage(projectsPageContentMessages.editProjectDescription)
      : copiedProject
        ? intl.formatMessage(projectsPageContentMessages.copyProjectDescription, {
            projectName: copiedProject.name,
          })
        : intl.formatMessage(projectsPageContentMessages.createProjectDescription);
  const initialProjectValues = useMemo(
    () =>
      pageStore.projectDialogMode === "edit" && pageStore.editingProject
        ? createProjectFormFromRow(pageStore.editingProject)
        : copiedProject
          ? createProjectCopyForm(copiedProject, {
              name: intl.formatMessage(projectsPageContentMessages.copyProjectName, {
                projectName: copiedProject.name,
              }),
              copyAccess: canManageTemplates,
            })
          : createEmptyProjectForm(),
    [
      canManageTemplates,
      copiedProject,
      intl,
      pageStore.editingProject,
      pageStore.projectDialogMode,
    ],
  );

  const hasAnyProjects = removed.hasRemoved || nativeProjects.length > 0 || tmsProjects.length > 0;
  const isTmsProjectsLoading = tmsProjectsQuery.isLoading || tmsProjectsQuery.isFetching;
  const showTmsSection =
    (hasTmsConnection || isTmsProjectsLoading) &&
    (pageStore.sourceFilter === "all" || pageStore.sourceFilter === "tms");
  const showNativeSection = pageStore.sourceFilter === "all" || pageStore.sourceFilter === "native";
  const hasFilteredResults =
    (showNativeSection && visibleNativeProjects.length > 0) ||
    (showTmsSection && visibleTmsProjects.length > 0);
  const tmsProviderName = activeTmsProviderQuery.data
    ? getTmsProviderBranding(activeTmsProviderQuery.data.providerKind).name
    : intl.formatMessage(projectsPageContentMessages.tmsFallbackName);
  const hasTmsPrimaryWorkflow = hasTmsConnection && tmsProjects.length > 0;
  const compactNativeEmpty = hasTmsPrimaryWorkflow && nativeProjects.length === 0;

  function saveProject(values: ProjectFormValues) {
    if (pageStore.projectDialogMode === "edit" && pageStore.editingProject) {
      updateProject.mutate({ projectId: pageStore.editingProject.id, values });
      return;
    }

    createProject.mutate(values);
  }

  const createProjectAction =
    hasTmsPrimaryWorkflow && nativeProjects.length === 0 ? (
      <Button
        type="button"
        onClick={() => pageStore.openCreateProjectDialog()}
        variant="outline"
        width="full-on-mobile"
        disabled={isSavingProject}
      >
        <PlusIcon />
        <FormattedMessage {...projectsPageContentMessages.createNativeProject} />
      </Button>
    ) : (
      <Button
        type="button"
        onClick={() => pageStore.openCreateProjectDialog()}
        width="full-on-mobile"
        disabled={isSavingProject}
      >
        <PlusIcon />
        <FormattedMessage {...projectsPageContentMessages.createProject} />
      </Button>
    );

  const tmsSection = showTmsSection ? (
    <ProjectsTable
      grouped
      groupLabel={tmsProviderName}
      totalCount={filteredTmsProjects.length}
      suppressEmpty={Boolean(pageStore.searchQuery.trim())}
      projects={visibleTmsProjects}
      projectsQuery={tmsProjectsQuery}
      isSavingProject={isSavingProject}
      isDeletingProject={deleteProjectMutation.isPending}
      organizationSlug={organizationSlug}
      variant="tms"
      hasMore={hasMoreTmsProjects}
      onLoadMore={() => pageStore.loadMoreTmsProjects()}
      onOpenProject={(projectId) => pageStore.openProject(projectId, allProjects)}
    />
  ) : null;

  const nativeSection = showNativeSection ? (
    <ProjectsTable
      grouped
      groupLabel={intl.formatMessage(projectsPageContentMessages.filterHyperlocalise)}
      totalCount={filteredNativeProjects.length}
      suppressEmpty={Boolean(pageStore.searchQuery.trim())}
      projects={removed.rows}
      projectsQuery={nativeProjectsQuery}
      isSavingProject={isSavingProject}
      isDeletingProject={deleteProjectMutation.isPending}
      organizationSlug={organizationSlug}
      variant="native"
      compactEmptyNative={compactNativeEmpty}
      hasMore={hasMoreNativeProjects}
      onLoadMore={() => pageStore.loadMoreNativeProjects()}
      onEditProject={
        canEditProjects ? (project) => pageStore.openEditProjectDialog(project) : undefined
      }
      onDeleteProject={
        canEditProjects ? (project) => pageStore.setDeleteProject(project) : undefined
      }
      onCopyProject={
        canEditProjects ? (project) => pageStore.openCopyProjectDialog(project) : undefined
      }
      onSaveAsTemplate={
        canManageTemplates ? (project) => pageStore.setTemplateSourceProject(project) : undefined
      }
      onCreateProject={canEditProjects ? () => pageStore.openCreateProjectDialog() : undefined}
      markAt={(projectId) => removed.markAt(projectId) ?? done.markAt(projectId)}
      isRemoved={(projectId) => removed.markAt(projectId) !== null}
      isNew={(projectId) =>
        done.labelAt(projectId) === intl.formatMessage(doneMarkMessages.created)
      }
      onOpenProject={(projectId) => pageStore.openProject(projectId, allProjects)}
    />
  ) : null;

  const connectProviderAction = (size?: "sm") => (
    <Button
      render={<OrgNavLink href={`/org/${organizationSlug}/integrations`} />}
      variant="outline"
      size={size}
    >
      <FormattedMessage {...projectsPageContentMessages.connectProvider} />
    </Button>
  );
  // With a TMS connected, the page keeps its table so both sources stay visible.
  const isFirstVisit =
    nativeProjectsQuery.isSuccess &&
    activeTmsProviderQuery.isSuccess &&
    !hasTmsConnection &&
    !hasAnyProjects;

  const connectTmsSection =
    !hasTmsConnection && !isTmsProjectsLoading && activeTmsProviderQuery.isSuccess ? (
      <Rows tagName="section" spacing="2u">
        <ProjectsSectionHeader
          title={intl.formatMessage(projectsPageContentMessages.connectTmsTitle)}
          description={intl.formatMessage(projectsPageContentMessages.connectTmsDescription)}
        />
        <Box maxWidth="form" paddingY="2u">
          {connectProviderAction("sm")}
        </Box>
      </Rows>
    ) : null;

  return (
    <PageShell minWidth="0" data-testid="page-projects">
      <PageHeader
        title={intl.formatMessage(projectsPageContentMessages.pageTitle)}
        actions={canEditProjects && !isFirstVisit ? createProjectAction : null}
      />

      {isFirstVisit ? null : (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: projectsPageContentMessages.pageTitle,
              value: allProjects.length,
              ready:
                nativeProjectsQuery.isSuccess &&
                activeTmsProviderQuery.isSuccess &&
                (!hasTmsConnection || tmsProjectsQuery.isSuccess),
            },
            {
              label: projectsTableMessages.openJobsLabel,
              value: allProjects.reduce((total, project) => total + project.openJobCount, 0),
              ready:
                nativeProjectsQuery.isSuccess &&
                activeTmsProviderQuery.isSuccess &&
                (!hasTmsConnection || tmsProjectsQuery.isSuccess),
              accent: true,
            },
            {
              label: projectsTableMessages.nativeSource,
              value: nativeProjects.length,
              ready: nativeProjectsQuery.isSuccess,
            },
            {
              label: projectsPageContentMessages.tmsFallbackName,
              value: tmsProjects.length,
              ready:
                activeTmsProviderQuery.isSuccess &&
                (!hasTmsConnection || tmsProjectsQuery.isSuccess),
            },
          ].map((metric) => (
            <Box
              key={metric.label.id}
              borderRadius="medium"
              border="standard"
              background="canvas"
              paddingX="2u"
              paddingY="1.5u"
            >
              <dt className="text-2xs leading-3 font-medium tracking-[0.08em] text-muted-foreground uppercase">
                <FormattedMessage {...metric.label} />
              </dt>
              <dd
                className={cn(
                  "mt-0.5 text-xl leading-6 font-medium tabular-nums",
                  metric.accent && "text-primary",
                )}
              >
                {metric.ready ? intl.formatNumber(metric.value) : "—"}
              </dd>
            </Box>
          ))}
        </dl>
      )}

      {hasAnyProjects ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <SearchField
            pageSearch
            width="large"
            value={pageStore.searchQuery}
            onValueChange={(value) => pageStore.setSearchQuery(value)}
            label={intl.formatMessage(projectsPageContentMessages.searchLabel)}
            placeholder={intl.formatMessage(projectsPageContentMessages.searchPlaceholder)}
          />
          {hasTmsConnection ? (
            <Tabs
              value={pageStore.sourceFilter}
              onValueChange={(value) => pageStore.setSourceFilter(value as ProjectSourceFilter)}
            >
              <TabsList>
                <TabsTrigger value="all">
                  <FormattedMessage {...projectsPageContentMessages.filterAll} />
                </TabsTrigger>
                <TabsTrigger value="native">
                  <FormattedMessage {...projectsPageContentMessages.filterHyperlocalise} />
                </TabsTrigger>
                <TabsTrigger value="tms">{tmsProviderName}</TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
        </div>
      ) : null}

      {hasAnyProjects ? (
        <RecentProjectsStrip
          organizationSlug={organizationSlug}
          projects={pageStore.recentProjects}
          allProjects={allProjects}
          onOpenProject={(projectId) => pageStore.openProject(projectId, allProjects)}
        />
      ) : null}

      {hasAnyProjects &&
      pageStore.searchQuery.trim() &&
      !hasFilteredResults &&
      !nativeProjectsQuery.isLoading &&
      !isTmsProjectsLoading ? (
        <Box border="top" paddingX="0.5u" paddingY="4u" textSize="small" textTone="subtle">
          <FormattedMessage
            {...projectsPageContentMessages.noSearchResults}
            values={{
              clear: (chunks) => (
                <Button
                  variant="link"
                  onClick={() => pageStore.setSearchQuery("")}
                  underline="always"
                  tone="muted"
                >
                  {chunks}
                </Button>
              ),
            }}
          />
        </Box>
      ) : null}

      {isFirstVisit ? (
        canEditProjects ? (
          <ProjectsEmptyState
            action={createProjectAction}
            connectAction={connectProviderAction()}
          />
        ) : (
          <ProjectsEmptyStateReadOnly />
        )
      ) : (
        <>
          <Table
            layout="fixed"
            minWidth="xlarge"
            frame="outline"
            rowHover
            aria-label={intl.formatMessage(projectsPageContentMessages.pageTitle)}
          >
            <ProjectsTableHeader />
            {nativeSection}
            {tmsSection}
          </Table>
          {connectTmsSection}
        </>
      )}

      <ProjectDialog
        open={pageStore.isProjectDialogOpen}
        title={projectDialogTitle}
        description={projectDialogDescription}
        mode={pageStore.projectDialogMode === "edit" ? "edit" : "create"}
        projectSource={pageStore.editingProject?.source ?? "native"}
        initialValues={initialProjectValues}
        templates={projectTemplatesQuery.data ?? []}
        canCopyAccess={canManageTemplates}
        isSaving={isSavingProject}
        failure={projectFailure.notice}
        onOpenChange={(open) => {
          projectFailure.clear();
          pageStore.closeProjectDialog(open);
        }}
        onSubmit={saveProject}
      />
      <SaveAsTemplateDialog
        project={pageStore.templateSourceProject}
        isSaving={saveAsTemplate.isPending}
        failure={
          saveAsTemplate.error ? (
            <FailureNotice
              title={intl.formatMessage(projectsPageContentMessages.saveTemplateFailed)}
              reason={saveAsTemplate.error.message}
            />
          ) : null
        }
        onOpenChange={(open) => {
          if (!open) {
            saveAsTemplate.reset();
            pageStore.setTemplateSourceProject(null);
          }
        }}
        onSave={saveAsTemplate.mutate}
      />
      <DeleteProjectDialog
        project={pageStore.deleteProject}
        isDeleting={deleteProjectMutation.isPending}
        error={deleteProjectMutation.error?.message}
        onOpenChange={(open) => {
          if (!open) {
            pageStore.setDeleteProject(null);
            deleteProjectMutation.reset();
          }
        }}
        onDelete={deleteProjectMutation.mutate}
      />
    </PageShell>
  );
});
