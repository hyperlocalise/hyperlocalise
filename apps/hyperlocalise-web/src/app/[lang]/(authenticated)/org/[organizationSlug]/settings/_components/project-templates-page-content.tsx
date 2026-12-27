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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage, withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useJobTemplateOptions } from "@/lib/projects/job-templates/use-job-template-options";
import { projectTemplatesQueryKey } from "@/lib/projects/project-templates/project-templates-query-key";
import { defaultJobTemplateSelectMessages } from "@/packages/projects/editing-projects/default-job-template-select.messages";
import { toProjectTemplateBody } from "@/packages/projects/setting-up-project-templates/project-template-form";
import { ProjectTemplatesPageView } from "@/packages/projects/setting-up-project-templates/project-templates-page-view";
import { projectTemplatesPageContentMessages as messages } from "@/packages/projects/setting-up-project-templates/project-templates.messages";

const RESOURCE_PAGE_SIZE = 100;

/** Loads and saves the project templates of a workspace. */
export function ProjectTemplatesPageContent({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();

  const templatesQuery = useQuery({
    queryKey: projectTemplatesQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        return (await client.projectTemplate.list(organizationSlug)).projectTemplates;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  // Pickers for the editor; only managers open it.
  const resourcesQuery = useQuery({
    queryKey: ["project-template-resources", organizationSlug],
    enabled: canManage,
    queryFn: async () => {
      const [teams, memories, glossaries] = await Promise.all([
        client.team.list(organizationSlug),
        client.memory.list(organizationSlug, { limit: RESOURCE_PAGE_SIZE }),
        client.glossary.list(organizationSlug, { limit: RESOURCE_PAGE_SIZE }),
      ]);
      return {
        // A vendor team holds no projects, so a template cannot name one.
        teams: teams.teams
          .filter((team) => !team.isVendor)
          .map((team) => ({ id: team.id, name: team.name })),
        memories: memories.memories.map((memory) => ({
          id: memory.id,
          name: memory.name,
          canWrite: memory.source === "native" && memory.status === "active",
        })),
        glossaries: glossaries.glossaries.map((glossary) => ({
          id: glossary.id,
          name: glossary.name,
          sourceLocale: glossary.sourceLocale,
          icon: glossary.icon,
        })),
      };
    },
  });

  const jobTemplatesQuery = useJobTemplateOptions(organizationSlug, {
    enabled: canManage,
    errorMessage: intl.formatMessage(defaultJobTemplateSelectMessages.loadFailed),
  });

  return (
    <ProjectTemplatesPageView
      templates={templatesQuery.data}
      isPending={templatesQuery.isPending}
      loadError={templatesQuery.isError ? templatesQuery.error.message : null}
      canManage={canManage}
      resources={resourcesQuery.data}
      resourcesFailed={resourcesQuery.isError}
      jobTemplates={jobTemplatesQuery.data ?? []}
      onRetry={() => void templatesQuery.refetch()}
      onReload={() =>
        queryClient.invalidateQueries({ queryKey: projectTemplatesQueryKey(organizationSlug) })
      }
      onSave={async ({ values, templateId }) => {
        const body = toProjectTemplateBody(values);
        const { projectTemplate } = await withGoSvcErrorReason(
          templateId
            ? client.projectTemplate.update(organizationSlug, templateId, body)
            : client.projectTemplate.create(organizationSlug, body),
        );
        return projectTemplate;
      }}
      onDelete={async (templateId) => {
        await withGoSvcErrorReason(client.projectTemplate.delete(organizationSlug, templateId));
      }}
    />
  );
}
