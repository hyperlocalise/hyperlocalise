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
import { and, eq, inArray } from "drizzle-orm";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

import { applySanityTranslationsToDocument, mergeSanityTranslation } from "./apply-translations";
import type { SanityDocumentRecord, SanityFieldValue } from "./sanity-field-value";
import { createSanityClient } from "./client";
import { SANITY_PUSH_CONCURRENCY, SANITY_PUSH_STALE_CONFIG } from "./constants";
import {
  fetchSanityDocumentById,
  fetchSanityTranslationMetadataLinks,
  isSameSanityDocumentId,
  omitSanitySystemFields,
  resolveSanityTranslatedDocumentId,
  saveLinkedSanityTranslation,
  saveSanityDraftDocument,
} from "./content-api";
import {
  hashSanityTranslationMap,
  parseSanityTranslationMapJson,
  readSanityPushedHash,
  readSanityTranslationMap,
} from "./document-json";
import { extractSanityDocumentSourceMap, extractSanityTargetLocaleMap } from "./extract-source";
import { loadSanityPipesAccessToken } from "./pipes";
import { isSanityLocaleSupportedForDocumentType } from "./locale-catalog";
import { mapProjectLocalesToSanity, normalizeSanityLocaleTag } from "./sanity-locale";
import {
  assertLiveSanityAutomationConfigVersion,
  loadLiveSanityPushSettings,
  withCurrentSanityAutomationConfig,
} from "./sanity-sync-current";
import { isSanityPluginSourcePath } from "./segment-file";
import {
  buildSanityImportScopeKey,
  isSanitySyncStaleConfigError,
  sanityMappingMatchesTarget,
} from "./sanity-sync-scope";

const logger = createLogger("push-sanity-translations");

export type SanityPushSkipReason =
  | "unmapped"
  | "incomplete_translations"
  | "unchanged"
  | "remote_newer"
  | "unsupported_for_type"
  | "source_changed"
  | "source_file_missing"
  | "document_deleted";

export type SanityPushSkip = {
  locale: string;
  documentId?: string;
  reason: SanityPushSkipReason;
  message: string;
  translatedKeyCount?: number;
  sourceKeyCount?: number;
};

export type PushSanityTranslationsResult = {
  pushedLocales: number;
  skippedLocales: number;
  failedLocales: number;
  documentsProcessed: number;
  unmappedLocales: string[];
  skipped: SanityPushSkip[];
  /** What Sanity answered for each document that failed. */
  failures: Array<{ documentId: string; message: string }>;
  summary?: string;
};

export function sanityPushSkipMessage(skip: Omit<SanityPushSkip, "message">): string {
  switch (skip.reason) {
    case "unmapped":
      return `${skip.locale} has no matching Sanity language tag.`;
    case "incomplete_translations":
      return `${skip.locale} is not fully approved (${skip.translatedKeyCount ?? 0} of ${skip.sourceKeyCount ?? 0} keys).`;
    case "unchanged":
      return `${skip.locale} is already up to date in Sanity.`;
    case "remote_newer":
      return `${skip.locale} was changed in Sanity and overwrite is off.`;
    case "unsupported_for_type":
      return `${skip.locale} is not configured for this Sanity document type.`;
    case "source_changed":
      return "The Sanity source changed after import; re-import before pushing.";
    case "source_file_missing":
      return "The project no longer has the file of this Sanity document.";
    case "document_deleted":
      return "This document no longer exists in Sanity.";
  }
}

export function isSanityImportedSourceCurrent(input: {
  liveSourceHash: string;
  importedSourceHash: string;
}): boolean {
  return input.liveSourceHash === input.importedSourceHash;
}

export function recordSanityPushSkip(skip: Omit<SanityPushSkip, "message">): SanityPushSkip {
  return { ...skip, message: sanityPushSkipMessage(skip) };
}

export function sourceKeysMissingApprovedTranslations(
  sourceKeys: readonly string[],
  approvedMap: Record<string, string>,
): number {
  return sourceKeys.filter((key) => approvedMap[key] === undefined).length;
}

export function summarizeSanityPushResult(input: {
  pushedLocales: number;
  failedLocales: number;
  skipped: readonly SanityPushSkip[];
  unmappedLocales: readonly string[];
}): string | undefined {
  const reasons = new Set(input.skipped.map((skip) => skip.reason));
  for (const locale of input.unmappedLocales) {
    if (input.skipped.some((skip) => skip.locale === locale && skip.reason === "unmapped")) {
      continue;
    }
    reasons.add("unmapped");
  }

  if (reasons.size === 0) {
    return undefined;
  }

  const skippedLocaleCount =
    input.skipped.length > 0 ? input.skipped.length : input.unmappedLocales.length;
  const localeLabel = skippedLocaleCount === 1 ? "locale" : "locales";

  if (reasons.size === 1 && reasons.has("incomplete_translations")) {
    return `Skipped ${skippedLocaleCount} ${localeLabel} because not every key is approved.`;
  }
  if (reasons.size === 1 && reasons.has("unchanged")) {
    return `Skipped ${skippedLocaleCount} ${localeLabel} because Sanity is already up to date.`;
  }
  if (reasons.size === 1 && reasons.has("remote_newer")) {
    return `Skipped ${skippedLocaleCount} ${localeLabel} because their text was changed in Sanity.`;
  }
  if (reasons.size === 1 && reasons.has("unmapped")) {
    return `Skipped ${skippedLocaleCount} ${localeLabel} with no matching Sanity language tag.`;
  }
  if (reasons.size === 1 && reasons.has("unsupported_for_type")) {
    return `Skipped ${skippedLocaleCount} ${localeLabel} because the document type does not support that language.`;
  }
  if (reasons.size === 1 && reasons.has("source_changed")) {
    return "Skipped because the Sanity source changed after import.";
  }
  if (reasons.size === 1 && reasons.has("source_file_missing")) {
    return "Skipped because the project no longer has the file.";
  }
  if (reasons.size === 1 && reasons.has("document_deleted")) {
    return "Skipped because the document no longer exists in Sanity.";
  }
  return `Skipped ${skippedLocaleCount} ${localeLabel}. See skip reasons for each locale.`;
}

async function persistSanityPushMappingState(input: {
  organizationId: string;
  automationId: string;
  configVersion: number;
  scopeKey: string;
  mappingId: string;
  status: "active" | "push_failed";
  lastError: { message: string } | null;
  lastPushContentHash: Record<string, string>;
  translatedDocumentIds: Record<string, string>;
  lastPushedAt?: Date;
}): Promise<void> {
  await withCurrentSanityAutomationConfig(
    {
      organizationId: input.organizationId,
      automationId: input.automationId,
      configVersion: input.configVersion,
      scopeKey: input.scopeKey,
      staleErrorCode: SANITY_PUSH_STALE_CONFIG,
      compare: "scope",
    },
    async (tx) => {
      await tx
        .update(schema.sanityDocumentSyncStates)
        .set({
          status: input.status,
          lastError: input.lastError,
          lastPushContentHash: input.lastPushContentHash,
          translatedDocumentIds: input.translatedDocumentIds,
          ...(input.lastPushedAt ? { lastPushedAt: input.lastPushedAt } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.sanityDocumentSyncStates.id, input.mappingId));
    },
  );
}

export function readSanityPushSourcePaths(
  inputSnapshot: object | null | undefined,
): string[] | undefined {
  if (!inputSnapshot || !("sourcePaths" in inputSnapshot)) {
    return undefined;
  }
  const raw = (inputSnapshot as { sourcePaths?: SanityFieldValue }).sourcePaths;
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw.filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
}

export function selectSanityPushMappings<T extends { sourcePath: string }>(
  mappings: T[],
  sourcePaths?: readonly string[],
): T[] {
  if (!sourcePaths) {
    return mappings;
  }
  const selected = new Set(sourcePaths.filter((path) => path.trim().length > 0));
  return mappings.filter((mapping) => selected.has(mapping.sourcePath));
}

export async function runPushSanityTranslations(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: string[];
}): Promise<PushSanityTranslationsResult> {
  const sanity = input.automation.toolConfig.sanity;
  if (!sanity?.enabled || !sanity.workosUserId) {
    throw new Error("sanity_not_configured");
  }
  const projectId = input.automation.projectId?.trim();
  const sanityProjectId = sanity.projectId?.trim();
  const dataset = sanity.dataset?.trim();
  if (!projectId || !sanityProjectId || !dataset) {
    throw new Error("sanity_project_required");
  }

  const importScopeKey = buildSanityImportScopeKey({
    nativeProjectId: projectId,
    sanityProjectId,
    dataset,
    documentTypes: sanity.documentTypes,
  });

  await assertLiveSanityAutomationConfigVersion(db, {
    organizationId: input.organizationId,
    automationId: input.automation.id,
    configVersion: input.automation.configVersion,
    scopeKey: importScopeKey,
    staleErrorCode: SANITY_PUSH_STALE_CONFIG,
    compare: "scope",
  });

  const pushSettings = await loadLiveSanityPushSettings(db, {
    organizationId: input.organizationId,
    automationId: input.automation.id,
    scopeKey: importScopeKey,
    staleErrorCode: SANITY_PUSH_STALE_CONFIG,
  });

  const tokenResult = await loadSanityPipesAccessToken({
    localOrganizationId: input.organizationId,
    workosUserId: sanity.workosUserId,
  });
  if (isErr(tokenResult)) {
    throw new Error(tokenResult.error.code);
  }

  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project) {
    throw new Error("sanity_native_project_required");
  }

  const sanityLanguages =
    sanity.languages.length > 0
      ? sanity.languages
      : sanity.targetLocales.concat(sanity.sourceLocale);
  const localeMapping = mapProjectLocalesToSanity({
    projectSourceLocale: project.sourceLocale ?? "en",
    projectTargetLocales: Array.isArray(project.targetLocales)
      ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
      : [],
    intercomLocales: sanityLanguages,
    configuredSourceLocale: sanity.sourceLocale,
    configuredTargetLocales: sanity.targetLocales.length > 0 ? sanity.targetLocales : undefined,
  });

  const connection = { token: tokenResult.value, projectId: sanityProjectId, dataset };
  const client = createSanityClient({ ...connection, includeDrafts: true });
  // Translations are of the text that was imported, which is the published one without drafts.
  const importedClient = sanity.includeDrafts
    ? client
    : createSanityClient({ ...connection, includeDrafts: false });

  const mappings = selectSanityPushMappings(
    (
      await db
        .select()
        .from(schema.sanityDocumentSyncStates)
        .where(
          and(
            eq(schema.sanityDocumentSyncStates.organizationId, input.organizationId),
            eq(schema.sanityDocumentSyncStates.automationId, input.automation.id),
            inArray(schema.sanityDocumentSyncStates.status, ["active", "push_failed"]),
          ),
        )
    ).filter(
      (mapping) =>
        !isSanityPluginSourcePath(mapping.sourcePath) &&
        sanityMappingMatchesTarget(mapping, {
          projectId,
          sanityProjectId,
          dataset,
        }),
    ),
    input.sourcePaths,
  );

  const translationService = new ProjectTranslationService();
  const result: PushSanityTranslationsResult = {
    pushedLocales: 0,
    skippedLocales: 0,
    failedLocales: 0,
    documentsProcessed: 0,
    unmappedLocales: [...localeMapping.unmappedProjectTargets],
    skipped: [],
    failures: [],
  };

  await mapWithConcurrency(mappings, SANITY_PUSH_CONCURRENCY, async (mapping) => {
    const lastPushHashes = { ...mapping.lastPushContentHash };
    const translatedDocumentIds = { ...mapping.translatedDocumentIds };
    const linkedLocales = new Set<string>();
    let pushedForDocument = 0;
    try {
      const latest = await getLatestRepositorySourceFileVersion({
        organizationId: input.organizationId,
        projectId,
        sourcePath: mapping.sourcePath,
      });
      const skipDocument = (reason: SanityPushSkipReason) => {
        for (const locale of localeMapping.jobTargetLocales) {
          result.skipped.push(
            recordSanityPushSkip({ locale, documentId: mapping.documentId, reason }),
          );
        }
      };
      if (!latest?.storedFileId) {
        skipDocument("source_file_missing");
        return;
      }
      const stored = await getStoredFileContent({
        organizationId: input.organizationId,
        projectId,
        fileId: latest.storedFileId,
      });
      const sourceMap = parseSanityTranslationMapJson(stored.content.toString("utf8"));
      const sourceKeys = Object.keys(sourceMap);
      if (sourceKeys.length === 0) {
        return;
      }

      const sourceDoc = await fetchSanityDocumentById(importedClient, mapping.documentId);
      if (!sourceDoc) {
        skipDocument("document_deleted");
        return;
      }

      const sourceSanityLocale = mapping.sourceLocale || localeMapping.sourceIntercomLocale || "";
      const liveSourceHash = hashSanityTranslationMap(
        extractSanityDocumentSourceMap({
          document: sourceDoc,
          i18nMode: mapping.i18nMode,
          sourceSanityLocale,
        }),
      );
      if (
        !isSanityImportedSourceCurrent({
          liveSourceHash,
          importedSourceHash: mapping.sourceContentHash,
        })
      ) {
        result.skipped.push(
          recordSanityPushSkip({
            locale: sourceSanityLocale || mapping.sourceLocale,
            documentId: mapping.documentId,
            reason: "source_changed",
          }),
        );
        return;
      }
      // Drafts of the studio's editors stay: field-level translations go into the newest draft.
      let fieldLevelDocument =
        importedClient === client
          ? sourceDoc
          : ((await fetchSanityDocumentById(client, mapping.documentId)) ?? sourceDoc);
      if (mapping.i18nMode === "document") {
        // Somebody may have added a translation in Sanity since the import.
        for (const link of await fetchSanityTranslationMetadataLinks(client, mapping.documentId)) {
          linkedLocales.add(normalizeSanityLocaleTag(link.sanityLocale));
          translatedDocumentIds[link.sanityLocale] = link.documentRef;
        }
      }

      for (let index = 0; index < localeMapping.jobTargetLocales.length; index += 1) {
        const projectLocale = localeMapping.jobTargetLocales[index]!;
        const sanityLocale = localeMapping.intercomTargetLocales[index];
        if (!sanityLocale) {
          result.skipped.push(
            recordSanityPushSkip({
              locale: projectLocale,
              documentId: mapping.documentId,
              reason: "unmapped",
            }),
          );
          continue;
        }
        if (
          !isSanityLocaleSupportedForDocumentType({
            sanityLocale,
            documentType: mapping.documentType,
            languagesByType: sanity.languagesByType ?? {},
            fallbackLanguages: sanityLanguages,
          })
        ) {
          result.skipped.push(
            recordSanityPushSkip({
              locale: projectLocale,
              documentId: mapping.documentId,
              reason: "unsupported_for_type",
            }),
          );
          continue;
        }
        if (
          sourceSanityLocale &&
          normalizeSanityLocaleTag(sanityLocale) === normalizeSanityLocaleTag(sourceSanityLocale)
        ) {
          continue;
        }

        const approved = await translationService.loadAsPrefilledEntries({
          organizationId: input.organizationId,
          projectId,
          sourcePath: mapping.sourcePath,
          targetLocale: projectLocale,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        const approvedMap = readSanityTranslationMap(approved.prefilled);
        const missingKeyCount = sourceKeysMissingApprovedTranslations(sourceKeys, approvedMap);
        if (missingKeyCount > 0) {
          result.skipped.push(
            recordSanityPushSkip({
              locale: projectLocale,
              documentId: mapping.documentId,
              reason: "incomplete_translations",
              translatedKeyCount: sourceKeys.length - missingKeyCount,
              sourceKeyCount: sourceKeys.length,
            }),
          );
          continue;
        }

        let targetId = resolveSanityTranslatedDocumentId(translatedDocumentIds, sanityLocale);
        if (targetId && isSameSanityDocumentId(targetId, mapping.documentId)) {
          targetId = undefined;
        }
        const currentTarget =
          mapping.i18nMode === "field"
            ? fieldLevelDocument
            : targetId
              ? await fetchSanityDocumentById(client, targetId)
              : null;
        const translated =
          mapping.i18nMode === "field"
            ? applySanityTranslationsToDocument({
                document: fieldLevelDocument,
                i18nMode: "field",
                targetSanityLocale: sanityLocale,
                sourceSanityLocale,
                translations: approvedMap,
              })
            : applySanityTranslationsToDocument({
                document: currentTarget
                  ? (mergeSanityTranslation(sourceDoc, currentTarget) as SanityDocumentRecord)
                  : omitSanitySystemFields(sourceDoc),
                i18nMode: "document",
                targetSanityLocale: sanityLocale,
                translations: approvedMap,
              });

        const textOf = (document: SanityDocumentRecord) =>
          extractSanityTargetLocaleMap({
            document,
            i18nMode: mapping.i18nMode,
            targetSanityLocale: sanityLocale,
          });
        const contentHash = hashSanityTranslationMap(textOf(translated));
        const currentText = currentTarget ? textOf(currentTarget) : {};
        const currentHash = hashSanityTranslationMap(currentText);
        const isLinked =
          mapping.i18nMode === "field" || linkedLocales.has(normalizeSanityLocaleTag(sanityLocale));
        if (currentHash === contentHash && isLinked) {
          result.skipped.push(
            recordSanityPushSkip({
              locale: projectLocale,
              documentId: mapping.documentId,
              reason: "unchanged",
            }),
          );
          continue;
        }
        const seenHashes = [
          mapping.importedTranslationHashes[projectLocale],
          readSanityPushedHash(lastPushHashes[projectLocale]),
          contentHash,
        ];
        if (
          !pushSettings.overwriteSanityDrafts &&
          Object.keys(currentText).length > 0 &&
          !seenHashes.includes(currentHash)
        ) {
          result.skipped.push(
            recordSanityPushSkip({
              locale: projectLocale,
              documentId: mapping.documentId,
              reason: "remote_newer",
            }),
          );
          continue;
        }

        if (mapping.i18nMode === "field") {
          await saveSanityDraftDocument({
            client,
            publishedDocumentId: mapping.documentId,
            document: translated,
          });
          fieldLevelDocument = translated;
        } else if (targetId && isLinked) {
          await saveSanityDraftDocument({
            client,
            publishedDocumentId: targetId,
            document: translated,
          });
        } else {
          const newId = targetId ?? crypto.randomUUID();
          await saveLinkedSanityTranslation({
            client,
            targetDocumentId: newId,
            document: translated,
            sourceDocumentId: mapping.documentId,
            sourceLocale: sourceSanityLocale,
            targetLocale: sanityLocale,
          });
          translatedDocumentIds[sanityLocale] = newId;
        }

        const pushedAt = new Date();
        lastPushHashes[projectLocale] = contentHash;
        result.pushedLocales += 1;
        pushedForDocument += 1;
        await persistSanityPushMappingState({
          organizationId: input.organizationId,
          automationId: input.automation.id,
          configVersion: input.automation.configVersion,
          scopeKey: importScopeKey,
          mappingId: mapping.id,
          status: "active",
          lastError: null,
          lastPushContentHash: lastPushHashes,
          translatedDocumentIds,
          lastPushedAt: pushedAt,
        });
      }

      if (pushedForDocument > 0) {
        result.documentsProcessed += 1;
      }

      await persistSanityPushMappingState({
        organizationId: input.organizationId,
        automationId: input.automation.id,
        configVersion: input.automation.configVersion,
        scopeKey: importScopeKey,
        mappingId: mapping.id,
        status: "active",
        lastError: null,
        lastPushContentHash: lastPushHashes,
        translatedDocumentIds,
        lastPushedAt: pushedForDocument > 0 ? new Date() : undefined,
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && isSanitySyncStaleConfigError(error)) {
        throw error;
      }
      logger.warn({ error, mappingId: mapping.id }, "sanity_push_failed");
      const message = error instanceof Error ? error.message : "sanity_push_failed";
      await db
        .update(schema.sanityDocumentSyncStates)
        .set({
          status: "push_failed",
          lastError: { message },
          lastPushContentHash: lastPushHashes,
          translatedDocumentIds,
          ...(pushedForDocument > 0 ? { lastPushedAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.sanityDocumentSyncStates.id, mapping.id));
      result.failedLocales += 1;
      result.failures.push({ documentId: mapping.documentId, message });
    }
  });

  result.skippedLocales = result.skipped.length;
  result.summary = summarizeSanityPushResult(result);
  return result;
}
