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
import { eq } from "drizzle-orm";

import { schema, type DatabaseClient } from "@/lib/database/client";
import { readWorkosFeatureFlag, waitForWorkosFeatureFlags } from "@/lib/flags/workos-adapter";
import {
  WORKSPACE_USAGE_BILLING_FLAG,
  WORKSPACE_USAGE_BILLING_SHADOW_FLAG,
} from "@/lib/flags/workos-flag-entities";
import { serializeErrorForLog } from "@/lib/log";

/**
 * How a workspace's AI usage is charged:
 * - `off`: the old way only.
 * - `shadow`: also recorded for the billing service, which prices it and charges nobody.
 * - `live`: recorded for the billing service, which charges it. No longer charged the old way.
 */
export type UsageMeterMode = "off" | "shadow" | "live";

const FLAGS_READY_TIMEOUT_MS = 2_000;

/**
 * Reads the workspace's feature flags for new billing. Live wins when both are on.
 *
 * A flag that cannot be read counts as off, so the usage is charged the old way and not lost. Read
 * it before the charge's transaction, because it can wait for WorkOS, and save the mode in
 * `usage_events.meter_mode`. A retry follows the saved mode, or it could charge twice.
 */
export async function readUsageMeterMode(
  database: DatabaseClient,
  organizationId: string,
): Promise<UsageMeterMode> {
  try {
    if (!(await waitForWorkosFeatureFlags({ timeoutMs: FLAGS_READY_TIMEOUT_MS }))) return "off";

    const [organization] = await database
      .select({ workosOrganizationId: schema.organizations.workosOrganizationId })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, organizationId))
      .limit(1);
    if (!organization) return "off";

    const entities = { organization: { id: organization.workosOrganizationId } };
    if (await readWorkosFeatureFlag(WORKSPACE_USAGE_BILLING_FLAG, entities)) return "live";
    if (await readWorkosFeatureFlag(WORKSPACE_USAGE_BILLING_SHADOW_FLAG, entities)) return "shadow";
    return "off";
  } catch (error) {
    console.error("[usage-meter] could not read the billing flags, so the old charge is used", {
      organizationId,
      err: serializeErrorForLog(error),
    });
    return "off";
  }
}
