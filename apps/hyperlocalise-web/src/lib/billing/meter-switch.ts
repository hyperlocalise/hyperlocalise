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
import { sql } from "drizzle-orm";

import type { DatabaseClient } from "@/lib/database/client";
import { usageMeterSwitch, type UsageMeterMode } from "@/lib/database/schema/billing";

/**
 * Reads the usage meter switch for one workspace. go-svc reads the same row with `meter.ModeFor`.
 *
 * Call it for every new charge, in the transaction that writes the charge's `usage_events` and
 * `usage_outbox` rows, and do not cache it: the switch has to change everywhere at once. Save the
 * mode in `usage_events.meter_mode`. A retry follows the saved mode and never asks again, or it
 * could charge twice.
 *
 * It holds a shared lock on the row until the transaction ends. A change of the switch waits for
 * the charges that already read the old mode, so none of them can write its records afterwards.
 */
export async function readUsageMeterMode(
  database: DatabaseClient,
  organizationId: string,
): Promise<UsageMeterMode> {
  const [row] = await database
    .select({
      mode: sql<UsageMeterMode>`CASE WHEN ${usageMeterSwitch.organizationIds} IS NULL OR ${organizationId}::uuid = ANY (${usageMeterSwitch.organizationIds}) THEN ${usageMeterSwitch.mode} ELSE 'off' END`,
    })
    .from(usageMeterSwitch)
    .for("share");
  return row?.mode ?? "off";
}
