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
import type { LoadedContent } from "@/packages/automations/choosing-content/content-item";

/** How far a query got, in the words the package uses. */
export function toLoadedContent<T>(
  query: { data: T | undefined; isLoading: boolean; isError: boolean },
  /** The access token isn't there yet, so the query hasn't started. */
  waiting: boolean,
): LoadedContent<T> {
  if (query.isLoading || waiting) {
    return { status: "loading" };
  }
  if (query.isError || query.data === undefined) {
    return { status: "failed" };
  }
  return { status: "ready", content: query.data };
}
