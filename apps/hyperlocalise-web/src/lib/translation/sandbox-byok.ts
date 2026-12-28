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
import { hyperlocaliseAgentModelId } from "@/lib/agent-runtime/loops/model-id";
import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { loadLatestOrganizationProviderCredential } from "@/lib/providers/organization-language-model";
import { loadMachineTranslationKey } from "@/lib/providers/credentials/organization-machine-translation-keys";
import {
  isMachineTranslationChoice,
  type MachineTranslationChoice,
} from "@/lib/providers/shared/model-preferences";

import { sandboxCliRunsLara } from "./sandbox-cli-version";
import type { SandboxByokCredential, SandboxMachineTranslation } from "./sandbox-llm";
import {
  MACHINE_TRANSLATION_NOT_SUPPORTED,
  TRANSLATION_MODEL_KEY_MISSING,
  type TranslationModelChoice,
} from "./translation-model-choice";
import { loadTranslationModelGroups } from "./translation-model-groups";

/**
 * The engine a job runs on: Lara, or a failure while the pinned sandbox CLI cannot run it, or
 * another engine with the workspace's key. It never switches to an LLM.
 */
async function sandboxMachineTranslation(
  organizationId: string,
  choice: MachineTranslationChoice,
): Promise<SandboxMachineTranslation> {
  if (choice.source === "managed") {
    if (!sandboxCliRunsLara()) throw new Error(MACHINE_TRANSLATION_NOT_SUPPORTED);
    return { managed: true, provider: "lara", engineId: choice.id };
  }
  const apiKey = await loadMachineTranslationKey(organizationId, choice.provider);
  if (!apiKey) throw new Error(TRANSLATION_MODEL_KEY_MISSING);
  return { managed: false, provider: choice.provider, apiKey };
}

/**
 * The model key a translation runs with: the workspace default, or, when the job names a model,
 * the workspace's key for that model's provider with that model. A named model whose provider has
 * no key fails, so the job does not quietly run on another model.
 */
export async function loadSandboxByokCredential(
  organizationId: string,
  choice?: TranslationModelChoice | null,
): Promise<SandboxByokCredential | null> {
  if (choice && isMachineTranslationChoice(choice)) {
    return sandboxMachineTranslation(organizationId, choice);
  }
  if (choice?.source === "managed")
    return choice.id === hyperlocaliseAgentModelId
      ? null
      : { managed: true, provider: choice.provider, model: choice.id };
  const loaded = await loadLatestOrganizationProviderCredential(
    organizationId,
    choice ? { provider: choice.provider } : undefined,
  );
  if (!loaded.ok) {
    if (loaded.code === MACHINE_TRANSLATION_NOT_SUPPORTED)
      return sandboxMachineTranslation(organizationId, loaded.engine);
    throw new Error(loaded.message);
  }
  if (loaded.managed && loaded.managed.id !== hyperlocaliseAgentModelId)
    return { managed: true, provider: loaded.managed.provider, model: loaded.managed.id };
  if (!choice) {
    return loaded.credential;
  }
  if (!loaded.credential) {
    throw new Error(TRANSLATION_MODEL_KEY_MISSING);
  }

  return { ...loaded.credential, model: choice.id };
}

/** The model key of a job that translates into one language, such as an emailed file. */
export async function loadSandboxByokCredentialForJob(
  jobId: string,
): Promise<SandboxByokCredential | null> {
  const [job] = await db
    .select({ organizationId: schema.jobs.organizationId, inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId))
    .limit(1);

  if (!job?.organizationId) {
    return null;
  }

  const payload = job.inputPayload as {
    metadata?: Record<string, unknown>;
    targetLocales?: string[];
  } | null;
  const [group] = await loadTranslationModelGroups({
    organizationId: job.organizationId,
    metadata: payload?.metadata,
    targetLocales: payload?.targetLocales ?? [],
  });
  return loadSandboxByokCredential(job.organizationId, group?.model);
}
