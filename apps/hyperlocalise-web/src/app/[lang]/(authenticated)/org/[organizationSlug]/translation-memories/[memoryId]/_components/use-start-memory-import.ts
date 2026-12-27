"use client";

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
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { fetchReportingSent, type SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  memoryImportFormatFromFilename,
  normalizeMemoryImportUploadBytes,
} from "@/lib/memory/decode-import-file";
import {
  MEMORY_IMPORT_MAX_BYTES,
  MEMORY_IMPORT_MAX_MEGABYTES,
} from "@/lib/memory/interchange-formats";
import { importMemoryDialogMessages } from "@/packages/memories/importing-entries/import-memory-dialog.messages";
import type { MemoryImportOptions } from "@/packages/memories/importing-entries/memory-import-options";

import { memoryImportAttemptsQueryKey, memoryImportReportHref } from "./memory-import-attempts";
import { startMemoryImportMessages as messages } from "./use-start-memory-import.messages";

/**
 * Uploads a file to object storage and queues a preview of its import, then opens the report page.
 * The report polls until the preview completes, and a person confirms the import there. Rejects
 * with an `Error` whose message says why the import did not start.
 */
export function useStartMemoryImport({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { client } = useGoSvcClient();

  return async ({
    file,
    options,
    newMemory,
    onSent,
  }: {
    file: File;
    options?: MemoryImportOptions;
    /** The memory was made for an earlier import, so cancelling this one may delete it too. */
    newMemory?: boolean;
    /** Called as the bytes leave the browser. */
    onSent?: SentBytes;
  }) => {
    const format = memoryImportFormatFromFilename(file.name);
    if (!format) {
      throw new Error(intl.formatMessage(messages.unsupportedImportFormat));
    }
    if (file.size <= 0 || file.size > MEMORY_IMPORT_MAX_BYTES) {
      throw new Error(
        intl.formatMessage(messages.importFileTooLarge, {
          maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES,
        }),
      );
    }
    // The Lambda parses stored bytes as UTF-8, so normalize encodings
    // (e.g. UTF-16 CSV or XML) before upload. Re-encoded CJK text can grow,
    // so re-check the limit against the bytes actually uploaded.
    const uploadBytes = normalizeMemoryImportUploadBytes(
      new Uint8Array(await file.arrayBuffer()),
      format,
    );
    if (uploadBytes.byteLength <= 0 || uploadBytes.byteLength > MEMORY_IMPORT_MAX_BYTES) {
      throw new Error(
        intl.formatMessage(messages.importFileTooLarge, {
          maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES,
        }),
      );
    }
    let upload;
    try {
      upload = await client.memory.entries.createImportUpload(organizationSlug, memoryId, {
        format,
        sourceFilename: file.name,
        contentType: file.type || "application/octet-stream",
        byteSize: uploadBytes.byteLength,
        ...(newMemory ? { newMemory } : {}),
      });
    } catch (error) {
      throw new Error(
        goSvcErrorMessage(error, intl.formatMessage(importMemoryDialogMessages.importFailed)),
        {
          cause: error,
        },
      );
    }
    const headers = new Headers();
    for (const [name, values] of Object.entries(upload.upload.headers)) {
      headers.set(name, values.join(","));
    }
    // Fail the upload session if the PUT or the queue request fails, so a
    // stale upload_pending attempt does not linger in import history.
    const cancelUploadSession = () => {
      void client.memory.entries
        .cancelImport(organizationSlug, memoryId, { attemptId: upload.attemptId })
        .catch(() => undefined);
    };
    const send = onSent ? fetchReportingSent(onSent) : fetch;
    const uploaded = await send(upload.upload.url, {
      method: upload.upload.method,
      headers,
      // BodyInit takes ArrayBuffer but not Uint8Array under this TS DOM lib.
      body: uploadBytes.slice().buffer,
    }).catch((error: unknown) => {
      cancelUploadSession();
      throw error;
    });
    if (!uploaded.ok) {
      cancelUploadSession();
      throw new Error(intl.formatMessage(messages.uploadFailed));
    }
    try {
      // The preview finds the file's languages, and the report page asks where each is saved and
      // with which options. A caller that knows both already sends them, with an empty mapping
      // that keeps every language, and the report page goes straight to the review.
      await client.memory.entries.queueImport(organizationSlug, memoryId, {
        attemptId: upload.attemptId,
        mode: "preview",
        ...(options ? { ...options, localeMapping: {} } : {}),
      });
    } catch (error) {
      cancelUploadSession();
      throw new Error(
        goSvcErrorMessage(error, intl.formatMessage(importMemoryDialogMessages.importFailed)),
        {
          cause: error,
        },
      );
    }
    void queryClient.invalidateQueries({
      queryKey: memoryImportAttemptsQueryKey(organizationSlug, memoryId),
    });
    router.push(memoryImportReportHref(organizationSlug, memoryId, upload.attemptId));
  };
}
