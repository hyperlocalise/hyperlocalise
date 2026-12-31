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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { projectContentEditorBehaviorQueryKey } from "@/lib/ai/use-project-ai-disabled-by";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { isWinningPrompt, type NamedEvalRun } from "@/packages/ai/comparing-versions/eval";
import type { WinningPrompt } from "@/packages/ai/comparing-versions/use-winning-prompt";
import { promptChanges, type ProjectPrompt } from "@/packages/ai/comparing-versions/winning-prompt";

import { translationProjectQueryKey } from "../../projects/[projectId]/_components/project-page-shell";
import { evalQueryKeys } from "./eval-queries";

async function loadProjectPrompt(
  { project }: Pick<GoSvcClient, "project">,
  organizationSlug: string,
  projectId: string,
): Promise<ProjectPrompt & { canManage: boolean }> {
  const [{ project: found }, { contentEditorBehavior: behavior }] = await Promise.all([
    project.get(organizationSlug, projectId),
    project.contentEditorBehavior(organizationSlug, projectId),
  ]);
  return {
    styleGuide: found.translationContext,
    examples: behavior.pretranslation.memoryExamples,
    canManage: behavior.canManage,
  };
}

/** Puts the prompt that won into its project: the style guide and whether AI gets examples. */
export function useWinningPrompt(
  organizationSlug: string,
  evalRun: NamedEvalRun | undefined,
): WinningPrompt | undefined {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const won = Boolean(evalRun && isWinningPrompt(evalRun));
  const projectId = evalRun?.run.projectId ?? "";
  const queryKey = [...evalQueryKeys.all(organizationSlug), "project-prompt", projectId];
  const project = useQuery({
    queryKey,
    queryFn: () => loadProjectPrompt(client, organizationSlug, projectId),
    enabled: won && !loading,
  }).data;
  if (!won || !evalRun || !project?.canManage) return undefined;

  const { targetLocale } = evalRun.testSet;
  return {
    changes: promptChanges(project, evalRun, targetLocale),
    language: formatLocaleDisplayName(intl, targetLocale),
    onUse: async () => {
      try {
        // Read again, so that what others changed in the meantime stays.
        const now = await withGoSvcErrorReason(
          loadProjectPrompt(client, organizationSlug, projectId),
        );
        const changes = promptChanges(now, evalRun, targetLocale);
        if (changes?.styleGuide) {
          await withGoSvcErrorReason(
            client.project.update(organizationSlug, projectId, {
              translationContext: changes.styleGuide,
            }),
          );
        }
        if (changes?.examples !== undefined) {
          await withGoSvcErrorReason(
            client.project.updateContentEditorBehavior(organizationSlug, projectId, {
              pretranslation: { memoryExamples: changes.examples },
            }),
          );
        }
      } finally {
        await Promise.all(
          [
            queryKey,
            translationProjectQueryKey(organizationSlug, projectId),
            projectContentEditorBehaviorQueryKey(organizationSlug, projectId),
          ].map((key) => queryClient.invalidateQueries({ queryKey: key })),
        );
      }
    },
    settingsLink: <OrgNavLink href={`/org/${organizationSlug}/projects/${projectId}/settings`} />,
  };
}
