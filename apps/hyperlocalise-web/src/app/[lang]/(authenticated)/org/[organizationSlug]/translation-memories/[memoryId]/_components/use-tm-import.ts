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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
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

import { tmImportExportPanelMessages as messages } from "./tm-import-export-panel.messages";
import { tmImportAttemptsQueryKey } from "./tm-import-history";
import type { TmImportOptions } from "./tm-import-options";

/**
 * Uploads a file to object storage and queues a preview of its import, then opens the report page.
 * The report polls until the preview completes, and a person confirms the import there.
 */
export function useTmImport({
  organizationSlug,
  memoryId,
  onQueued,
  failure,
}: {
  organizationSlug: string;
  memoryId: string;
  onQueued?: () => void;
  /** Shows a failure next to the button. Without it, a toast says it. */
  failure?: FailureNoticeState;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { client: goSvcClient } = useGoSvcClient();

  return useMutation({
    onMutate: failure?.clear,
    mutationFn: async ({
      file,
      options,
      newMemory,
    }: {
      file: File;
      options?: TmImportOptions;
      /** The memory was made for an earlier import, so cancelling this one may delete it too. */
      newMemory?: boolean;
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
        upload = await goSvcClient.memory.entries.createImportUpload(organizationSlug, memoryId, {
          format,
          sourceFilename: file.name,
          contentType: file.type || "application/octet-stream",
          byteSize: uploadBytes.byteLength,
          ...(newMemory ? { newMemory } : {}),
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.importFailed)), {
          cause: error,
        });
      }
      const headers = new Headers();
      for (const [name, values] of Object.entries(upload.upload.headers)) {
        headers.set(name, values.join(","));
      }
      // Fail the upload session if the PUT or the queue request fails, so a
      // stale upload_pending attempt does not linger in import history.
      const cancelUploadSession = () => {
        void goSvcClient.memory.entries
          .cancelImport(organizationSlug, memoryId, { attemptId: upload.attemptId })
          .catch(() => undefined);
      };
      const uploaded = await fetch(upload.upload.url, {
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
        return await goSvcClient.memory.entries.queueImport(organizationSlug, memoryId, {
          attemptId: upload.attemptId,
          mode: "preview",
          ...(options ? { ...options, localeMapping: {} } : {}),
        });
      } catch (error) {
        cancelUploadSession();
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.importFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: (queued) => {
      void queryClient.invalidateQueries({
        queryKey: tmImportAttemptsQueryKey(organizationSlug, memoryId),
      });
      onQueued?.();
      router.push(
        `/org/${organizationSlug}/translation-memories/${memoryId}/imports/${queued.attemptId}`,
      );
    },
    onError: (error) => {
      if (failure) failure.show(intl.formatMessage(messages.importFailed), error);
      else toast.error(error.message);
    },
  });
}
