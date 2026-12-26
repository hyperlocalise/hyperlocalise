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
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import { uploadProjectFile } from "./project-upload-client";

import type {
  TranslationFileImportRecord,
  TranslationImportProtections,
  TranslationImportStatus,
} from "./translation-file-import-state-schema";

/** Uploads one translated file and queues its import. Returns the import's id. */
export async function startTranslationImport(
  client: Pick<GoSvcClient, "project" | "storedFile">,
  input: {
    organizationSlug: string;
    projectId: string;
    file: File;
    sourcePath: string;
    locale: string;
    status: TranslationImportStatus;
    protections?: TranslationImportProtections;
    branch?: string | null;
    fallbackMessage: string;
    /** Called as the bytes leave the browser. */
    onSent?: SentBytes;
  },
): Promise<{ id: string }> {
  const uploadId = await uploadProjectFile(client, {
    organizationSlug: input.organizationSlug,
    projectId: input.projectId,
    purpose: "translation_import",
    file: input.file,
    fallbackMessage: input.fallbackMessage,
    onSent: input.onSent,
  });
  const body = await client.project.importTranslations(input.organizationSlug, input.projectId, {
    uploadId,
    sourcePath: input.sourcePath,
    locale: input.locale,
    status: input.status,
    ...input.protections,
    branch: input.branch?.trim() || null,
    uploadSurface: "files_page_translation_import",
  });
  const id = body.import?.id;
  if (typeof id !== "string") {
    throw new Error(input.fallbackMessage);
  }
  return { id };
}

export function translationImportQueryKey(
  organizationSlug: string,
  projectId: string,
  importId: string,
) {
  return ["project-translation-import", organizationSlug, projectId, importId] as const;
}

/** Reads where one import stands. */
export async function fetchTranslationImport(
  client: Pick<GoSvcClient, "project">,
  input: {
    organizationSlug: string;
    projectId: string;
    importId: string;
  },
): Promise<TranslationFileImportRecord> {
  const body = await client.project.translationImport(
    input.organizationSlug,
    input.projectId,
    input.importId,
  );
  return body.import;
}
