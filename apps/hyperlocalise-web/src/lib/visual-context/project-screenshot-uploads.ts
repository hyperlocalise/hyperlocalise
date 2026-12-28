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
import type { ProjectScreenshotUploadRow } from "@/packages/screenshots/describing-screenshots/screenshot";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  isVisualContextScreenshotFile,
  isVisualContextScreenshotTooLarge,
} from "@/lib/translation/upload-native-visual-context";

/** How many screenshots upload at the same time. */
export const PROJECT_SCREENSHOT_UPLOAD_CONCURRENCY = 3;

export type ProjectScreenshotUploadResult = {
  screenshotId: string;
  processId?: string;
};

let nextUploadId = 0;

export function createUploadRows(files: File[]): ProjectScreenshotUploadRow[] {
  return files.map((file) => {
    nextUploadId += 1;
    const row = { id: `upload-${nextUploadId}`, name: file.name, size: file.size };
    if (!isVisualContextScreenshotFile(file)) {
      return { ...row, status: "failed", failure: "invalid_type" };
    }
    if (isVisualContextScreenshotTooLarge(file)) {
      return { ...row, status: "failed", failure: "too_large" };
    }
    return { ...row, status: "queued" };
  });
}

/**
 * Uploads each queued file a few at a time. A failed file is marked failed and the rest go on;
 * the returned list holds the uploads that finished.
 */
export async function runProjectScreenshotUploads(input: {
  rows: ProjectScreenshotUploadRow[];
  files: File[];
  upload: (file: File, onSent: SentBytes) => Promise<ProjectScreenshotUploadResult>;
  onRowChange: (row: ProjectScreenshotUploadRow) => void;
  errorMessage?: (error: unknown) => string | undefined;
  concurrency?: number;
}): Promise<ProjectScreenshotUploadResult[]> {
  const queued = input.rows.flatMap((row, index) => {
    const file = input.files[index];
    return row.status === "queued" && file ? [{ row, file }] : [];
  });
  const results = await mapWithConcurrency(
    queued,
    input.concurrency ?? PROJECT_SCREENSHOT_UPLOAD_CONCURRENCY,
    async ({ row, file }) => {
      input.onRowChange({ ...row, status: "uploading" });
      try {
        // The upload counts its own bytes, and their share is what the file's size is multiplied by.
        const result = await input.upload(file, (sent, total) =>
          input.onRowChange({ ...row, status: "uploading", sent: (sent / total) * row.size }),
        );
        input.onRowChange({ ...row, status: "done" });
        return result;
      } catch (error) {
        input.onRowChange({
          ...row,
          status: "failed",
          failure: "failed",
          message: input.errorMessage?.(error),
        });
        return null;
      }
    },
  );
  return results.filter((result): result is ProjectScreenshotUploadResult => result !== null);
}
