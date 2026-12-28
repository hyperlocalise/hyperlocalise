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
/** Loading one report's figures, as the app does it: what was loaded, and whether it went wrong. */
export type ReportRead<T> = {
  data: T | undefined;
  /** Nothing has been loaded yet. */
  isPending: boolean;
  isError: boolean;
  /** Why the last load failed; its `code` can say more (`failureCode`). */
  error?: unknown;
  /** This person may not see the figures, so what was loaded should not stay on screen. */
  isRefused?: boolean;
  refetch: () => unknown;
};

/** The same, for what also depends on whether the figures on screen are the ones asked for. */
export type TrackedReportRead<T> = ReportRead<T> & {
  /** Loading now, for the first time or again. */
  isFetching: boolean;
  /** `data` answers an earlier choice, and stays until the new one's figures come. */
  isPlaceholderData: boolean;
};

/** A file to save, as the server wrote it. */
export type ReportFile = { blob: Blob; filename: string | null };

/** The server's own code for a failure, such as `reports_busy`; null without one. */
export function failureCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  return typeof error.code === "string" ? error.code : null;
}
