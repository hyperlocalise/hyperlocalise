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
import { useIntl } from "react-intl";

import { useOrgRouter } from "@/lib/navigation/use-org-router";

import { BreadcrumbCrumbSelector } from "./breadcrumb-crumb-selector";
import { breadcrumbCrumbSelectorMessages as messages } from "./breadcrumb-crumb-selector.messages";
import { buildProjectPath } from "./navigation-config";
import { useOrganizationProjectOptions } from "./use-organization-project-options";

type ProjectBreadcrumbSelectorProps = {
  organizationSlug: string;
  projectId: string;
  projectName: string;
  section: string | null;
  isLast?: boolean;
};

export function ProjectBreadcrumbSelector({
  organizationSlug,
  projectId,
  projectName,
  section,
  isLast = false,
}: ProjectBreadcrumbSelectorProps) {
  const intl = useIntl();
  const router = useOrgRouter();
  const projectsQuery = useOrganizationProjectOptions(organizationSlug);

  const options = projectsQuery.data ?? [];
  const resolvedOptions =
    options.some((project) => project.value === projectId) || !projectId
      ? options
      : [{ value: projectId, label: projectName }, ...options];

  function handleSelect(nextProjectId: string) {
    if (nextProjectId === projectId) {
      return;
    }

    router.push(
      section
        ? buildProjectPath(organizationSlug, nextProjectId, section)
        : buildProjectPath(organizationSlug, nextProjectId),
    );
  }

  return (
    <BreadcrumbCrumbSelector
      value={projectId}
      label={projectName}
      href={buildProjectPath(organizationSlug, projectId)}
      options={resolvedOptions}
      onSelect={handleSelect}
      isLoading={projectsQuery.isPending}
      isError={projectsQuery.isLoadingError}
      menuLabel={intl.formatMessage(messages.switchProject)}
      isLast={isLast}
    />
  );
}
