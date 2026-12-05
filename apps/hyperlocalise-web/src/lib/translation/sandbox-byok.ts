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
import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { loadLatestOrganizationProviderCredential } from "@/lib/providers/organization-language-model";

import type { SandboxByokCredential } from "./sandbox-llm";
import {
  TRANSLATION_MODEL_KEY_MISSING,
  type TranslationModelChoice,
} from "./translation-model-choice";

/**
 * The model key a translation runs with: the workspace default, or, when the job names a model,
 * the workspace's key for that model's provider with that model. A named model whose provider has
 * no key fails, so the job does not quietly run on another model.
 */
export async function loadSandboxByokCredential(
  organizationId: string,
  choice?: TranslationModelChoice | null,
): Promise<SandboxByokCredential | null> {
  const loaded = await loadLatestOrganizationProviderCredential(
    organizationId,
    choice ? { provider: choice.provider } : undefined,
  );
  if (!loaded.ok) {
    throw new Error(loaded.message);
  }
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
    .select({ organizationId: schema.jobs.organizationId })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId))
    .limit(1);

  if (!job?.organizationId) {
    return null;
  }

  return loadSandboxByokCredential(job.organizationId);
}
