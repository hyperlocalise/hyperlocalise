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
import type { ProviderAgentTranslationQueue } from "@/lib/workflow/types";

import { ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { createAgentRun, failAgentRun } from "../agent-runs/agent-runs";
import { getJobProviderActionDefinition } from "@/lib/providers/jobs/job-provider-actions";
import type { ExternalTmsProviderKind } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { resolveEffectiveTmsAgentAutomationSettings } from "./tms-agent-automation-settings-store";

export type TmsAgentAutomationQueues = {
  providerAgentTranslationQueue?: ProviderAgentTranslationQueue;
};

export type SyncedExternalJobContext = {
  organizationId: string;
  projectId: string;
  providerKind: ExternalTmsProviderKind;
  providerCredentialId: string | null;
  hyperlocaliseJobId: string;
  externalJobId: string;
  externalTaskId: string | null;
  targetLocales: string[];
  isNewlySynced: boolean;
};

export async function runTmsAgentAutomationForSyncedJob(
  input: SyncedExternalJobContext & { queues?: TmsAgentAutomationQueues },
) {
  if (!input.isNewlySynced) {
    return { triggered: [] as string[] };
  }

  const settings = await resolveEffectiveTmsAgentAutomationSettings({
    organizationId: input.organizationId,
    projectId: input.projectId,
    providerCredentialId: input.providerCredentialId,
  });

  const triggered: string[] = [];

  const automationLocales = settings.autoDraftTranslations.locales.filter((locale) =>
    input.targetLocales.includes(locale),
  );

  const translationQueue = input.queues?.providerAgentTranslationQueue;
  if (settings.autoDraftTranslations.enabled && translationQueue && automationLocales.length > 0) {
    const aiFeatures = await ensureAiFeaturesAllowed({
      organizationId: input.organizationId,
      capability: "translation",
    });
    if (!aiFeatures.ok) {
      return { triggered };
    }

    const translateRun = await createAutomationAgentRun({
      ...input,
      action: "translate_with_agent",
      automationLocales,
    });

    if (translateRun) {
      const enqueued = await enqueueAgentRunOrFail({
        organizationId: input.organizationId,
        runId: translateRun.id,
        queueUnavailableMessage: "agent translation queue unavailable",
        enqueue: () =>
          translationQueue.enqueue({
            agentRunId: translateRun.id,
            organizationId: input.organizationId,
          }),
      });
      if (enqueued) {
        triggered.push("translate_with_agent");
      }
    }
  }

  return { triggered };
}

async function createAutomationAgentRun(input: {
  organizationId: string;
  projectId: string;
  providerKind: ExternalTmsProviderKind;
  hyperlocaliseJobId: string;
  externalJobId: string;
  externalTaskId: string | null;
  action: "translate_with_agent";
  automationLocales?: string[];
}) {
  const actionDefinition = getJobProviderActionDefinition(input.action);
  if (!actionDefinition) {
    return null;
  }

  return createAgentRun({
    organizationId: input.organizationId,
    providerKind: input.providerKind,
    externalJobId: input.externalJobId,
    externalTaskId: input.externalTaskId,
    kind: actionDefinition.agentRunKind,
    inputSnapshot: {
      ...actionDefinition.inputSnapshot,
      action: input.action,
      hyperlocaliseJobId: input.hyperlocaliseJobId,
      projectId: input.projectId,
      triggeredBy: "tms_automation",
      ...(input.automationLocales && input.automationLocales.length > 0
        ? { automationLocales: input.automationLocales }
        : {}),
    },
    hyperlocaliseJobId: input.hyperlocaliseJobId,
  });
}

async function enqueueAgentRunOrFail(input: {
  organizationId: string;
  runId: string;
  queueUnavailableMessage: string;
  enqueue: () => Promise<unknown>;
}) {
  try {
    await input.enqueue();
    return true;
  } catch (error) {
    await failAgentRun({
      runId: input.runId,
      organizationId: input.organizationId,
      outputSummary: { code: "agent_run_queue_unavailable" },
      warnings: [error instanceof Error ? error.message : input.queueUnavailableMessage],
    });
    return false;
  }
}
