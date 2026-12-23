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
import { useCustomer } from "autumn-js/react";

import { useOptionalAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";

export type AiFeaturesAccessStatus = "loading" | "allowed" | "denied";

/**
 * Whether the workspace's plan includes `ai_features`. People who can read billing get it live
 * from Autumn. `/api/autumn` refuses everyone else, so for them it is what the server worked out
 * when the app shell loaded. Without either, access is denied so AI actions stay closed.
 */
export function useAiFeaturesAccess(): { status: AiFeaturesAccessStatus } {
  const planIncludesAi = useOptionalAppShellStore()?.workspaceFeatureFlags.aiFeatures === true;
  const withoutCustomer = { status: planIncludesAi ? "allowed" : "denied" } as const;

  try {
    // Throws where there is no billing provider, which never changes while a component is mounted.
    // oxlint-disable-next-line react/rules-of-hooks
    const { check, isLoading, error, data } = useCustomer();
    if (isLoading) {
      return { status: "loading" };
    }
    if (error || !data) {
      return withoutCustomer;
    }

    return {
      status: check({ featureId: autumnFeatureIds.aiFeatures }).allowed ? "allowed" : "denied",
    };
  } catch {
    return withoutCustomer;
  }
}
