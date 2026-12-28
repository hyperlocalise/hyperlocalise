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

import { createLogger } from "@/lib/log";
import {
  decideExistingTranslationAction,
  loadTranslationPresence,
} from "@/lib/marketing-emails/existing-translations";
import {
  importApprovedProjectTranslationsFromEntries,
  ProjectTranslationService,
} from "@/lib/projects/translations/project-translation-service";

import { IterableApiError, type IterableClient } from "./client";
import { hashIterableText, iterableCopyTranslations } from "./content";
import type { IterableExistingTranslationPolicy } from "./existing-translation-policy";
import { readIterableLocale, type IterableLocale } from "./remote";
import type { IterableResourceKind } from "./types";

const logger = createLogger("seed-iterable-locales");

/** Takes over the translations that Iterable has, as the automation's policy says. */
export async function seedIterableLocales(input: {
  client: IterableClient;
  organizationId: string;
  projectId: string;
  sourcePath: string;
  sourceContent: string;
  resourceKind: IterableResourceKind;
  sourceName: string;
  /** The template itself, then our own copy of it. The first that has a language counts. */
  templateIds: readonly string[];
  locales: readonly IterableLocale[];
  policy: IterableExistingTranslationPolicy;
  importedHashes: Readonly<Record<string, string>>;
}): Promise<{
  imported: number;
  skipped: number;
  importedHashes: Record<string, string>;
  warnings: string[];
}> {
  const translationService = new ProjectTranslationService();
  const importedHashes = { ...input.importedHashes };
  const warnings: string[] = [];
  let imported = 0;
  let skipped = 0;

  for (const locale of input.locales) {
    try {
      const presence = await loadTranslationPresence({
        translationService,
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        targetLocale: locale.projectLocale,
      });
      if (input.policy === "seed_empty" && presence.hasExistingTranslation) {
        skipped += 1;
        continue;
      }
      let remote = null;
      for (const id of input.templateIds) {
        remote ??= await readIterableLocale(input.client, input.resourceKind, id, locale);
      }
      if (!remote) {
        continue;
      }
      const incomingHash = hashIterableText(input.resourceKind, remote);
      const action = decideExistingTranslationAction({
        policy: input.policy,
        ...presence,
        importedHash: importedHashes[locale.code],
        incomingHash,
      });
      const entries = iterableCopyTranslations({
        kind: input.resourceKind,
        sourceContent: input.sourceContent,
        remote,
      });
      if (action === "skip" || Object.keys(entries).length === 0) {
        skipped += 1;
        continue;
      }
      const saved = await importApprovedProjectTranslationsFromEntries({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        targetLocale: locale.projectLocale,
        entries,
      });
      if (saved.imported === 0) {
        skipped += 1;
        continue;
      }
      importedHashes[locale.code] = incomingHash;
      imported += 1;
    } catch (error) {
      // Without access, the other languages fail as well.
      if (error instanceof IterableApiError && error.status === 401) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      logger.warn({ locale: locale.code, error: message }, "iterable locale seed failed");
      warnings.push(
        error instanceof IterableApiError && error.status === 400
          ? `${input.sourceName} [${locale.code}]: Iterable does not know this language. Add it under Project Settings in Iterable. (${message})`
          : `${input.sourceName} [${locale.code}]: could not read the translations in Iterable (${message})`,
      );
    }
  }

  return { imported, skipped, importedHashes, warnings };
}
