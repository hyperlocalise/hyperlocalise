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
"use client";

import { StackIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useJobTemplateOptions } from "@/lib/projects/job-templates/use-job-template-options";
import { Box } from "@/components/ui/layout/box";

import { DefaultJobTemplateSelect } from "@/packages/projects/editing-projects/default-job-template-select";
import { defaultJobTemplateSelectMessages } from "@/packages/projects/editing-projects/default-job-template-select.messages";
import { translationProjectQueryKey } from "../../_components/project-page-shell";
import { projectDefaultJobTemplateSettingsMessages as messages } from "./project-default-job-template-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

/** Picks the native project's default job template; each change saves right away. */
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
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const jobTemplatesQuery = useJobTemplateOptions(organizationSlug, {
    errorMessage: intl.formatMessage(defaultJobTemplateSelectMessages.loadFailed),
  });

  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (next: string | null) => {
      try {
        return await goSvcClient.project.update(organizationSlug, projectId, {
          defaultJobTemplateId: next,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: translationProjectQueryKey(organizationSlug, projectId),
      });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const value = save.isPending ? (save.variables ?? null) : defaultJobTemplateId;

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={StackIcon}
        tone="spruce"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
      />
      <DefaultJobTemplateSelect
        value={value}
        done={done.markAt()}
        options={jobTemplatesQuery.data ?? []}
        disabled={save.isPending || jobTemplatesQuery.isPending}
        error={jobTemplatesQuery.isError ? jobTemplatesQuery.error.message : undefined}
        onChange={(next) => {
          if (next !== defaultJobTemplateId) {
            save.mutate(next);
          }
        }}
      />
      {failure.notice}
    </Box>
  );
}
