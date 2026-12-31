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
import { z } from "zod";

import { isUnavailableEngine } from "@/api/routes/provider-credential/provider-credential.shared";
import { memberFlagAuth } from "@/lib/flags/member-flag-auth";
import type { FailureCause } from "@/lib/job-events/failure-cause";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import { machineTranslationChoiceFor } from "@/lib/providers/shared/model-preferences";
import { loadMachineTranslationBackend } from "@/lib/translation/generation";

/** Requests in flight at once. All of an account's work shares its rate limit. */
const CONCURRENCY = 4;

const requestSchema = z.object({
  organizationId: z.uuid(),
  /** Empty once the person who started the run is gone. */
  userId: z.union([z.uuid(), z.literal("")]),
  model: z.string(),
  sourceLocale: z.string().min(1),
  targetLocale: z.string().min(1),
  texts: z.array(z.string().max(100_000)).max(20),
});

type Translated = { text: string } | { cause: FailureCause };

/**
 * Translates an eval's strings with Lara, DeepL or Google Translate, whose keys only this app reads
 * (`internal/evals/engine.go`). Without texts it says whether the workspace can use the engine for
 * the languages. The worker checks the answers. Nobody is billed, as for the eval's AI models.
 */
export async function translateWithEngine(payload: Record<string, unknown>): Promise<ActionResult> {
  const request = requestSchema.safeParse(payload);
  const choice = request.success ? machineTranslationChoiceFor(request.data.model) : undefined;
  if (!request.success || !choice) {
    return fail(400, "invalid_engine_translation", "Choose an engine, two languages and texts");
  }
  const { organizationId, userId, sourceLocale, targetLocale, texts } = request.data;
  if (choice.source === "managed") {
    const auth = userId ? await memberFlagAuth({ organizationId, userId }) : null;
    if (!auth || (await isUnavailableEngine(choice, auth))) {
      return fail(
        403,
        "machine_translation_unavailable",
        "Machine translation is not available in this workspace",
      );
    }
  }
  const backend = await loadMachineTranslationBackend(organizationId, choice);
  if (!backend) return fail(404, "provider_credential_not_found", "No key is connected");

  const codeFor = await backend.languageCodes();
  const source = codeFor(sourceLocale, "source");
  const target = codeFor(targetLocale, "target");
  if (!source || !target) {
    return fail(422, "model_language_unsupported", "The engine doesn't translate these languages");
  }
  const translations = await mapWithConcurrency(
    texts,
    CONCURRENCY,
    async (text): Promise<Translated> => {
      try {
        const translated = await backend.translate({ text, source, target });
        return translated.trim() ? { text: translated } : { cause: "empty_answer" };
      } catch (error) {
        return { cause: backend.failureCause(error) };
      }
    },
  );
  return ok({ translations });
}
