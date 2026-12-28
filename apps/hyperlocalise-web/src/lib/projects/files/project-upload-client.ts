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
import { fetchReportingSent, type SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import {
  uploadFileThroughGoSvc,
  type GoSvcUploadPurpose,
} from "@/lib/go-svc/go-svc-stored-file-api";

/**
 * Uploads a project file straight to object storage through go-svc and returns the
 * uploadId the project route claims. Storage errors read as `fallbackMessage`.
 */
export async function uploadProjectFile(
  client: Pick<GoSvcClient, "storedFile">,
  input: {
    organizationSlug: string;
    projectId: string;
    purpose: Extract<
      GoSvcUploadPurpose,
      "project_source" | "translation_import" | "bilingual_import" | "job_reference"
    >;
    file: File;
    /** Shown instead of the storage client's own error text, which is not user copy. */
    fallbackMessage: string;
    signal?: AbortSignal;
    /** Called as the bytes leave the browser. */
    onSent?: SentBytes;
  },
  fetchImpl: typeof fetch | undefined = input.onSent && fetchReportingSent(input.onSent),
): Promise<string> {
  try {
    return await uploadFileThroughGoSvc(
      client.storedFile,
      input.organizationSlug,
      {
        purpose: input.purpose,
        file: input.file,
        projectId: input.projectId,
        signal: input.signal,
      },
      fetchImpl,
    );
  } catch (error) {
    // go-svc's own refusals (too large, not allowed) carry user copy; storage errors do not.
    if (error instanceof Error && "code" in error && "status" in error) {
      throw error;
    }
    throw new Error(input.fallbackMessage, { cause: error });
  }
}
