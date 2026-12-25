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
import type { TrackedReportRead } from "@/packages/reports/showing-figures/report-read";

import { isRefusedRead } from "./reports-queries";

/** A query of `reports-queries`, as the packages that show its figures take it. */
export function toReportRead<T>(
  query: Omit<TrackedReportRead<T>, "isRefused">,
): TrackedReportRead<T> {
  return {
    data: query.data,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    isRefused: isRefusedRead(query.error),
    isFetching: query.isFetching,
    isPlaceholderData: query.isPlaceholderData,
    refetch: query.refetch,
  };
}
