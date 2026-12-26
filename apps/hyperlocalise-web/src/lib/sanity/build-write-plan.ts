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
import type { ApiAuthContext } from "@/api/auth/workos";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

import { applySanityTranslationsToDocument, readSanitySourceText } from "./apply-translations";
import { readSanityTranslationMap, type SanityTranslationMap } from "./document-json";
import { findCollectedSanitySourcePath, getAccessibleSanityProject } from "./localize-document";
import { isSanityStampSegmentKey, normalizeSanitySegmentText } from "./segment-file";
import type { SanityDocumentRecord } from "./sanity-field-value";
import {
  loadProjectDeliveryRequirement,
  requiresApproval,
} from "@/lib/projects/delivery/delivery-requirement";

function fieldPathOf(key: string): string {
  return isSanityStampSegmentKey(key) ? key.slice("sanity.k.".length) : key;
}

export type SanityPluginWritePlan = {
  i18nMode: "document" | "field";
  targetSanityLocale: string;
  document: SanityDocumentRecord;
  /** Strings without a translation, and strings whose text in Sanity is not the translated one. */
  missingKeys: string[];
  translatedKeyCount: number;
};

export async function buildSanityPluginWritePlan(input: {
  auth: ApiAuthContext;
  projectId: string;
  sourcePath: string;
  document: SanityDocumentRecord;
  i18nMode: "document" | "field";
  sourceSanityLocale: string;
  targetSanityLocale: string;
}): Promise<SanityPluginWritePlan> {
  const project = await getAccessibleSanityProject(input.auth, input.projectId);
  if (!project) {
    throw new Error("sanity_project_not_found");
  }

  const translationService = new ProjectTranslationService();
  const organizationId = input.auth.organization.localOrganizationId;
  // The Studio builds the path from the document's title, which may have changed since.
  const sourcePath =
    (await findCollectedSanitySourcePath({
      organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      documentId: input.document._id,
    })) ?? input.sourcePath;
  const sourceFile = await translationService.getRepositorySourceFileByPath({
    organizationId,
    projectId: input.projectId,
    sourcePath,
  });
  if (!sourceFile) {
    throw new Error("sanity_document_not_collected");
  }

  const keyRows = await translationService.listKeysForFile({
    organizationId,
    projectId: input.projectId,
    repositorySourceFileId: sourceFile.id,
    limit: 5_000,
  });

  const requirement = await loadProjectDeliveryRequirement({
    organizationId,
    projectId: input.projectId,
  });
  const loaded = await translationService.loadAsPrefilledEntries({
    organizationId,
    projectId: input.projectId,
    sourcePath,
    targetLocale: input.targetSanityLocale,
    approvedTranslationsOnly: requiresApproval(requirement),
    readyTranslationsOnly: false,
  });
  const stampTranslations = readSanityTranslationMap(loaded.prefilled);
  // Keys name a place in the document. Text that changed in Sanity since it was sent must not get
  // the translation of what was there before.
  const missingKeys: string[] = [];
  const translations: SanityTranslationMap = {};
  for (const row of keyRows) {
    const fieldPath = fieldPathOf(row.key);
    const translation = stampTranslations[row.key];
    const currentText = readSanitySourceText({
      document: input.document,
      i18nMode: input.i18nMode,
      sourceSanityLocale: input.sourceSanityLocale,
      fieldPath,
    });
    const isCurrent =
      currentText !== null &&
      normalizeSanitySegmentText(currentText) ===
        normalizeSanitySegmentText(row.importedSourceText ?? row.sourceText);
    if (translation?.trim() && isCurrent) {
      translations[fieldPath] = translation;
    } else {
      missingKeys.push(row.key);
    }
  }

  const document = applySanityTranslationsToDocument({
    document: input.document,
    i18nMode: input.i18nMode,
    targetSanityLocale: input.targetSanityLocale,
    sourceSanityLocale: input.sourceSanityLocale,
    translations,
  });

  return {
    i18nMode: input.i18nMode,
    targetSanityLocale: input.targetSanityLocale,
    document,
    missingKeys,
    translatedKeyCount: Object.keys(translations).length,
  };
}
