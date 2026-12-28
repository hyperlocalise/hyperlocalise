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
import { workspaceKeyFailureCause } from "@/lib/job-events/failure-cause";
import { createLogger } from "@/lib/log";
import { MachineTranslationError } from "@/lib/providers/machine-translation/machine-translation-error";
import type { OwnKeyEngineClient } from "@/lib/providers/machine-translation/own-key-engine-client";
import {
  engineLanguageFor,
  type EngineLanguages,
} from "@/lib/providers/machine-translation/own-key-engine-languages";
import type { MachineTranslationBackend } from "@/lib/translation/machine-translation-string-engine";
import { classifyModelFailure } from "@/lib/translation/model-failure";

const logger = createLogger("own-key-engine");

/** DeepL or Google Translate on the workspace's own key, which the provider bills. */
export function ownKeyEngineBackend(
  client: Pick<OwnKeyEngineClient, "provider" | "translate" | "languages">,
): MachineTranslationBackend {
  return {
    languageCodes: async () => {
      const listed = await listEngineLanguages(client);
      return (locale, side) => engineLanguageFor(client.provider, locale, side, listed);
    },
    translate: (input) => client.translate(input),
    failureCause: (error) => {
      logger.warn(failureDetails(client, error), "machine translation failed");
      return workspaceKeyFailureCause(classifyModelFailure(error));
    },
  };
}

/** Null when the list can't be read: the engine then decides on each request. */
export async function listEngineLanguages(
  client: Pick<OwnKeyEngineClient, "provider" | "languages">,
): Promise<EngineLanguages | null> {
  try {
    return await client.languages();
  } catch (error) {
    logger.warn(failureDetails(client, error), "an engine's language list could not be read");
    return null;
  }
}

function failureDetails(client: Pick<OwnKeyEngineClient, "provider">, error: unknown) {
  const known = error instanceof MachineTranslationError;
  return {
    provider: client.provider,
    code: known ? error.code : "unknown",
    statusCode: known ? error.statusCode : undefined,
  };
}
