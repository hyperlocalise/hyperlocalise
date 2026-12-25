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
"use client";

import type { ReactNode } from "react";

import {
  ReleasesAccessDenied,
  ReleasesLoadError,
  ReleasesLoadingRows,
} from "@/packages/releases/browsing-distributions/releases-states";

import { isReleasesAccessDenied } from "./distributions-api";
import { isReleaseNotFound } from "./release-history-api";

/** Loading and failure of a list, in place of it. */
export function ReleasesLoadState({
  query,
  notFound,
}: {
  query: { isError: boolean; error: Error | null; refetch: () => unknown };
  /** Shown for a release that is gone. */
  notFound?: ReactNode;
}) {
  if (!query.isError) {
    return <ReleasesLoadingRows />;
  }
  if (isReleasesAccessDenied(query.error)) {
    return <ReleasesAccessDenied />;
  }
  if (notFound && isReleaseNotFound(query.error)) {
    return notFound;
  }
  return <ReleasesLoadError onRetry={() => void query.refetch()} />;
}
