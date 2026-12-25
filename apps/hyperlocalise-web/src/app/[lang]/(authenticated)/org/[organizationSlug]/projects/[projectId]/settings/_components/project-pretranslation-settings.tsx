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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { TranslationMemoriesIcon } from "@/components/ui/app-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { PretranslationFields } from "@/components/projects/pretranslation-fields";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import type { ProjectContentEditorBehavior } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";

import { projectContentEditorBehaviorMessages } from "./project-content-editor-behavior-settings.messages";
import { projectPretranslationMessages } from "./project-pretranslation-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

/** The project's pre-translation settings; they share the Content Editor behavior endpoint. */
export function ProjectPretranslationSettings({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  // The same key as the Content Editor behavior section, so the page loads the settings once.
  const queryKey = ["project-content-editor-behavior", organizationSlug, projectId];
  const behaviorQuery = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.contentEditorBehavior(organizationSlug, projectId);
        return body.contentEditorBehavior as ProjectContentEditorBehavior;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(projectContentEditorBehaviorMessages.loadError),
          ),
          { cause: error },
        );
      }
    },
  });
  const updateMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (change: Partial<PretranslationPolicy>) => {
      try {
        const body = await goSvcClient.project.updateContentEditorBehavior(
          organizationSlug,
          projectId,
          { pretranslation: change },
        );
        return body.contentEditorBehavior;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(projectContentEditorBehaviorMessages.updateError),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: (contentEditorBehavior, change) => {
      queryClient.setQueryData(queryKey, contentEditorBehavior);
      done.show(intl.formatMessage(doneMarkMessages.saved), Object.keys(change)[0]);
    },
    onError: (error) =>
      failure.show(intl.formatMessage(projectContentEditorBehaviorMessages.updateError), error),
  });
  const pretranslation = behaviorQuery.data?.pretranslation;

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
        icon={TranslationMemoriesIcon}
        tone="beam"
        title={<FormattedMessage {...projectPretranslationMessages.title} />}
        description={<FormattedMessage {...projectPretranslationMessages.description} />}
      />
      {behaviorQuery.isLoading || !pretranslation ? (
        behaviorQuery.isError ? null : (
          <Spinner />
        )
      ) : (
        <PretranslationFields
          idPrefix="project-pretranslation"
          value={pretranslation}
          markAt={done.markAt}
          disabled={!canManage || updateMutation.isPending}
          onChange={(change) => updateMutation.mutate(change)}
        />
      )}
      {failure.notice}
    </Box>
  );
}
