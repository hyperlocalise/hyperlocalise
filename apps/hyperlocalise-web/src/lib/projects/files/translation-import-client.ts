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
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";

import { setProjectUploadFile } from "./staged-upload-client";

import {
  setTranslationImportProtectionFields,
  type TranslationFileImportRecord,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "./translation-file-import-state-schema";

function importApiPath(organizationSlug: string, projectId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/translations/import`;
}

/** Uploads one translated file and queues its import. Returns the import's id. */
export async function startTranslationImport(input: {
  organizationSlug: string;
  projectId: string;
  file: File;
  sourcePath: string;
  locale: string;
  status: TranslationImportStatus;
  protections?: TranslationImportProtections;
  branch?: string | null;
  fallbackMessage: string;
}): Promise<{ id: string }> {
  const formData = new FormData();
  await setProjectUploadFile(formData, {
    organizationSlug: input.organizationSlug,
    projectId: input.projectId,
    file: input.file,
    fallbackMessage: input.fallbackMessage,
  });
  formData.set("sourcePath", input.sourcePath);
  formData.set("locale", input.locale);
  formData.set("status", input.status);
  setTranslationImportProtectionFields(formData, input.protections);
  const branch = input.branch?.trim();
  if (branch) {
    formData.set("branch", branch);
  }

  // A file upload, so it goes through fetch rather than the typed client.
  const response = await fetch(importApiPath(input.organizationSlug, input.projectId), {
    method: "POST",
    body: formData,
  });
  if (!response.ok) {
    throw await readApiResponseError(response, input.fallbackMessage);
  }

  const body: unknown = await response.json().catch(() => null);
  const id =
    body && typeof body === "object" && "import" in body
      ? (body as { import?: { id?: unknown } }).import?.id
      : undefined;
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
export async function fetchTranslationImport(input: {
  organizationSlug: string;
  projectId: string;
  importId: string;
  fallbackMessage: string;
}): Promise<TranslationFileImportRecord> {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[
    ":projectId"
  ].files.translations.import[":importId"].$get({
    param: {
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      importId: input.importId,
    },
  });
  if (response.status !== 200) {
    throw await readApiResponseError(response, input.fallbackMessage);
  }
  const body = await response.json();
  return body.import;
}
