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
import { fileKey } from "./picked-files";

/** Where one file of an upload is. `sent` is in bytes. */
export type FileSending =
  | { state: "sending"; sent: number }
  /** Every byte was sent, and the server still has to save the file. */
  | { state: "finishing" }
  | { state: "uploaded" }
  | { state: "failed" };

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
