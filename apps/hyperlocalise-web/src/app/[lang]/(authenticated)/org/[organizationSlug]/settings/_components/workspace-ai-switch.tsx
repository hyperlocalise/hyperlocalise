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
import { LoadingRows } from "@/components/ui/loading-shapes";
import { AiSwitch } from "@/packages/ai/switching-ai/ai-switch";
import { aiSwitchMessages as messages } from "@/packages/ai/switching-ai/ai-switch.messages";
import { useOptionalAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { SettingsSection } from "@/components/settings/settings-section";
import { Text } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

/** The switch that lets AI work on the workspace's content. It wins over every team and project. */
export function WorkspaceAiSwitch({
  organizationSlug,
  canUpdateWorkspace,
}: {
  organizationSlug: string;
  canUpdateWorkspace: boolean;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const appShell = useOptionalAppShellStore();
  const queryKey = ["workspace-ai-disabled", organizationSlug];
  const workspaceQuery = useQuery({
    queryKey,
    queryFn: async () => (await client.workspace.get(organizationSlug)).workspace.aiDisabled,
  });
  const update = useMutation({
    onMutate: failure.clear,
    mutationFn: async (aiDisabled: boolean) =>
      (await client.workspace.update(organizationSlug, { aiDisabled })).workspace.aiDisabled,
    onSuccess: async (aiDisabled) => {
      queryClient.setQueryData(queryKey, aiDisabled);
      appShell?.setAiDisabled(aiDisabled);
      done.show(intl.formatMessage(doneMarkMessages.saved));
      // Every project's setting says which wider switch has AI off, so all of them changed.
      await queryClient.invalidateQueries({
        queryKey: ["project-content-editor-behavior", organizationSlug],
      });
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.saveFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });

  return (
    <SettingsSection title={intl.formatMessage(messages.sectionTitle)}>
      {workspaceQuery.data !== undefined ? (
        <AiSwitch
          scope="workspace"
          aiDisabled={workspaceQuery.data}
          canChange={canUpdateWorkspace}
          isSaving={update.isPending}
          done={done.markAt()}
          failure={failure.notice}
          onChange={(aiDisabled) => update.mutate(aiDisabled)}
        />
      ) : workspaceQuery.isError ? (
        <Text size="small" tone="critical">
          {intl.formatMessage(messages.loadFailed)}
        </Text>
      ) : (
        <LoadingRows rows={1} value flush />
      )}
    </SettingsSection>
  );
}
