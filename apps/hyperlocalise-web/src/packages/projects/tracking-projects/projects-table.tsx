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
import { NoValue } from "@/components/ui/no-value";
import { createContext, use, useMemo, type ReactNode } from "react";
import {
  ArrowSquareOutIcon,
  CopyIcon,
  DotsThreeCircleIcon,
  FilePlusIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { RowName } from "@/components/ui/row-name";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypographyP, Text } from "@/components/ui/typography";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableGroupRow,
  TableRowHeader,
} from "@/components/ui/table";
import {
  TableColumnHead,
  TableColumnWidths,
  useTableColumnControls,
  type TableControlledColumn,
} from "@/components/ui/table-column-head";
import {
  tableColumnWidths,
  type TABLE_COLUMN_REM,
  type TableSort,
  LANGUAGES_COLUMN_SIZE,
} from "@/components/ui/table-column-layout";
import {
  TableRowSizeProvider,
  useTableRowSize,
  type TableLayoutState,
} from "@/components/ui/use-table-layout";
import { RelativeTime } from "@/components/ui/relative-time";
import { LanguageList, LanguageRoute } from "@/components/ui/language";

import { ProjectAvatar } from "./project-avatar";
import { DueDate } from "@/components/ui/due-date";
import { ProjectDueDate } from "./project-due-date";
import { ProjectPinButton, type ProjectPinning } from "./project-pin-button";
import type { ProjectListLinks, ProjectListQuery, ProjectListRow } from "./project-list";
import { projectsTableMessages } from "./projects-table.messages";

export const PROJECTS_PAGE_SIZE = 12;

/** How a TMS is shown. The app has the names and logos. */
export type ProjectProviderDisplay = {
  name: (providerKind: string | null) => string;
  /** The small logo on a project's icon. */
  renderMark: (providerKind: string) => ReactNode;
};

function NativeEmptyState({
  compact,
  onCreateProject,
}: {
  compact: boolean;
  onCreateProject?: () => void;
}) {
  if (compact) {
    return (
      <TypographyP lineHeight="loose" size="small" tone="subtle">
        <FormattedMessage
          {...projectsTableMessages.nativeEmptyCompact}
          values={{
            action: (chunks) =>
              onCreateProject ? (
                <Button
                  type="button"
                  variant="link"
                  onClick={onCreateProject}
                  underline="always"
                  tone="muted"
                >
                  {chunks}
                </Button>
              ) : (
                chunks
              ),
          }}
        />
      </TypographyP>
    );
  }

  return (
    <Box maxWidth="form" paddingY="3u">
      <Rows spacing="1.5u">
        <TypographyP size="small" weight="medium" tone="content">
          <FormattedMessage {...projectsTableMessages.nativeEmptyTitle} />
        </TypographyP>
        <TypographyP lineHeight="loose" size="small" tone="subtle">
          <FormattedMessage {...projectsTableMessages.nativeEmptyDescription} />
        </TypographyP>
      </Rows>
    </Box>
  );
}

/** On a phone the facts are one line under the name, because the columns have no room. */
function ProjectFacts({ project, links }: { project: ProjectListRow; links: ProjectListLinks }) {
  const intl = useIntl();
  return (
    <Text tagName="div" size="xsmall" tone="subtle">
      <Row spacing="1.5u" spacingY="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
        <LanguageList locales={project.targetLocales} show="code" limit={3} />
        {project.openJobCount > 0
          ? links.jobs({
              projectId: project.id,
              className: "font-medium text-primary hover:underline",
              children: intl.formatMessage(projectsTableMessages.openJobsCount, {
                count: project.openJobCount,
              }),
            })
          : null}
        {project.dueAt ? <ProjectDueDate project={project} /> : null}
        <RelativeTime value={project.lastActivityAt} />
      </Row>
    </Text>
  );
}

function ProjectRow({
  project,
  links,
  provider,
  isSavingProject,
  isDeletingProject,
  onEditProject,
  onDeleteProject,
  onCopyProject,
  onSaveAsTemplate,
  onOpenProject,
  pinning,
  mark,
  removed = false,
  isNew = false,
}: {
  project: ProjectListRow;
  links: ProjectListLinks;
  provider: ProjectProviderDisplay;
  isSavingProject: boolean;
  isDeletingProject: boolean;
  onEditProject?: (project: ProjectListRow) => void;
  onDeleteProject?: (project: ProjectListRow) => void;
  onCopyProject?: (project: ProjectListRow) => void;
  onSaveAsTemplate?: (project: ProjectListRow) => void;
  onOpenProject?: (projectId: string) => void;
  pinning?: ProjectPinning;
  /** What just happened to the project, in place of its description. */
  mark?: ReactNode;
  /** The project is gone, and its row is about to go. */
  removed?: boolean;
  isNew?: boolean;
}) {
  const intl = useIntl();
  const providerName =
    project.source === "external_tms"
      ? provider.name(project.externalProviderKind)
      : intl.formatMessage(projectsTableMessages.hyperlocaliseProvider);
  const columns = use(ShownColumnsContext);
  const isCompact = useTableRowSize() === "compact";
  const isNativeProject = project.source === "native";
  const cells: Record<Exclude<ProjectColumnId, "name" | "actions">, ReactNode> = {
    source: (
      <Badge intent={isNativeProject ? "primary" : "neutral"} appearance="muted">
        {isNativeProject ? intl.formatMessage(projectsTableMessages.nativeSource) : providerName}
      </Badge>
    ),
    languages: (
      <Tooltip>
        <TooltipTrigger render={<Box display="flex" minWidth="0" />}>
          <LanguageList locales={project.targetLocales} collapses empty={<NoValue />} />
        </TooltipTrigger>
        <TooltipContent>
          <LanguageRoute source={project.sourceLocale} targets={project.targetLocales} />
        </TooltipContent>
      </Tooltip>
    ),
    openJobs:
      project.openJobCount > 0
        ? links.jobs({
            projectId: project.id,
            prefetch: true,
            className: "font-medium text-primary hover:underline",
            "aria-label": intl.formatMessage(projectsTableMessages.openJobsCount, {
              count: project.openJobCount,
            }),
            children: intl.formatNumber(project.openJobCount),
          })
        : intl.formatNumber(0),
    due: project.dueAt ? <ProjectDueDate project={project} /> : <DueDate value={null} />,
    updated: <RelativeTime value={project.lastActivityAt} />,
  };
  const actions = (
    <Box display="flex" flexSize="fixed" alignY="center" spacing="0.5u">
      {pinning && !removed ? <ProjectPinButton project={project} pinning={pinning} /> : null}
      {project.externalProjectUrl ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="quiet"
                render={
                  <a href={project.externalProjectUrl} target="_blank" rel="noopener noreferrer" />
                }
              >
                <ArrowSquareOutIcon />
                <VisuallyHidden>
                  {intl.formatMessage(projectsTableMessages.openInProviderSrOnly, {
                    projectName: project.name,
                  })}
                </VisuallyHidden>
              </Button>
            }
          />
          <TooltipContent side="bottom" align="center">
            {intl.formatMessage(projectsTableMessages.openInProvider, {
              providerName,
            })}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {isNativeProject && !removed && onEditProject && onDeleteProject ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="quiet"
                aria-label={intl.formatMessage(projectsTableMessages.actionsForProject, {
                  projectName: project.name,
                })}
                disabled={isDeletingProject || isSavingProject}
              />
            }
          >
            <DotsThreeCircleIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem render={links.project({ projectId: project.id, prefetch: true })}>
                <FormattedMessage {...projectsTableMessages.openProject} />
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onEditProject(project)} disabled={isSavingProject}>
                <PencilSimpleIcon />
                <FormattedMessage {...projectsTableMessages.editProject} />
              </DropdownMenuItem>
              {onCopyProject ? (
                <DropdownMenuItem onClick={() => onCopyProject(project)} disabled={isSavingProject}>
                  <CopyIcon />
                  <FormattedMessage {...projectsTableMessages.copyProject} />
                </DropdownMenuItem>
              ) : null}
              {onSaveAsTemplate ? (
                <DropdownMenuItem onClick={() => onSaveAsTemplate(project)}>
                  <FilePlusIcon />
                  <FormattedMessage {...projectsTableMessages.saveAsTemplate} />
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDeleteProject(project)}
                disabled={isDeletingProject || isSavingProject}
              >
                <TrashIcon />
                <FormattedMessage {...projectsTableMessages.deleteProject} />
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </Box>
  );

  return (
    <TableRow flash={isNew}>
      {columns.map((column) =>
        column.id === "name" ? (
          <TableRowHeader key={column.id}>
            <Box data-column-content={column.id} minWidth="0">
              <RowName
                fullName={project.name}
                leading={
                  <ProjectAvatar
                    project={project}
                    compact={isCompact}
                    providerMark={
                      project.source === "external_tms" && project.externalProviderKind
                        ? provider.renderMark(project.externalProviderKind)
                        : undefined
                    }
                  />
                }
                name={
                  removed
                    ? project.name
                    : links.project({
                        projectId: project.id,
                        prefetch: true,
                        onClick: () => onOpenProject?.(project.id),
                        children: project.name,
                      })
                }
                mark={
                  project.isActive ? null : (
                    <Badge variant="outline" size="sm">
                      <FormattedMessage {...projectsTableMessages.inactiveBadge} />
                    </Badge>
                  )
                }
                detail={
                  mark ??
                  (project.descriptionValue ? (
                    <Box hideBelow="small">
                      <Text size="inherit" lineClamp={1} dir="auto" lang="">
                        {project.descriptionValue}
                      </Text>
                    </Box>
                  ) : null)
                }
              />
              {removed ? null : (
                <Box hideAbove="small" paddingTop="0.5u">
                  <ProjectFacts project={project} links={links} />
                </Box>
              )}
            </Box>
          </TableRowHeader>
        ) : column.id === "actions" ? (
          <TableCell key={column.id} stackAtEnd>
            {actions}
          </TableCell>
        ) : (
          <TableCell key={column.id} numeric={column.numeric} hideBelow="small">
            <Box data-column-content={column.id} minWidth="0">
              {cells[column.id]}
            </Box>
          </TableCell>
        ),
      )}
    </TableRow>
  );
}

type ProjectColumnId = "name" | "source" | "languages" | "openJobs" | "due" | "updated" | "actions";

type ProjectColumn = TableControlledColumn & {
  id: ProjectColumnId;
  label: string;
  width: keyof typeof TABLE_COLUMN_REM;
};

/** The columns of the list, for the list and for the menu above it. */
export function useProjectsTableColumns({
  hasSources,
}: {
  /** A TMS is connected, so each project says where it is from. */
  hasSources: boolean;
}): readonly ProjectColumn[] {
  const intl = useIntl();
  return useMemo(
    () => [
      {
        id: "name",
        label: intl.formatMessage(projectsTableMessages.projectLabel),
        primary: true,
        width: "fill",
      },
      ...(hasSources
        ? [
            {
              id: "source",
              label: intl.formatMessage(projectsTableMessages.sourceLabel),
              width: "narrow",
            } as const,
          ]
        : []),
      {
        id: "languages",
        label: intl.formatMessage(projectsTableMessages.localesLabel),
        kind: "number",
        ...LANGUAGES_COLUMN_SIZE,
      },
      {
        id: "openJobs",
        label: intl.formatMessage(projectsTableMessages.openJobsLabel),
        kind: "number",
        numeric: true,
        width: "narrow",
      },
      {
        id: "due",
        label: intl.formatMessage(projectsTableMessages.dueLabel),
        kind: "date",
        width: "compact",
      },
      {
        id: "updated",
        label: intl.formatMessage(projectsTableMessages.updatedLabel),
        kind: "date",
        width: "compact",
      },
      {
        id: "actions",
        label: intl.formatMessage(projectsTableMessages.actionsLabel),
        actions: true,
        width: "narrow",
      },
    ],
    [hasSources, intl],
  );
}

const ShownColumnsContext = createContext<readonly ProjectColumn[]>([]);

/** The table around the projects: its headings, which pinned and other projects share. */
export function ProjectsTableFrame({
  label,
  columns,
  table,
  sort,
  onSortChange,
  children,
}: {
  label: string;
  /** From `useProjectsTableColumns`. */
  columns: readonly ProjectColumn[];
  table: TableLayoutState;
  sort: TableSort | null;
  onSortChange: (sort: TableSort | null) => void;
  /** A `ProjectsTable` for each group. */
  children: ReactNode;
}) {
  const controls = useTableColumnControls({
    columns,
    layout: table.layout,
    onLayoutChange: table.onLayoutChange,
    sort,
    onSortChange,
  });
  const { shown } = controls;
  const widths = tableColumnWidths(shown, table.layout.widths);
  return (
    <TableRowSizeProvider value={table.rowSize}>
      <ShownColumnsContext value={shown}>
        <Box ref={controls.root}>
          <Table
            aria-label={label}
            stackBelow="small"
            layout="fixed"
            density={table.rowSize === "compact" ? "one-line" : "two-lines"}
            minWidth={{ rem: widths.total }}
            stickyFirstColumn
            stickyOn="above-phones"
            stickyLastColumn
            frame="card"
            rowHover
          >
            <TableColumnWidths widths={widths} stacks />
            <TableHeader background="muted">
              <TableRow>
                {shown.map((column) =>
                  column.actions ? (
                    <TableHead key={column.id} hideLabel>
                      {column.label}
                    </TableHead>
                  ) : (
                    <TableColumnHead key={column.id} column={column} controls={controls} sortable />
                  ),
                )}
              </TableRow>
            </TableHeader>
            {children}
          </Table>
          <VisuallyHidden aria-live="polite">{controls.announcement}</VisuallyHidden>
        </Box>
      </ShownColumnsContext>
    </TableRowSizeProvider>
  );
}

/** Projects of any source, with what people can do to them, in a `ProjectsTableFrame`. */
export function ProjectsTable({
  projects,
  projectsQuery,
  loadingRows = 3,
  isSavingProject,
  isDeletingProject,
  links,
  provider,
  problem,
  sourceName,
  variant,
  compactEmptyNative = false,
  groupLabel,
  totalCount = projects.length,
  suppressEmpty = false,
  hasMore = false,
  onLoadMore,
  onEditProject,
  onDeleteProject,
  onCopyProject,
  onSaveAsTemplate,
  onCreateProject,
  onOpenProject,
  pinning,
  markAt,
  isRemoved,
  isNew,
}: {
  projects: ProjectListRow[];
  projectsQuery: ProjectListQuery;
  /** Rows to hold while the projects load. */
  loadingRows?: number;
  isSavingProject: boolean;
  isDeletingProject: boolean;
  links: ProjectListLinks;
  provider: ProjectProviderDisplay;
  /** What people must do before the projects can load, in place of the error. */
  problem?: ReactNode;
  /** Named in the error, when another source did load. */
  sourceName?: string;
  /** Whose words the empty list uses. */
  variant: "native" | "tms";
  compactEmptyNative?: boolean;
  groupLabel?: string;
  totalCount?: number;
  suppressEmpty?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  onEditProject?: (project: ProjectListRow) => void;
  onDeleteProject?: (project: ProjectListRow) => void;
  onCopyProject?: (project: ProjectListRow) => void;
  onSaveAsTemplate?: (project: ProjectListRow) => void;
  onCreateProject?: () => void;
  onOpenProject?: (projectId: string) => void;
  /** Lets people pin projects. */
  pinning?: ProjectPinning;
  /** What just happened to a project, from `useDoneMark` or `useRemovedRow`. */
  markAt?: (projectId: string) => ReactNode;
  isRemoved?: (projectId: string) => boolean;
  /** Tints the row. */
  isNew?: (projectId: string) => boolean;
}) {
  const intl = useIntl();
  const columns = use(ShownColumnsContext);
  const span = columns.length;

  return (
    // Remounts once loading ends so the rows fade in over the skeleton (opacity only; this page is
    // opened many times a day). Searching and paging keep the same tbody and do not fade.
    <TableBody
      key={projectsQuery.isLoading ? "loading" : "ready"}
      fadeIn={!projectsQuery.isLoading}
    >
      {groupLabel ? (
        <TableGroupRow
          colSpan={span}
          count={
            projectsQuery.isSuccess ? (
              <FormattedMessage
                {...projectsTableMessages.projectCount}
                values={{ count: totalCount }}
              />
            ) : undefined
          }
        >
          {groupLabel}
        </TableGroupRow>
      ) : null}
      {projectsQuery.isLoading ? (
        <TableLoadingRows
          columns={columns.map((column) => ({
            loadingShape: column.primary ? "identity" : undefined,
            numeric: column.numeric,
            hideBelow: column.primary ? undefined : "small",
          }))}
          rows={loadingRows}
        />
      ) : null}
      {projectsQuery.isError ? (
        <TableRow>
          <TableCell colSpan={span}>
            {problem ?? (
              <Rows spacing="0.5u" role="alert">
                <TypographyP tone="critical" size="small" weight="medium">
                  {sourceName ? (
                    <FormattedMessage
                      {...projectsTableMessages.loadSourceFailedTitle}
                      values={{ source: sourceName }}
                    />
                  ) : (
                    <FormattedMessage {...projectsTableMessages.loadFailedTitle} />
                  )}
                </TypographyP>
                <TypographyP size="xsmall" tone="subtle">
                  {projectsQuery.error?.message ||
                    intl.formatMessage(projectsTableMessages.loadFailedFallback)}
                </TypographyP>
              </Rows>
            )}
          </TableCell>
        </TableRow>
      ) : null}
      {projectsQuery.isSuccess && projects.length === 0 && !suppressEmpty ? (
        <TableRow>
          <TableCell colSpan={span}>
            {variant === "native" ? (
              <NativeEmptyState compact={compactEmptyNative} onCreateProject={onCreateProject} />
            ) : (
              <Rows spacing="1u">
                <TypographyP size="small" weight="medium">
                  <FormattedMessage {...projectsTableMessages.emptyTmsTitle} />
                </TypographyP>
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...projectsTableMessages.emptyTmsDescription} />
                </TypographyP>
              </Rows>
            )}
          </TableCell>
        </TableRow>
      ) : null}
      {projectsQuery.isSuccess
        ? projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              links={links}
              provider={provider}
              isSavingProject={isSavingProject}
              isDeletingProject={isDeletingProject}
              onEditProject={onEditProject}
              onDeleteProject={onDeleteProject}
              onCopyProject={onCopyProject}
              onSaveAsTemplate={onSaveAsTemplate}
              onOpenProject={onOpenProject}
              pinning={pinning}
              mark={markAt?.(project.id)}
              removed={isRemoved?.(project.id)}
              isNew={isNew?.(project.id)}
            />
          ))
        : null}
      {hasMore && projectsQuery.isSuccess && onLoadMore ? (
        <TableRow>
          <TableCell colSpan={span} align="center">
            <Button type="button" variant="outline" size="sm" onClick={onLoadMore}>
              <FormattedMessage {...projectsTableMessages.loadMore} />
            </Button>
          </TableCell>
        </TableRow>
      ) : null}
    </TableBody>
  );
}
