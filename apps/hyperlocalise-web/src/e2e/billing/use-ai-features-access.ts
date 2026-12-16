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
/**
 * Stands in for `@/lib/billing/use-ai-features-access` in the Docker e2e image, where
 * `next.config.ts` aliases that module to this file. The real hook denies AI when it cannot load
 * the Autumn customer, which is always so without an Autumn key. This allows it then, and still
 * follows the plan when there is a customer.
 */
import { useCustomer } from "autumn-js/react";

import { autumnFeatureIds } from "@/lib/billing/autumn-ids";

// Relative, because the alias would lead back to this file.
import type { useAiFeaturesAccess as realHook } from "../../lib/billing/use-ai-features-access";

export type { AiFeaturesAccessStatus } from "../../lib/billing/use-ai-features-access";

export const useAiFeaturesAccess: typeof realHook = () => {
  try {
    const { check, isLoading, data } = useCustomer();
    if (isLoading) {
      return { status: "loading" };
    }
    const allowed = !data || check({ featureId: autumnFeatureIds.aiFeatures }).allowed;
    return { status: allowed ? "allowed" : "denied" };
  } catch {
    // Thrown where there is no Autumn provider.
    return { status: "allowed" };
  }
};
