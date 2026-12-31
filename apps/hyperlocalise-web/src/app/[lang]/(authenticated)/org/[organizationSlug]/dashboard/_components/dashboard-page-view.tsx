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
import type { ComponentProps } from "react";
import Image from "next/image";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { buildCreateHref } from "@/hooks/use-open-create-from-url";
import { projectsTableMessages } from "@/packages/projects/tracking-projects/projects-table.messages";
import { recordRecentProjectVisit } from "@/packages/projects/tracking-projects/recent-projects";
import type {
  OverviewJobNames,
  OverviewLinkRenderer,
  OverviewLinks,
} from "@/packages/workspace/viewing-overview/overview-links";
import { OverviewPage } from "@/packages/workspace/viewing-overview/overview-page";

import { PROJECT_OVERVIEW_CALM_MESH_SRC } from "../../projects/[projectId]/_components/project-overview-mesh-stage";
import { WorkspaceProjectAvatar } from "../../projects/_components/workspace-project-avatar";
import { formatOverviewJobKind, formatOverviewTitle } from "./overview-titles";

const renderLink: OverviewLinkRenderer = ({ href, className, children, onClick, ariaLabel }) => (
  <OrgNavLink href={href} className={className} onClick={onClick} aria-label={ariaLabel}>
    {children}
  </OrgNavLink>
);

function overviewLinks(organizationSlug: string): OverviewLinks {
  const orgHref = `/org/${organizationSlug}`;
  return {
    jobs: `${orgHref}/jobs`,
    myJobs: `${orgHref}/my-jobs`,
    projects: `${orgHref}/projects`,
    queries: `${orgHref}/issues`,
    automations: `${orgHref}/automations`,
    createProject: buildCreateHref(`${orgHref}/projects`),
    inviteTeammates: `${orgHref}/settings/members`,
    files: (projectId) => `${orgHref}/projects/${encodeURIComponent(projectId)}/files`,
    sync: (projectId) => `${orgHref}/projects/${encodeURIComponent(projectId)}/sync`,
    newJob: (projectId) =>
      buildCreateHref(`${orgHref}/projects/${encodeURIComponent(projectId)}/jobs`),
    importMemory: buildCreateHref(`${orgHref}/translation-memories`),
    importGlossary: buildCreateHref(`${orgHref}/glossaries`),
  };
}

/** The overview with the app's links, pictures and names for projects and jobs. */
export function DashboardPageView({
  organizationSlug,
  overview,
  ...props
}: Omit<
  ComponentProps<typeof OverviewPage>,
  | "metricsBackground"
  | "links"
  | "jobNames"
  | "renderProjectAvatar"
  | "onOpenProject"
  | "renderLink"
> & { organizationSlug: string }) {
  const intl = useIntl();
  const jobNames: OverviewJobNames = {
    title: (title) => formatOverviewTitle(title, intl),
    kind: (jobKind, jobType) => formatOverviewJobKind(jobKind, jobType, intl),
  };

  return (
    <OverviewPage
      {...props}
      overview={{
        ...overview,
        projects: overview.projects.map((project) => ({
          ...project,
          description:
            project.description?.trim() ||
            intl.formatMessage(projectsTableMessages.noDescriptionYet),
        })),
      }}
      metricsBackground={
        <Image
          src={PROJECT_OVERVIEW_CALM_MESH_SRC}
          alt=""
          aria-hidden
          fill
          sizes="(min-width: 1280px) 72rem, 100vw"
          className="object-cover object-center"
          priority
        />
      }
      links={overviewLinks(organizationSlug)}
      jobNames={jobNames}
      renderProjectAvatar={(project) => (
        <WorkspaceProjectAvatar
          project={{
            id: project.id,
            name: project.name,
            icon: project.icon,
            logoUrl: project.logoUrl ?? null,
            externalProviderKind: project.providerKind,
            source: project.source,
          }}
        />
      )}
      onOpenProject={(projectId) => recordRecentProjectVisit(organizationSlug, projectId)}
      renderLink={renderLink}
    />
  );
}
