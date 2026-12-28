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
import { Autumn } from "autumn-js";

import { autumnFeatureIds, type AutumnFeatureId } from "@/lib/billing/autumn-ids";
import { getAutumnApiUrl, getAutumnSecretKey } from "@/lib/billing/autumn-config";

const AUTUMN_API_VERSION = "2.2.0";

export type AutumnBooleanFeatureId = Extract<
  AutumnFeatureId,
  | typeof autumnFeatureIds.aiFeatures
  | typeof autumnFeatureIds.automations
  | typeof autumnFeatureIds.automationWorkflow
  | typeof autumnFeatureIds.queriesBoard
  | typeof autumnFeatureIds.guidelines
>;

/**
 * Fail-closed Autumn boolean entitlement check for plan-gated product surfaces.
 *
 * Tests skip the remote check when `autumnApiKey` is omitted so existing fixtures
 * keep working. Pass `autumnApiKey: ""` to exercise the denied path without mocking.
 */
export async function isAutumnBooleanFeatureEnabled(input: {
  organizationId: string;
  featureId: AutumnBooleanFeatureId;
  autumnApiKey?: string;
}): Promise<boolean> {
  return (await checkAutumnBooleanFeature(input)) === true;
}

/** Like {@link isAutumnBooleanFeatureEnabled}, but `null` when Autumn could not be asked. */
export async function checkAutumnBooleanFeature(input: {
  organizationId: string;
  featureId: AutumnBooleanFeatureId;
  autumnApiKey?: string;
}): Promise<boolean | null> {
  // Local Autumn sandboxes may not contain product features yet. Keep this
  // opt-in and development-only so production remains fail-closed.
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.LOCAL_AUTUMN_FEATURES_ENABLED === "true"
  ) {
    return true;
  }

  if (process.env.NODE_ENV === "test" && input.autumnApiKey === undefined) {
    return true;
  }

  const autumnApiKey = input.autumnApiKey ?? getAutumnSecretKey();
  if (!autumnApiKey) {
    return false;
  }

  try {
    const autumn = new Autumn({
      secretKey: autumnApiKey,
      serverURL: getAutumnApiUrl(),
      xApiVersion: AUTUMN_API_VERSION,
      failOpen: false,
    });
    const response = await autumn.check({
      customerId: input.organizationId,
      featureId: input.featureId,
    });

    return response.allowed === true;
  } catch {
    return null;
  }
}
