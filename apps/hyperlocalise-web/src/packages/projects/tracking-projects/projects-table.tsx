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
import type { ReactNode } from "react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypographyP, Text } from "@/components/ui/typography";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableGroupRow,
  TableRowHeader,
} from "@/components/ui/table";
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
  const localeRoute = (
    <LanguageRoute source={project.sourceLocale} targets={project.targetLocales} />
  );
  const isNativeProject = project.source === "native";

  return (
    <TableRow flash={isNew}>
      <TableRowHeader weight="regular">
        <Row spacing="1u" alignY="center" width="auto" minWidth="0">
          <ProjectAvatar
            project={project}
            providerMark={
              project.source === "external_tms" && project.externalProviderKind
                ? provider.renderMark(project.externalProviderKind)
                : undefined
            }
          />
          <Box minWidth="0">
            {removed ? (
              <Text size="small" weight="medium" tone="content" lineClamp={1}>
                {project.name}
              </Text>
            ) : (
              links.project({
                projectId: project.id,
                prefetch: true,
                onClick: () => onOpenProject?.(project.id),
                className:
                  "text-sm font-medium text-foreground hover:underline max-sm:line-clamp-2 sm:block sm:truncate",
                children: project.name,
              })
            )}
            <Box maxWidth="form" paddingTop="0.25u">
              {mark ?? (
                <>
                  <Box hideBelow="small">
                    <Text size="xsmall" tone="subtle" lineClamp={1}>
                      {project.descriptionValue ||
                        intl.formatMessage(projectsTableMessages.noDescriptionYet)}
                    </Text>
                  </Box>
                  <Box hideAbove="small">
                    <ProjectFacts project={project} links={links} />
                  </Box>
                </>
              )}
            </Box>
          </Box>
          {!project.isActive ? (
            <Badge variant="outline">
              <FormattedMessage {...projectsTableMessages.inactiveBadge} />
            </Badge>
          ) : null}
        </Row>
      </TableRowHeader>
      <TableCell hideBelow="small">
        <Badge intent={isNativeProject ? "primary" : "neutral"} appearance="muted">
          {isNativeProject ? intl.formatMessage(projectsTableMessages.nativeSource) : providerName}
        </Badge>
      </TableCell>
      <Tooltip>
        <TooltipTrigger render={<TableCell numeric hideBelow="small" />}>
          {intl.formatNumber(project.targetLocales.length)}
          <VisuallyHidden>{localeRoute}</VisuallyHidden>
        </TooltipTrigger>
        <TooltipContent>{localeRoute}</TooltipContent>
      </Tooltip>
      <TableCell numeric hideBelow="small">
        {project.openJobCount > 0
          ? links.jobs({
              projectId: project.id,
              prefetch: true,
              className: "font-medium text-primary hover:underline",
              "aria-label": intl.formatMessage(projectsTableMessages.openJobsCount, {
                count: project.openJobCount,
              }),
              children: intl.formatNumber(project.openJobCount),
            })
          : intl.formatNumber(0)}
      </TableCell>
      <TableCell align="end" tone="subtle" overflow="nowrap" hideBelow="small">
        {project.dueAt ? <ProjectDueDate project={project} /> : <DueDate value={null} />}
      </TableCell>
      <TableCell align="end" tone="subtle" overflow="nowrap" hideBelow="small">
        <RelativeTime value={project.lastActivityAt} />
      </TableCell>
      <TableCell stackAtEnd>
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
                      <a
                        href={project.externalProjectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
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
                  <DropdownMenuItem
                    render={links.project({ projectId: project.id, prefetch: true })}
                  >
                    <FormattedMessage {...projectsTableMessages.openProject} />
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onEditProject(project)}
                    disabled={isSavingProject}
                  >
                    <PencilSimpleIcon />
                    <FormattedMessage {...projectsTableMessages.editProject} />
                  </DropdownMenuItem>
                  {onCopyProject ? (
                    <DropdownMenuItem
                      onClick={() => onCopyProject(project)}
                      disabled={isSavingProject}
                    >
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
      </TableCell>
    </TableRow>
  );
}

/** The column titles, once for the groups below them. */
export function ProjectsTableHeader() {
  return (
    <TableHeader background="muted">
      <TableRow>
        <TableHead>
          <FormattedMessage {...projectsTableMessages.projectLabel} />
        </TableHead>
        <TableHead width="narrow">
          <FormattedMessage {...projectsTableMessages.sourceLabel} />
        </TableHead>
        <TableHead width="narrow" numeric>
          <FormattedMessage {...projectsTableMessages.localesLabel} />
        </TableHead>
        <TableHead width="narrow" numeric>
          <FormattedMessage {...projectsTableMessages.openJobsLabel} />
        </TableHead>
        <TableHead width="medium" align="end">
          <FormattedMessage {...projectsTableMessages.dueLabel} />
        </TableHead>
        <TableHead width="narrow" align="end">
          <FormattedMessage {...projectsTableMessages.updatedLabel} />
        </TableHead>
        <TableHead width="narrow" hideLabel>
          <FormattedMessage {...projectsTableMessages.actionsLabel} />
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

/** Projects of one source, with what people can do to them. */
export function ProjectsTable({
  projects,
  projectsQuery,
  loadingRows = 3,
  isSavingProject,
  isDeletingProject,
  links,
  provider,
  problem,
  variant,
  compactEmptyNative = false,
  groupLabel,
  totalCount = projects.length,
  grouped = false,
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
  variant: "native" | "tms";
  compactEmptyNative?: boolean;
  groupLabel?: string;
  totalCount?: number;
  grouped?: boolean;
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

  const rows = (
    // Remounts once loading ends so the rows fade in over the skeleton (opacity only; this page is
    // opened many times a day). Searching and paging keep the same tbody and do not fade.
    <TableBody
      key={projectsQuery.isLoading ? "loading" : "ready"}
      fadeIn={!projectsQuery.isLoading}
    >
      {groupLabel ? (
        <TableGroupRow
          colSpan={7}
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
      {projectsQuery.isLoading
        ? Array.from({ length: loadingRows }, (_, index) => (
            <TableRow
              key={index}
              aria-busy="true"
              aria-label={intl.formatMessage(projectsTableMessages.loadingProjects)}
            >
              <TableCell colSpan={7}>
                <Row spacing="1.5u" alignY="center" width="auto">
                  <Skeleton shape="tile" size={8} />
                  <Skeleton height={8} width="1/3" />
                  <Skeleton height={4} width="1/4" align="end" />
                </Row>
              </TableCell>
            </TableRow>
          ))
        : null}
      {projectsQuery.isError ? (
        <TableRow>
          <TableCell colSpan={7}>
            {problem ?? (
              <Rows spacing="0.5u" role="alert">
                <TypographyP tone="critical" size="small" weight="medium">
                  <FormattedMessage {...projectsTableMessages.loadFailedTitle} />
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
          <TableCell colSpan={7}>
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
          <TableCell colSpan={7} align="center">
            <Button type="button" variant="outline" size="sm" onClick={onLoadMore}>
              <FormattedMessage {...projectsTableMessages.loadMore} />
            </Button>
          </TableCell>
        </TableRow>
      ) : null}
    </TableBody>
  );
  return grouped ? (
    rows
  ) : (
    <Table stackBelow="small" layout="fixed" minWidth="xlarge" frame="outline" rowHover>
      <ProjectsTableHeader />
      {rows}
    </Table>
  );
}
