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

import type { BrazeExistingTranslationPolicy } from "@/lib/braze/existing-translation-policy";
import type { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

/** What the project has of a file's translations in a language. */
export async function loadTranslationPresence(input: {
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

/** Whether the translations of a copy in the email service replace those of the project. */
export function decideExistingTranslationAction(input: {
  policy: BrazeExistingTranslationPolicy;
  hasExistingTranslation: boolean;
  /** Whether every translation came from an import, so nobody worked on them here. */
  importProvenanceOnly: boolean;
  /** Hash of the copy's text at the last import or push. */
  importedHash: string | undefined;
  incomingHash: string;
}): "import" | "skip" {
  if (!input.hasExistingTranslation) {
    return "import";
  }
  // The same text again is not news: people may have changed it here since.
  if (input.policy === "seed_empty" || input.importedHash === input.incomingHash) {
    return "skip";
  }
  return input.policy === "overwrite_all" || input.importProvenanceOnly ? "import" : "skip";
}
