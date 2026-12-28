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
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useJobTemplateAssigneeOptions } from "@/components/job-templates/use-job-template-assignee-options";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage, withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  JobTemplateBody,
  JobTemplateRecord,
} from "@/lib/projects/job-templates/job-template-types";
import {
  allJobTemplatesQueryKey,
  jobTemplatesQueryKey,
} from "@/lib/projects/job-templates/job-templates-query-key";
import {
  JobTemplatesPageView,
  type SavedJobTemplate,
} from "@/packages/jobs/setting-up-job-templates/job-templates-page-view";
import { jobTemplatesPageContentMessages as messages } from "@/packages/jobs/setting-up-job-templates/job-templates.messages";

/** Loads and saves the job templates of a workspace. */
export function JobTemplatesPageContent({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [showArchived, setShowArchived] = useState(false);
  const [needsAssignees, setNeedsAssignees] = useState(false);

  const templatesQuery = useQuery({
    queryKey: jobTemplatesQueryKey(organizationSlug, { archived: showArchived }),
    queryFn: async () => {
      try {
        return (await client.jobTemplate.list(organizationSlug, { includeArchived: showArchived }))
          .jobTemplates;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  const assigneeOptions = useJobTemplateAssigneeOptions(organizationSlug, needsAssignees);

  async function save({
    body,
    template,
  }: {
    body: JobTemplateBody;
    template?: JobTemplateRecord;
  }): Promise<SavedJobTemplate> {
    try {
      const { jobTemplate } = template
        ? await client.jobTemplate.update(organizationSlug, template.id, {
            ...body,
            expectedRevision: template.revision,
          })
        : await client.jobTemplate.create(organizationSlug, body);
      return { status: "saved", id: jobTemplate.id };
    } catch (error) {
      const code = error instanceof GoSvcClientError ? error.code : null;
      if (code === "job_template_name_taken") return { status: "name_taken" };
      if (code === "job_template_revision_conflict" && template) {
        const latest = await loadTemplate(template.id);
        if (latest) return { status: "conflict", latest };
      }
      throw new Error(goSvcErrorMessage(error, ""), { cause: error });
    }
  }

  async function loadTemplate(templateId: string): Promise<JobTemplateRecord | null> {
    try {
      return (await client.jobTemplate.get(organizationSlug, templateId)).jobTemplate;
    } catch {
      return null;
    }
  }

  return (
    <JobTemplatesPageView
      templates={templatesQuery.data}
      isPending={templatesQuery.isPending}
      loadError={templatesQuery.isError ? templatesQuery.error.message : null}
      canManage={canManage}
      showArchived={showArchived}
      assigneeOptions={assigneeOptions}
      onShowArchivedChange={setShowArchived}
      onEditorOpen={() => setNeedsAssignees(true)}
      onRetry={() => void templatesQuery.refetch()}
      onReload={async () => {
        await queryClient.invalidateQueries({
          queryKey: allJobTemplatesQueryKey(organizationSlug),
        });
        // The new list reaches the page a tick later. Without it, a restored row would flicker.
        await new Promise((resolve) => setTimeout(resolve));
      }}
      onSave={save}
      onSetArchived={async (templateId, archived) => {
        await withGoSvcErrorReason<unknown>(
          archived
            ? client.jobTemplate.archive(organizationSlug, templateId)
            : client.jobTemplate.restore(organizationSlug, templateId),
        );
      }}
    />
  );
}
