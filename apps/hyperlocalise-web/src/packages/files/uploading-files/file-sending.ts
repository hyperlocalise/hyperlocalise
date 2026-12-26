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
import type { FileProgress } from "@/components/ui/file-progress-icon";

import { fileKey } from "./picked-files";

/** Where one file of an upload is. `sent` is in bytes. */
export type FileSending =
  | { state: "sending"; sent: number }
  /** Every byte was sent, and the server still has to save the file. */
  | { state: "finishing" }
  | { state: "uploaded" }
  /** `reason` is what the server said, when it said why. */
  | { state: "failed"; reason: string | null };

/**
 * The upload around a file's icon. A file that failed keeps it until the next upload; the rest of
 * an upload that ended is ready to go again.
 */
export function fileProgress(
  file: File,
  sending: FileSending | undefined,
  uploading: boolean,
): FileProgress {
  if (sending?.state === "failed") return { state: "failed" };
  if (!uploading) return { state: "picked" };
  switch (sending?.state) {
    case undefined:
      return { state: "waiting" };
    case "sending":
      return { state: "sending", sent: file.size > 0 ? sending.sent / file.size : 0 };
    case "finishing":
      return { state: "finishing" };
    case "uploaded":
      return { state: "done" };
  }
}

/** The bytes sent out of all of them. A file that failed no longer counts, so the bar can end. */
export function bytesToSend(
  files: readonly File[],
  sending: ReadonlyMap<string, FileSending> | undefined,
) {
  let sent = 0;
  let total = 0;
  for (const file of files) {
    const progress = sending?.get(fileKey(file));
    if (progress?.state === "failed") continue;
    total += file.size;
    if (progress)
      sent += progress.state === "sending" ? Math.min(progress.sent, file.size) : file.size;
  }
  return { sent, total };
}
