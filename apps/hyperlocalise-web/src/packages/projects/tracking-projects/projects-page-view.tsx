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
import { ViewToolbarDisplayMenu, ViewToolbarViews } from "@/components/ui/view-toolbar";
import { ListEnd } from "@/components/ui/list-end";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { useLastRecentProjectCount } from "./recent-projects";
import { useLoadingRows } from "@/lib/primitives/last-visit/use-last-visit";
import { Skeleton } from "@/components/ui/skeleton";
import { useLayoutEffect, useMemo, type ReactNode } from "react";
import { ListIcon, PlusIcon, TableIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PageShell } from "@/components/ui/page-shell";
import { PlanLimitedAction, type PlanLimitProps } from "@/components/ui/plan-limit";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Text, TypographyP } from "@/components/ui/typography";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import {
  NO_CUSTOM_FIELD_VALUES,
  type CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { fieldSearchText } from "@/packages/custom-fields/listing-by-fields/field-list";
import { FieldTableMenus } from "@/packages/custom-fields/listing-by-fields/field-table-menus";
import type { FieldTableData } from "@/packages/custom-fields/listing-by-fields/field-table-view";
import { DeleteProjectDialog } from "@/packages/projects/editing-projects/delete-project-dialog";
import { deleteProjectDialogMessages } from "@/packages/projects/editing-projects/delete-project-dialog.messages";
import { ProjectDialog } from "@/packages/projects/editing-projects/project-dialog";
import {
  createEmptyProjectForm,
  createProjectCopyForm,
  createProjectFormFromRow,
  type ProjectFormValues,
  type ProjectTemplateChoice,
} from "@/packages/projects/editing-projects/project-form";
import { SaveAsTemplateDialog } from "@/packages/projects/editing-projects/save-as-template-dialog";

import { splitPinned } from "./pinned-projects";
import { ProjectAvatar } from "./project-avatar";
import type { ProjectListLinks, ProjectListQuery, ProjectListRow } from "./project-list";
import { ProjectFieldTable, useProjectFieldTableColumns } from "./project-field-table";
import type { ProjectPinning } from "./project-pin-button";
import { ProjectsEmptyState, ProjectsEmptyStateReadOnly } from "./projects-empty-state";
import { ProjectFigures, type TotalState } from "./project-figures";
import type { ProjectsPageStore, ProjectSourceFilter, ProjectsView } from "./projects-page-store";
import { projectsPageViewMessages } from "./projects-page-view.messages";
import { sortProjects } from "./project-order";
import {
  ProjectsTable,
  ProjectsTableFrame,
  useProjectsTableColumns,
  type ProjectProviderDisplay,
} from "./projects-table";

const NO_PROJECTS: ProjectListRow[] = [];

/** Some rows come from lists that are in already. */
const LOADED_QUERY: ProjectListQuery = {
  isLoading: false,
  isError: false,
  isSuccess: true,
  error: null,
};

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
  links,
  projects,
  onOpenProject,
  allProjects,
}: {
  allProjects: ProjectListRow[];
  links: ProjectListLinks;
  projects: Array<{ id: string; name: string }>;
  onOpenProject: (projectId: string) => void;
}) {
  if (projects.length === 0) {
    return null;
  }

  return (
    <Rows tagName="section" spacing="1u">
      <TypographyP size="xsmall" weight="medium" tone="subtle">
        <FormattedMessage {...projectsPageViewMessages.recentlyOpened} />
      </TypographyP>
      <Row spacing="1u" wrap="wrap" constrainChildren={false}>
        {projects.map((project) => (
          <Button
            key={project.id}
            render={links.project({
              projectId: project.id,
              onClick: () => onOpenProject(project.id),
            })}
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
                }
              }
            />
            <Text tagName="span" lineClamp={1} size="inherit">
              <SearchMatch text={project.name} />
            </Text>
          </Button>
        ))}
      </Row>
    </Rows>
  );
}

/** Holds the place of the strip, which needs the names of the projects. */
function RecentProjectsLoading({ count }: { count: number }) {
  return (
    <Rows tagName="section" spacing="1u" aria-hidden>
      <TypographyP size="xsmall" weight="medium" tone="subtle">
        <FormattedMessage {...projectsPageViewMessages.recentlyOpened} />
      </TypographyP>
      <Row spacing="1u" wrap="wrap" constrainChildren={false}>
        {Array.from({ length: count }, (_, index) => (
          <Skeleton key={index} shape="control" height={8} width={32} />
        ))}
      </Row>
    </Rows>
  );
}

/** The projects of a connected TMS, and what is known about the connection. */
export type TmsProjectList = {
  /** Whether it is known if a TMS is connected. */
  isKnown: boolean;
  /** Finding out whether a TMS is connected failed. */
  isUnknown?: boolean;
  /** Finds out again. */
  onRetry?: () => void;
  isConnected: boolean;
  /** The name of the connected TMS. */
  name?: string;
  projects: readonly ProjectListRow[];
  query: ProjectListQuery;
  /** Also true while a list that shows is loaded again. */
  isFetching: boolean;
  /** What people must do before the projects can load, in place of the error. */
  problem?: ReactNode;
};

/** Every project of the workspace and of a connected TMS, or how to make the first one. */
export const ProjectsPageView = observer(function ProjectsPageView({
  store: pageStore,
  now,
  links,
  provider,
  nativeProjects,
  nativeQuery,
  tms,
  templates,
  fields,
  canEditProjects = false,
  projectLimit,
  canManageTemplates = false,
  onCreate,
  onEdit,
  onDelete,
  onSaveAsTemplate,
  onPin,
  onReload,
}: {
  store: ProjectsPageStore;
  /** The current time, for what is due. */
  now: number;
  links: ProjectListLinks;
  provider: ProjectProviderDisplay;
  nativeProjects: readonly ProjectListRow[];
  nativeQuery: ProjectListQuery;
  tms: TmsProjectList;
  /** What a new project can start from. */
  templates: readonly ProjectTemplateChoice[];
  /** The workspace's own fields on our projects. */
  fields?: FieldTableData & {
    /** False while there is no field to show and the person can't add one. */
    isUseful: boolean;
    /** Why a value was not saved. */
    notice: ReactNode;
    dialogs: ReactNode;
  };
  /** Lets people create, edit, copy and delete projects. */
  canEditProjects?: boolean;
  /** The projects that are left on the plan. Null while it is not known. */
  projectLimit?: PlanLimitProps | null;
  /** Lets people save projects as templates and share any project. */
  canManageTemplates?: boolean;
  /** Creates a project, or the copy of one. The message of an error is the reason to show. */
  onCreate: (values: ProjectFormValues) => Promise<{ id: string }>;
  onEdit: (project: ProjectListRow, values: ProjectFormValues) => Promise<unknown>;
  onDelete: (input: { projectId: string; confirmName: string }) => Promise<unknown>;
  onSaveAsTemplate: (input: { projectId: string; name: string }) => Promise<unknown>;
  /**
   * Pins a project for the person, or unpins it. The lists show it at once, and show what was there
   * before when it fails.
   */
  onPin: (project: ProjectListRow, isPinned: boolean) => Promise<unknown>;
  /** Loads the workspace's own projects again, after a change, and returns them. */
  onReload: () => Promise<readonly ProjectListRow[]>;
}) {
  const intl = useIntl();
  const tableColumns = useProjectFieldTableColumns(links);
  const listColumns = useProjectsTableColumns({ hasSources: tms.isConnected });
  // The list and the table share their columns, and so their widths.
  const listLayout = useTableLayout("projects");
  const projectFailure = useFailureNotice();
  const templateFailure = useFailureNotice();
  const deleteFailure = useFailureNotice();
  const pinFailure = useFailureNotice();
  const done = useDoneMark();
  const createProject = useAction({
    onStart: projectFailure.clear,
    run: onCreate,
    onDone: async ({ id }, values) => {
      pageStore.closeProjectDialog(false);
      const rows = await onReload();
      if (pageStore.showsNativeProject(id, rows)) {
        done.show(intl.formatMessage(doneMarkMessages.created), id);
        return;
      }
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- A search or a filter hides the new row.
      toast.success(
        intl.formatMessage(
          values.copyFromProjectId
            ? projectsPageViewMessages.projectCopied
            : projectsPageViewMessages.projectCreated,
        ),
      );
    },
    onFail: (values, error) =>
      projectFailure.show(
        intl.formatMessage(
          values.copyFromProjectId
            ? projectsPageViewMessages.copyProjectFailed
            : projectsPageViewMessages.createProjectFailed,
        ),
        error,
      ),
  });
  const saveAsTemplate = useAction({
    onStart: templateFailure.clear,
    run: onSaveAsTemplate,
    onDone: (_result, { projectId }) => {
      pageStore.setTemplateSourceProject(null);
      done.show(intl.formatMessage(projectsPageViewMessages.templateSaved), projectId);
    },
    onFail: (_input, error) =>
      templateFailure.show(intl.formatMessage(projectsPageViewMessages.saveTemplateFailed), error),
  });
  const updateProject = useAction({
    onStart: projectFailure.clear,
    run: ({ project, values }: { project: ProjectListRow; values: ProjectFormValues }) =>
      onEdit(project, values),
    onDone: async (_result, { project }) => {
      pageStore.closeProjectDialog(false);
      await onReload();
      done.show(intl.formatMessage(doneMarkMessages.saved), project.id);
    },
    onFail: (_input, error) =>
      projectFailure.show(intl.formatMessage(projectsPageViewMessages.updateProjectFailed), error),
  });
  const deleteProject = useAction({
    onStart: deleteFailure.clear,
    run: onDelete,
    onDone: async (_result, { projectId }) => {
      const project = nativeProjects.find((row) => row.id === projectId);
      const list = project?.isPinned ? removedPinned : removed;
      if (project) list.remove(project, intl.formatMessage(doneMarkMessages.deleted));
      pageStore.setDeleteProject(null);
      await onReload();
    },
    onFail: (_input, error) =>
      deleteFailure.show(intl.formatMessage(deleteProjectDialogMessages.failed), error),
  });

  const pinProject = useAction({
    onStart: pinFailure.clear,
    run: ({ project, isPinned }: { project: ProjectListRow; isPinned: boolean }) =>
      onPin(project, isPinned),
    onFail: ({ isPinned }, error) =>
      pinFailure.show(
        intl.formatMessage(
          isPinned ? projectsPageViewMessages.pinFailed : projectsPageViewMessages.unpinFailed,
        ),
        error,
      ),
  });

  const hasTmsConnection = tms.isConnected;
  const tmsProjects = tms.projects;
  const allProjects = useMemo(
    () => [...tmsProjects, ...nativeProjects],
    [nativeProjects, tmsProjects],
  );
  const fieldTextOf = (project: { customFieldValues?: CustomFieldValues }) =>
    fieldSearchText(
      fields?.fields ?? [],
      project.customFieldValues ?? NO_CUSTOM_FIELD_VALUES,
      intl,
    );
  const filteredNativeProjects = pageStore.filterProjects(nativeProjects, fieldTextOf);
  const filteredTmsProjects = pageStore.filterProjects(tmsProjects);
  // Only our own projects have the workspace's fields.
  const canShowTable = Boolean(fields?.isUseful) && pageStore.sourceFilter !== "tms";
  const table = canShowTable && pageStore.view === "table" ? fields : undefined;
  // The list has no columns for fields, so it can't show that it is sorted by one.
  const { sort } = pageStore.tableView;
  const listSort = sort && listColumns.some(({ id }) => id === sort.fieldId) ? sort : null;
  const sortList = (projects: readonly ProjectListRow[]) =>
    sortProjects(projects, { fields: [], view: { sort: listSort } }, intl);
  const showsNative = pageStore.sourceFilter !== "tms";
  const showsTmsProjects = pageStore.sourceFilter !== "native";
  const nativePins = splitPinned(filteredNativeProjects);
  const tmsPins = splitPinned(filteredTmsProjects);
  // The table is one list, so pinned projects come first there until people sort it.
  // One list for both sources. The TMS answers later, so its projects come after our own until
  // people sort the list: rows that are already there don't move.
  const listedProjects = table
    ? sortProjects([...nativePins.pinned, ...nativePins.others], table, intl)
    : sortList([
        ...(showsNative ? nativePins.others : []),
        ...(showsTmsProjects ? tmsPins.others : []),
      ]);
  const visibleProjects = listedProjects.slice(0, pageStore.visibleCount);
  const removed = useRemovedRow(visibleProjects, projectKey, pageStore.searchQuery);
  const { pinned } = splitPinned([
    ...(showsNative ? nativePins.pinned : []),
    ...(showsTmsProjects ? tmsPins.pinned : []),
  ]);
  const pinnedProjects = sortList(pinned);
  const removedPinned = useRemovedRow(pinnedProjects, projectKey, pageStore.searchQuery);
  const hasMoreProjects = visibleProjects.length < listedProjects.length;

  // Before the browser paints, so the strip comes in one step with the projects.
  useLayoutEffect(() => {
    pageStore.syncRecentProjects(allProjects);
  }, [allProjects, pageStore]);

  const isSavingProject = createProject.isPending || updateProject.isPending;
  const { copiedProject } = pageStore;
  const projectDialogTitle =
    pageStore.projectDialogMode === "edit"
      ? intl.formatMessage(projectsPageViewMessages.editProjectTitle)
      : copiedProject
        ? intl.formatMessage(projectsPageViewMessages.copyProjectTitle)
        : intl.formatMessage(projectsPageViewMessages.createProjectTitle);
  const projectDialogDescription =
    pageStore.projectDialogMode === "edit"
      ? intl.formatMessage(projectsPageViewMessages.editProjectDescription)
      : copiedProject
        ? intl.formatMessage(projectsPageViewMessages.copyProjectDescription, {
            projectName: copiedProject.name,
          })
        : intl.formatMessage(projectsPageViewMessages.createProjectDescription);
  const initialProjectValues = useMemo(
    () =>
      pageStore.projectDialogMode === "edit" && pageStore.editingProject
        ? createProjectFormFromRow(pageStore.editingProject)
        : copiedProject
          ? createProjectCopyForm(copiedProject, {
              name: intl.formatMessage(projectsPageViewMessages.copyProjectName, {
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

  const hasAnyProjects =
    removed.hasRemoved ||
    removedPinned.hasRemoved ||
    nativeProjects.length > 0 ||
    tmsProjects.length > 0;
  const isLoadingProjects = !hasAnyProjects && nativeQuery.isLoading;
  const isTmsProjectsLoading = tms.query.isLoading || tms.isFetching;
  const hasFilteredResults = pinnedProjects.length > 0 || visibleProjects.length > 0;
  const tmsProviderName = tms.name ?? intl.formatMessage(projectsPageViewMessages.tmsFallbackName);
  const hasTmsPrimaryWorkflow = hasTmsConnection && tmsProjects.length > 0;
  const compactNativeEmpty = hasTmsPrimaryWorkflow && nativeProjects.length === 0;

  const pinning: ProjectPinning = {
    lastPinnedId: pageStore.lastPinnedId,
    onPin: ({ id }, isPinned) => {
      const project = allProjects.find((row) => row.id === id);
      if (!project) return;
      pageStore.setLastPinnedId(id);
      pinProject.start({ project, isPinned });
    },
  };

  function saveProject(values: ProjectFormValues) {
    if (pageStore.projectDialogMode === "edit" && pageStore.editingProject) {
      updateProject.start({ project: pageStore.editingProject, values });
      return;
    }

    createProject.start(values);
  }

  const createProjectAction =
    hasTmsPrimaryWorkflow && nativeProjects.length === 0 ? (
      <Button
        type="button"
        size="sm"
        onClick={() => pageStore.openCreateProjectDialog()}
        variant="outline"
        width="full-on-mobile"
        disabled={isSavingProject}
      >
        <PlusIcon />
        <FormattedMessage {...projectsPageViewMessages.createNativeProject} />
      </Button>
    ) : (
      <Button
        type="button"
        size="sm"
        onClick={() => pageStore.openCreateProjectDialog()}
        width="full-on-mobile"
        disabled={isSavingProject}
      >
        <PlusIcon />
        <FormattedMessage {...projectsPageViewMessages.createProject} />
      </Button>
    );

  // What people can do to our own projects, pinned or not.
  const nativeActions = {
    onEditProject: canEditProjects
      ? (project: ProjectListRow) => pageStore.openEditProjectDialog(project)
      : undefined,
    onDeleteProject: canEditProjects
      ? (project: ProjectListRow) => pageStore.setDeleteProject(project)
      : undefined,
    onCopyProject: canEditProjects
      ? (project: ProjectListRow) => pageStore.openCopyProjectDialog(project)
      : undefined,
    onSaveAsTemplate: canManageTemplates
      ? (project: ProjectListRow) => pageStore.setTemplateSourceProject(project)
      : undefined,
  };

  const pinnedSection =
    removedPinned.rows.length > 0 ? (
      <ProjectsTable
        groupLabel={intl.formatMessage(projectsPageViewMessages.pinned)}
        totalCount={pinnedProjects.length}
        projects={removedPinned.rows}
        projectsQuery={LOADED_QUERY}
        isSavingProject={isSavingProject}
        isDeletingProject={deleteProject.isPending}
        links={links}
        provider={provider}
        variant="native"
        {...nativeActions}
        markAt={(projectId) => removedPinned.markAt(projectId) ?? done.markAt(projectId)}
        isRemoved={(projectId) => removedPinned.markAt(projectId) !== null}
        onOpenProject={(projectId) => pageStore.openProject(projectId, allProjects)}
        pinning={pinning}
      />
    ) : null;

  const loadingRows = useLoadingRows(
    `projects:${pageStore.organizationSlug}`,
    nativeQuery.isSuccess ? nativePins.others.length : null,
  );
  const lastRecentCount = useLastRecentProjectCount(pageStore.organizationSlug);
  const isLoadingList = showsNative && nativeQuery.isLoading;
  const isNativeMissing = showsNative && nativeQuery.isError;
  // The TMS is still on its way, or needs people to do something. It says so below the projects.
  const isTmsMissing =
    showsTmsProjects &&
    !isLoadingList &&
    (hasTmsConnection || isTmsProjectsLoading) &&
    !tms.query.isSuccess;
  const sharedTableProps = {
    isSavingProject,
    isDeletingProject: deleteProject.isPending,
    links,
    provider,
  };
  const listSection = (
    <>
      {isNativeMissing ? (
        <ProjectsTable
          {...sharedTableProps}
          projects={NO_PROJECTS}
          projectsQuery={nativeQuery}
          sourceName={
            hasTmsConnection
              ? intl.formatMessage(projectsPageViewMessages.filterHyperlocalise)
              : undefined
          }
          variant="native"
        />
      ) : null}
      <ProjectsTable
        {...sharedTableProps}
        loadingRows={loadingRows}
        // Without pinned projects above it, the list needs no heading.
        groupLabel={
          removedPinned.rows.length > 0 && removed.rows.length > 0
            ? intl.formatMessage(projectsPageViewMessages.otherProjects)
            : undefined
        }
        totalCount={listedProjects.length}
        suppressEmpty={
          Boolean(pageStore.searchQuery.trim()) ||
          pinnedProjects.length > 0 ||
          isNativeMissing ||
          isTmsMissing
        }
        projects={removed.rows}
        projectsQuery={isLoadingList ? nativeQuery : LOADED_QUERY}
        variant={showsNative ? "native" : "tms"}
        compactEmptyNative={compactNativeEmpty}
        {...nativeActions}
        onCreateProject={canEditProjects ? () => pageStore.openCreateProjectDialog() : undefined}
        markAt={(projectId) => removed.markAt(projectId) ?? done.markAt(projectId)}
        isRemoved={(projectId) => removed.markAt(projectId) !== null}
        isNew={(projectId) =>
          done.labelAt(projectId) === intl.formatMessage(doneMarkMessages.created)
        }
        onOpenProject={(projectId) => pageStore.openProject(projectId, allProjects)}
        pinning={pinning}
      />
      {isTmsMissing ? (
        <ProjectsTable
          {...sharedTableProps}
          projects={NO_PROJECTS}
          projectsQuery={tms.query}
          sourceName={tmsProviderName}
          problem={tms.problem}
          variant="tms"
        />
      ) : null}
    </>
  );

  const connectProviderAction = (size?: "sm") => (
    <Button render={links.integrations} variant="outline" size={size}>
      <FormattedMessage {...projectsPageViewMessages.connectProvider} />
    </Button>
  );
  // With a TMS connected, the page keeps its table so both sources stay visible.
  const isFirstVisit = nativeQuery.isSuccess && tms.isKnown && !hasTmsConnection && !hasAnyProjects;

  const connectTmsSection =
    !hasTmsConnection && !isTmsProjectsLoading && tms.isKnown ? (
      <Rows tagName="section" spacing="2u">
        <ProjectsSectionHeader
          title={intl.formatMessage(projectsPageViewMessages.connectTmsTitle)}
          description={intl.formatMessage(projectsPageViewMessages.connectTmsDescription)}
        />
        <Box maxWidth="form" paddingY="2u">
          {connectProviderAction("sm")}
        </Box>
      </Rows>
    ) : null;

  const nativeTotal: TotalState = nativeQuery.isSuccess
    ? "ready"
    : nativeQuery.isError
      ? "failed"
      : "loading";
  const tmsTotal: TotalState = tms.isUnknown
    ? "failed"
    : !tms.isKnown
      ? "loading"
      : !hasTmsConnection || tms.query.isSuccess
        ? "ready"
        : tms.query.isError
          ? "failed"
          : "loading";
  // A total over both sources is only right once both are in.
  const allTotal: TotalState =
    nativeTotal === "failed" || tmsTotal === "failed"
      ? "failed"
      : nativeTotal === "ready" && tmsTotal === "ready"
        ? "ready"
        : "loading";
  const retryNative = nativeTotal === "failed" ? nativeQuery.onRetry : undefined;
  // Signing in to the TMS is what helps then, and the list says so.
  const retryTms =
    tmsTotal !== "failed" || tms.problem
      ? undefined
      : tms.isUnknown
        ? tms.onRetry
        : tms.query.onRetry;
  const retryAll =
    retryNative || retryTms
      ? () => {
          retryNative?.();
          retryTms?.();
        }
      : undefined;

  const showsControls = hasAnyProjects || isLoadingProjects;
  const layouts = {
    layouts: canShowTable
      ? [
          {
            id: "list" as const,
            label: intl.formatMessage(projectsPageViewMessages.viewList),
            icon: <ListIcon />,
          },
          {
            id: "table" as const,
            label: intl.formatMessage(projectsPageViewMessages.viewTable),
            icon: <TableIcon />,
          },
        ]
      : undefined,
    layout: pageStore.view,
    onLayoutChange: (view: ProjectsView) => pageStore.setView(view),
  };
  const shownCount = (table ? 0 : removedPinned.rows.length) + removed.rows.length;
  const listEnd =
    isLoadingList || !hasFilteredResults ? null : (
      <ListEnd
        things="projects"
        shown={shownCount}
        total={(table ? 0 : pinnedProjects.length) + listedProjects.length}
        onShowMore={hasMoreProjects ? () => pageStore.loadMoreProjects() : undefined}
      />
    );

  return (
    <SearchMatchProvider matcher={wordsMatcher(pageStore.searchQuery)}>
      <PageShell minWidth="0" data-testid="page-projects">
        {isFirstVisit ? null : (
          <ProjectFigures projects={allProjects} state={allTotal} now={now} onRetry={retryAll} />
        )}

        <ListToolbar
          title={intl.formatMessage(projectsPageViewMessages.pageTitle)}
          views={
            showsControls && hasTmsConnection ? (
              <ViewToolbarViews
                views={[
                  {
                    id: "all",
                    kind: "system",
                    label: intl.formatMessage(projectsPageViewMessages.filterAll),
                  },
                  {
                    id: "native",
                    kind: "system",
                    label: intl.formatMessage(projectsPageViewMessages.filterHyperlocalise),
                  },
                  { id: "tms", kind: "system", label: tmsProviderName },
                ]}
                selectedViewId={pageStore.sourceFilter}
                onSelectView={(view) => pageStore.setSourceFilter(view as ProjectSourceFilter)}
              />
            ) : undefined
          }
          search={
            showsControls
              ? {
                  value: pageStore.searchQuery,
                  onChange: (value) => pageStore.setSearchQuery(value),
                  label: intl.formatMessage(projectsPageViewMessages.searchLabel),
                  placeholder: intl.formatMessage(projectsPageViewMessages.searchPlaceholder),
                }
              : undefined
          }
          controls={
            showsControls ? (
              table ? (
                <FieldTableMenus columns={tableColumns} data={table} layouts={layouts} />
              ) : (
                <>
                  {canShowTable ? <ViewToolbarDisplayMenu {...layouts} /> : null}
                  {/* On phones the rows have no columns. */}
                  <Box hideBelow="small">
                    <TableColumnsMenu columns={listColumns} table={listLayout} />
                  </Box>
                </>
              )
            ) : null
          }
          actions={
            canEditProjects && !isFirstVisit ? (
              <PlanLimitedAction planLimit={projectLimit}>{createProjectAction}</PlanLimitedAction>
            ) : null
          }
        />

        {isLoadingProjects && lastRecentCount > 0 ? (
          <RecentProjectsLoading count={lastRecentCount} />
        ) : hasAnyProjects ? (
          <RecentProjectsStrip
            links={links}
            projects={pageStore.recentProjects}
            allProjects={allProjects}
            onOpenProject={(projectId) => pageStore.openProject(projectId, allProjects)}
          />
        ) : null}

        {hasAnyProjects &&
        pageStore.searchQuery.trim() &&
        !hasFilteredResults &&
        !nativeQuery.isLoading &&
        !isTmsProjectsLoading ? (
          <NothingFound
            things="projects"
            query={pageStore.searchQuery}
            onClearSearch={() => pageStore.setSearchQuery("")}
          />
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
            {pinFailure.notice}
            {table ? (
              <Rows spacing="1.5u">
                {table.notice}
                <ProjectFieldTable
                  projects={removed.rows}
                  fields={table}
                  links={links}
                  canEdit={canEditProjects}
                  isLoading={nativeQuery.isLoading}
                  isNew={(projectId) =>
                    done.labelAt(projectId) === intl.formatMessage(doneMarkMessages.created)
                  }
                  onOpenProject={(projectId) => pageStore.openProject(projectId, allProjects)}
                  pinning={pinning}
                  menuDisabled={isSavingProject || deleteProject.isPending}
                  {...nativeActions}
                />
              </Rows>
            ) : (
              <ProjectsTableFrame
                label={intl.formatMessage(projectsPageViewMessages.pageTitle)}
                table={listLayout}
                columns={listColumns}
                sort={listSort && { columnId: listSort.fieldId, descending: listSort.descending }}
                onSortChange={(next) =>
                  pageStore.setTableView({
                    sort: next && { fieldId: next.columnId, descending: next.descending },
                  })
                }
              >
                {pinnedSection}
                {listSection}
              </ProjectsTableFrame>
            )}
            {listEnd}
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
          templates={templates}
          fields={fields?.fields}
          canCopyAccess={canManageTemplates}
          planLimit={projectLimit}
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
          failure={templateFailure.notice}
          onOpenChange={(open) => {
            if (!open) {
              templateFailure.clear();
              pageStore.setTemplateSourceProject(null);
            }
          }}
          onSave={saveAsTemplate.start}
        />
        <DeleteProjectDialog
          project={pageStore.deleteProject}
          isDeleting={deleteProject.isPending}
          failure={deleteFailure.notice}
          onOpenChange={(open) => {
            if (!open) {
              pageStore.setDeleteProject(null);
              deleteFailure.clear();
            }
          }}
          onDelete={deleteProject.start}
        />
        {fields?.dialogs}
      </PageShell>
    </SearchMatchProvider>
  );
});
