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
import type { ReportFile, TrackedReportRead } from "./report-read";

/** Figures that have loaded, for stories and tests. */
export function loadedReport<T>(data: T): TrackedReportRead<T> {
  return {
    data,
    isPending: false,
    isError: false,
    isFetching: false,
    isPlaceholderData: false,
    refetch: () => undefined,
  };
}

/** Figures that are still loading for the first time. */
export const loadingReport: TrackedReportRead<never> = {
  data: undefined,
  isPending: true,
  isError: false,
  isFetching: true,
  isPlaceholderData: false,
  refetch: () => undefined,
};

/** Figures that couldn't load. */
export const failedReport: TrackedReportRead<never> = {
  data: undefined,
  isPending: false,
  isError: true,
  error: new Error("The server took too long to answer."),
  isFetching: false,
  isPlaceholderData: false,
  refetch: () => undefined,
};

/** A download that fails, so a story never saves a file. */
export const failedDownload = (): Promise<ReportFile> =>
  Promise.reject(new Error("The server took too long to answer."));
