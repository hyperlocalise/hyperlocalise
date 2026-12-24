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
import { reaction } from "mobx";
import { useCallback, useSyncExternalStore } from "react";

import { useOptionalAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import type { AiDisabledBy } from "@/lib/ai/ai-policy";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";

export type AiFeaturesAccessStatus = "loading" | "allowed" | "denied" | "switched_off";

export type AiFeaturesAccess = {
  status: AiFeaturesAccessStatus;
  /** Which switch has AI off, when `status` is `switched_off`. */
  disabledBy?: AiDisabledBy;
};

/**
 * Whether the workspace's plan includes `ai_features`. People who can read billing get it live
 * from Autumn. `/api/autumn` refuses everyone else, so for them it is what the server worked out
 * when the app shell loaded. Without either, access is denied so AI actions stay closed.
 *
 * AI that an admin has switched off comes before the plan: no upgrade brings it back. Inside a
 * project, pass `projectAiDisabledBy` (see `useProjectAiDisabledBy`) to count its own switches too.
 */
export function useAiFeaturesAccess(
  projectAiDisabledBy: AiDisabledBy | null = null,
): AiFeaturesAccess {
  const flags = useWorkspaceFeatureFlags();
  const planAccess = usePlanAiFeaturesAccess(flags?.aiFeatures === true);
  const disabledBy = flags?.aiDisabled ? "workspace" : projectAiDisabledBy;
  return disabledBy ? { status: "switched_off", disabledBy } : planAccess;
}

/**
 * The flags as they are now. The workspace's AI switch changes them on an open page, and most
 * components that ask for AI access are not MobX observers.
 */
function useWorkspaceFeatureFlags() {
  const store = useOptionalAppShellStore();
  const subscribe = useCallback(
    (onChange: () => void) => reaction(() => store?.workspaceFeatureFlags, onChange),
    [store],
  );
  const read = () => store?.workspaceFeatureFlags;
  return useSyncExternalStore(subscribe, read, read);
}

function usePlanAiFeaturesAccess(planIncludesAi: boolean): AiFeaturesAccess {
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
