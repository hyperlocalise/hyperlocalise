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
import { addLaraCharacters, type LaraCharacters } from "@/lib/billing/lara-characters";
import { recordLaraUsage, type LaraUsage } from "@/lib/billing/lara-usage";
import type { DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import type { LaraClient } from "@/lib/providers/lara/lara-client";
import { laraEngines, type LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { LaraError } from "@/lib/providers/lara/lara-error";
import { laraLanguageFor } from "@/lib/providers/lara/lara-languages";
import type { MachineTranslationBackend } from "@/lib/translation/machine-translation-string-engine";
import { classifyModelFailure } from "@/lib/translation/model-failure";

const logger = createLogger("lara-string-translation");

/** One of Lara's engines, on Hyperlocalise's account. */
export function laraBackend(
  client: Pick<LaraClient, "translate" | "languages">,
  engineId: LaraEngineId,
): MachineTranslationBackend {
  return {
    languageCodes: async () => {
      const listed = await client.languages().catch((error: unknown) => {
        reportFailure(error, "Lara's language list could not be read");
        return null;
      });
      return (locale) => laraLanguageFor(locale, listed);
    },
    translate: async ({ text, source, target }) => {
      const [translation = ""] = await client.translate({
        texts: [text],
        source,
        target,
        reasoningEffort: laraEngines[engineId].reasoningEffort,
      });
      return translation;
    },
    failureCause: (error) => {
      reportFailure(error, "Lara translation failed");
      return classifyModelFailure(error);
    },
    billedCharacters: (sourceText, locales) =>
      locales.reduce<LaraCharacters>(
        (total, locale) => addLaraCharacters(total, engineId, locale, sourceText),
        {},
      ),
  };
}

/** Bills the Lara translations a piece of work kept, if any. A record we can't write never fails it. */
export async function billLaraUsage(
  database: DatabaseClient,
  usage: Omit<LaraUsage, "characters"> & { characters: LaraCharacters | null | undefined },
): Promise<void> {
  const { characters, ...work } = usage;
  if (!characters) return;
  const recorded = await recordLaraUsage(database, { ...work, characters });
  if (!recorded.ok) {
    logger.error(
      { workKey: work.workKey, code: recorded.error.code },
      "Lara usage could not be recorded",
    );
  }
}

/** A refused key stops Lara for every workspace and only we can fix it, so it is logged as an error. */
function reportFailure(error: unknown, message: string) {
  const details = {
    code: error instanceof LaraError ? error.code : "unknown",
    statusCode: error instanceof LaraError ? error.statusCode : undefined,
  };
  if (error instanceof LaraError && error.code === "mt_auth_failed") {
    logger.error(details, "Lara refused the managed access key");
    return;
  }
  logger.warn(details, message);
}
