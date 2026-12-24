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
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { isMachineTranslationChoice } from "@/lib/providers/shared/model-preferences";

import { sandboxCliRunsLara } from "./sandbox-cli-version";
import type { SandboxByokCredential, SandboxMachineTranslation } from "./sandbox-llm";
import {
  MACHINE_TRANSLATION_NOT_SUPPORTED,
  readTranslationModelChoice,
  TRANSLATION_MODEL_KEY_MISSING,
  type TranslationModelChoice,
} from "./translation-model-choice";

/** Lara, or a failure while the pinned sandbox CLI cannot run it. It never switches to an LLM. */
function sandboxMachineTranslation(engineId: LaraEngineId): SandboxMachineTranslation {
  if (!sandboxCliRunsLara()) throw new Error(MACHINE_TRANSLATION_NOT_SUPPORTED);
  return { managed: true, provider: "lara", engineId };
}

/**
 * The model key a translation runs with: the workspace default, or, when the job names a model,
 * the workspace's key for that model's provider with that model. A named model whose provider has
 * no key fails, so the job does not quietly run on another model. A machine translation engine
 * fails too: the sandbox only runs LLMs for now.
 */
export async function loadSandboxByokCredential(
  organizationId: string,
  choice?: TranslationModelChoice | null,
): Promise<SandboxByokCredential | null> {
  if (choice && isMachineTranslationChoice(choice)) {
    return sandboxMachineTranslation(choice.id);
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
      return sandboxMachineTranslation(loaded.engineId);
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

  const payload = job.inputPayload as { metadata?: Record<string, unknown> } | null;
  return loadSandboxByokCredential(
    job.organizationId,
    readTranslationModelChoice(payload?.metadata),
  );
}
