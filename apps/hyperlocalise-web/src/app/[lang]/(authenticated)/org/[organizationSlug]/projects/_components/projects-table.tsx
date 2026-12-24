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
import {
  ArrowSquareOutIcon,
  CopyIcon,
  DotsThreeCircleIcon,
  FilePlusIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import type { UseQueryResult } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { TmsUserConnectionErrorPanel } from "@/components/app-shell/tms-user-connection-prompt";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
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
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";
import { isTmsUserConnectionRequiredError } from "@/lib/providers/credentials/tms-user-connection-shared";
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
import { LanguageRoute } from "@/components/ui/language";

import { ProjectAvatar } from "./project-avatar";
import { isProjectOverdue } from "./project-due-date";
import { type ProjectListRow } from "./project-list";
import { projectsTableMessages } from "./projects-table.messages";

export const PROJECTS_PAGE_SIZE = 12;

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

function ProjectRow({
  project,
  organizationSlug,
  isSavingProject,
  isDeletingProject,
  onEditProject,
  onDeleteProject,
  onCopyProject,
  onSaveAsTemplate,
  onOpenProject,
  highlighted = false,
  onHighlightEnd,
}: {
  project: ProjectListRow;
  organizationSlug: string;
  isSavingProject: boolean;
  isDeletingProject: boolean;
  onEditProject?: (project: ProjectListRow) => void;
  onDeleteProject?: (project: ProjectListRow) => void;
  onCopyProject?: (project: ProjectListRow) => void;
  onSaveAsTemplate?: (project: ProjectListRow) => void;
  onOpenProject?: (projectId: string) => void;
  highlighted?: boolean;
  onHighlightEnd?: () => void;
}) {
  const intl = useIntl();
  const providerName =
    project.source === "external_tms"
      ? getTmsProviderBranding(project.externalProviderKind).name
      : intl.formatMessage(projectsTableMessages.hyperlocaliseProvider);
  const localeRoute = (
    <LanguageRoute source={project.sourceLocale} targets={project.targetLocales} />
  );
  const activityLabel = project.lastActivityAt ? (
    <RelativeTime value={project.lastActivityAt} />
  ) : (
    project.updated || intl.formatMessage(projectsTableMessages.updatedUnavailable)
  );
  const isNativeProject = project.source === "native";
  const projectHref = `/org/${organizationSlug}/projects/${project.id}`;

  return (
    <TableRow
      flash={highlighted}
      onAnimationEnd={(event) => {
        // Tooltip and menu animations bubble here through their portals.
        if (highlighted && event.target === event.currentTarget) onHighlightEnd?.();
      }}
    >
      <TableRowHeader weight="regular">
        <Row spacing="1u" alignY="center" width="auto" minWidth="0">
          <ProjectAvatar project={project} />
          <Box minWidth="0">
            <OrgNavLink
              href={projectHref}
              prefetch
              onClick={() => onOpenProject?.(project.id)}
              className="block truncate text-sm font-medium text-foreground hover:underline"
            >
              {project.name}
            </OrgNavLink>
            <Box maxWidth="form" paddingTop="0.25u">
              <Text size="xsmall" tone="subtle" lineClamp={1}>
                {project.descriptionValue ||
                  intl.formatMessage(projectsTableMessages.noDescriptionYet)}
              </Text>
            </Box>
          </Box>
          {!project.isActive ? (
            <Badge variant="outline">
              <FormattedMessage {...projectsTableMessages.inactiveBadge} />
            </Badge>
          ) : null}
        </Row>
      </TableRowHeader>
      <TableCell>
        <Badge intent={isNativeProject ? "primary" : "neutral"} appearance="muted">
          {isNativeProject ? intl.formatMessage(projectsTableMessages.nativeSource) : providerName}
        </Badge>
      </TableCell>
      <Tooltip>
        <TooltipTrigger render={<TableCell numeric />}>
          {intl.formatNumber(project.targetLocales.length)}
          <VisuallyHidden>{localeRoute}</VisuallyHidden>
        </TooltipTrigger>
        <TooltipContent>{localeRoute}</TooltipContent>
      </Tooltip>
      <TableCell numeric>
        {project.openJobCount > 0 ? (
          <OrgNavLink
            href={`${projectHref}/jobs`}
            prefetch
            className="font-medium text-primary hover:underline"
            aria-label={intl.formatMessage(projectsTableMessages.openJobsCount, {
              count: project.openJobCount,
            })}
          >
            {intl.formatNumber(project.openJobCount)}
          </OrgNavLink>
        ) : (
          intl.formatNumber(0)
        )}
      </TableCell>
      <TableCell align="end" tone="subtle" overflow="nowrap">
        {project.dueAt ? (
          <Text
            tagName="span"
            size="inherit"
            tone={isProjectOverdue(project) ? "critical" : undefined}
          >
            {intl.formatDate(project.dueAt, { dateStyle: "medium" })}
            {isProjectOverdue(project) ? (
              <VisuallyHidden>
                {" "}
                <FormattedMessage {...projectsTableMessages.overdue} />
              </VisuallyHidden>
            ) : null}
          </Text>
        ) : (
          "–"
        )}
      </TableCell>
      <TableCell align="end" tone="subtle" overflow="nowrap">
        {activityLabel}
      </TableCell>
      <TableCell>
        <Box display="flex" flexSize="fixed" alignY="center" spacing="0.5u">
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
          {isNativeProject && onEditProject && onDeleteProject ? (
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
                  <DropdownMenuItem render={<OrgNavLink href={projectHref} prefetch />}>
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
        <TableHead width="narrow" align="end">
          <FormattedMessage {...projectsTableMessages.dueLabel} />
        </TableHead>
        <TableHead width="narrow" align="end">
          <FormattedMessage {...projectsTableMessages.updatedLabel} />
        </TableHead>
        <TableHead width="icon" hideLabel>
          <FormattedMessage {...projectsTableMessages.actionsLabel} />
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

export function ProjectsTable({
  projects,
  projectsQuery,
  isSavingProject,
  isDeletingProject,
  organizationSlug,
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
  highlightedProjectId = null,
  onHighlightEnd,
}: {
  projects: ProjectListRow[];
  projectsQuery: UseQueryResult<ProjectListRow[], Error>;
  isSavingProject: boolean;
  isDeletingProject: boolean;
  organizationSlug: string;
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
  /** Row to flash once, such as a project just created. */
  highlightedProjectId?: string | null;
  onHighlightEnd?: () => void;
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
        ? Array.from({ length: 3 }, (_, index) => (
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
            {variant === "tms" && isTmsUserConnectionRequiredError(projectsQuery.error) ? (
              <TmsUserConnectionErrorPanel
                organizationSlug={organizationSlug}
                resource="projects"
                error={projectsQuery.error}
              />
            ) : (
              <Rows spacing="0.5u" role="alert">
                <TypographyP tone="critical" size="small" weight="medium">
                  <FormattedMessage {...projectsTableMessages.loadFailedTitle} />
                </TypographyP>
                <TypographyP size="xsmall" tone="subtle">
                  {projectsQuery.error.message ||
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
              organizationSlug={organizationSlug}
              isSavingProject={isSavingProject}
              isDeletingProject={isDeletingProject}
              onEditProject={onEditProject}
              onDeleteProject={onDeleteProject}
              onCopyProject={onCopyProject}
              onSaveAsTemplate={onSaveAsTemplate}
              onOpenProject={onOpenProject}
              highlighted={project.id === highlightedProjectId}
              onHighlightEnd={onHighlightEnd}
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
    <Table layout="fixed" minWidth="xlarge" frame="outline" rowHover>
      <ProjectsTableHeader />
      {rows}
    </Table>
  );
}
