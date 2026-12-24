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

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { AiSwitch } from "@/components/ai-switch/ai-switch";
import { aiSwitchMessages as messages } from "@/components/ai-switch/ai-switch.messages";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { projectContentEditorBehaviorQueryKey } from "@/lib/ai/use-project-ai-disabled-by";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

/** The project's own AI switch. It shares the Content Editor behavior endpoint and its query. */
export function ProjectAiSwitch({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const queryKey = projectContentEditorBehaviorQueryKey(organizationSlug, projectId);
  const behaviorQuery = useQuery({
    queryKey,
    queryFn: async () =>
      (await client.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
  });
  const update = useMutation({
    onMutate: failure.clear,
    mutationFn: async (aiDisabled: boolean) =>
      (
        await client.project.updateContentEditorBehavior(organizationSlug, projectId, {
          aiDisabled,
        })
      ).contentEditorBehavior,
    onSuccess: (behavior) => {
      queryClient.setQueryData(queryKey, behavior);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.saveFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });
  const behavior = behaviorQuery.data;
  const disabledBy = behavior?.aiDisabledBy ?? null;

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      paddingX="2u"
      paddingTop="2u"
    >
      <ProjectSettingsSectionHeading
        icon={UnicornIcon}
        tone="beam"
        title={intl.formatMessage(messages.sectionTitle)}
      />
      {behavior ? (
        <AiSwitch
          scope="project"
          aiDisabled={behavior.aiDisabled ?? false}
          offAbove={disabledBy === "project" ? null : disabledBy}
          canChange={canManage}
          isSaving={update.isPending}
          done={done.markAt()}
          failure={failure.notice}
          onChange={(aiDisabled) => update.mutate(aiDisabled)}
        />
      ) : behaviorQuery.isError ? (
        <Text size="small" tone="critical">
          {intl.formatMessage(messages.loadFailed)}
        </Text>
      ) : (
        <Spinner />
      )}
    </Box>
  );
}
