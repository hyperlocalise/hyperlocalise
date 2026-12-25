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
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useJobTemplateOptions } from "@/lib/projects/job-templates/use-job-template-options";
import { DefaultJobTemplateSettings } from "@/packages/projects/editing-project-settings/default-job-template-settings";
import { defaultJobTemplateSelectMessages } from "@/packages/projects/editing-projects/default-job-template-select.messages";

import { translationProjectQueryKey } from "../../_components/project-page-shell";

/** Loads the job templates of the workspace and saves the one a project uses by default. */
export function ProjectDefaultJobTemplateSettings({
  organizationSlug,
  projectId,
  defaultJobTemplateId,
}: {
  organizationSlug: string;
  projectId: string;
  defaultJobTemplateId: string | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const jobTemplatesQuery = useJobTemplateOptions(organizationSlug, {
    errorMessage: intl.formatMessage(defaultJobTemplateSelectMessages.loadFailed),
  });

  return (
    <DefaultJobTemplateSettings
      defaultJobTemplateId={defaultJobTemplateId}
      options={jobTemplatesQuery.data ?? []}
      isLoading={jobTemplatesQuery.isPending}
      loadError={jobTemplatesQuery.error?.message}
      onSave={async (next) => {
        await withGoSvcErrorReason(
          goSvcClient.project.update(organizationSlug, projectId, { defaultJobTemplateId: next }),
        );
        await queryClient.invalidateQueries({
          queryKey: translationProjectQueryKey(organizationSlug, projectId),
        });
      }}
    />
  );
}
