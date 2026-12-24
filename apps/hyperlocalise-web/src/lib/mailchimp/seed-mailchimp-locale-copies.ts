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
  importApprovedProjectTranslationsFromEntries,
  ProjectTranslationService,
} from "@/lib/projects/translations/project-translation-service";

import { isMailchimpNotFound, type MailchimpClient } from "./client";
import type { MailchimpResourceKind } from "./constants";
import {
  decideMailchimpExistingTranslationAction,
  type MailchimpExistingTranslationPolicy,
} from "./existing-translation-policy";
import {
  hashMailchimpCopyText,
  mailchimpCopyTranslations,
  serializeMailchimpEnvelope,
} from "./html-envelope";
import { mailchimpCopyName } from "./locale";
import { loadMailchimpCopyRemoteFields } from "./remote-html";

const logger = createLogger("seed-mailchimp-locale-copies");

async function loadLocalePresence(input: {
  translationService: ProjectTranslationService;
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
}) {
  const scope = { organizationId: input.organizationId, projectId: input.projectId };
  const sourceFile = await input.translationService.getRepositorySourceFileByPath({
    ...scope,
    sourcePath: input.sourcePath,
  });
  if (!sourceFile) {
    return { hasExistingTranslation: false, importProvenanceOnly: false, isComplete: false };
  }
  const allKeys = await input.translationService.listKeysForFile({
    ...scope,
    repositorySourceFileId: sourceFile.id,
    targetLocale: input.targetLocale,
  });
  const keys = allKeys.filter((key) => !key.isHidden);
  const rows = await input.translationService.getTranslationsByKeyIds({
    ...scope,
    translationKeyIds: keys.map((key) => key.id),
    targetLocale: input.targetLocale,
  });
  const translated = rows.filter((row) => (row.text ?? "").trim().length > 0);
  const approvedKeyIds = new Set(
    translated.filter((row) => row.status === "approved").map((row) => row.translationKeyId),
  );
  return {
    hasExistingTranslation: translated.length > 0,
    importProvenanceOnly:
      translated.length > 0 && translated.every((row) => row.provenance === "import"),
    isComplete: keys.length > 0 && keys.every((key) => approvedKeyIds.has(key.id)),
  };
}

/**
 * Takes over the translations of the locale copies that Mailchimp has, as the automation's policy says.
 * `completeLocales` have every string approved after that, so they need no job.
 */
export async function seedMailchimpLocaleCopies(input: {
  client: MailchimpClient;
  organizationId: string;
  projectId: string;
  sourcePath: string;
  sourceName: string;
  sourceEnvelopeHtml: string;
  resourceKind: MailchimpResourceKind;
  targetLocales: readonly string[];
  policy: MailchimpExistingTranslationPolicy;
  /** The copies that earlier runs made or found, by locale. */
  knownCopyIds: Readonly<Record<string, string>>;
  importedHashes: Readonly<Record<string, string>>;
  /** Finds a copy that people made, by its name. */
  copyIdByName: ReadonlyMap<string, string>;
}): Promise<{
  localeCopyIds: Record<string, string>;
  importedHashes: Record<string, string>;
  completeLocales: string[];
  warnings: string[];
}> {
  const localeCopyIds = { ...input.knownCopyIds };
  const importedHashes = { ...input.importedHashes };
  const completeLocales: string[] = [];
  const warnings: string[] = [];
  const translationService = new ProjectTranslationService();

  for (const locale of input.targetLocales) {
    const copyName = mailchimpCopyName(input.sourceName, locale);
    try {
      const loadPresence = () =>
        loadLocalePresence({
          translationService,
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourcePath: input.sourcePath,
          targetLocale: locale,
        });
      const presence = await loadPresence();
      if (presence.isComplete) {
        completeLocales.push(locale);
      }
      const namedCopyId = input.copyIdByName.get(copyName);
      if (namedCopyId) {
        localeCopyIds[locale] ??= namedCopyId;
      }
      if (input.policy === "seed_empty" && presence.hasExistingTranslation) {
        continue;
      }
      const copyId = localeCopyIds[locale];
      if (!copyId) {
        continue;
      }
      const load = (id: string) =>
        loadMailchimpCopyRemoteFields({
          client: input.client,
          resourceKind: input.resourceKind,
          copyId: id,
        });
      const remote = await load(copyId).catch((error: unknown) => {
        if (!isMailchimpNotFound(error)) {
          throw error;
        }
        // Somebody deleted the copy in Mailchimp, and may have made another.
        delete localeCopyIds[locale];
        if (!namedCopyId || namedCopyId === copyId) {
          return null;
        }
        localeCopyIds[locale] = namedCopyId;
        return load(namedCopyId);
      });
      if (!remote?.html) {
        continue;
      }
      const { html } = serializeMailchimpEnvelope({ ...remote, html: remote.html });
      const incomingHash = hashMailchimpCopyText(html);
      const action = decideMailchimpExistingTranslationAction({
        policy: input.policy,
        ...presence,
        importedHash: importedHashes[locale],
        incomingHash,
      });
      const entries = mailchimpCopyTranslations(input.sourceEnvelopeHtml, html);
      if (action === "skip" || Object.keys(entries).length === 0) {
        continue;
      }
      const { imported } = await importApprovedProjectTranslationsFromEntries({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        targetLocale: locale,
        entries,
      });
      if (imported === 0) {
        continue;
      }
      importedHashes[locale] = incomingHash;
      if (!presence.isComplete && (await loadPresence()).isComplete) {
        completeLocales.push(locale);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn({ locale, error: message }, "mailchimp locale copy seed failed");
      warnings.push(`${copyName}: could not read the translations in Mailchimp (${message})`);
    }
  }

  return { localeCopyIds, importedHashes, completeLocales, warnings };
}
