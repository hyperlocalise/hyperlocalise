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
import { WORKSPACE_USAGE_BILLING_FLAG } from "@/lib/flags/workos-flag-entities";
import { serializeErrorForLog } from "@/lib/log";

const FLAGS_READY_TIMEOUT_MS = 2_000;
const RETRY_WAIT_AFTER_MS = 30_000;

/** Until then, a charge does not wait for WorkOS, because the last wait ran out. */
let skipWaitUntil = 0;

/** Waits for the flags to load. While WorkOS is down, one charge in 30 seconds waits, not each. */
async function waitForFlags(): Promise<boolean> {
  // The shortest wait still succeeds as soon as the flags have loaded.
  const timeoutMs = Date.now() < skipWaitUntil ? 1 : FLAGS_READY_TIMEOUT_MS;
  try {
    return await waitForWorkosFeatureFlags({ timeoutMs });
  } catch (error) {
    if (timeoutMs === FLAGS_READY_TIMEOUT_MS) skipWaitUntil = Date.now() + RETRY_WAIT_AFTER_MS;
    throw error;
  }
}

/**
 * Whether the billing service charges the workspace's AI usage. Off, it is charged the old way.
 *
 * A flag that cannot be read counts as off, so the usage is not lost. Read it before the charge's
 * transaction, because it can wait for WorkOS.
 */
export async function isUsageBillingEnabled(
  database: DatabaseClient,
  organizationId: string,
): Promise<boolean> {
  try {
    if (!(await waitForFlags())) return false;

    const [organization] = await database
      .select({ workosOrganizationId: schema.organizations.workosOrganizationId })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, organizationId))
      .limit(1);
    if (!organization) return false;

    return await readWorkosFeatureFlag(WORKSPACE_USAGE_BILLING_FLAG, {
      organization: { id: organization.workosOrganizationId },
    });
  } catch (error) {
    console.error("[usage-meter] could not read the billing flag, so the old charge is used", {
      organizationId,
      err: serializeErrorForLog(error),
    });
    return false;
  }
}
