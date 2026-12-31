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

import { getAutumnApiUrl, getAutumnSecretKey } from "@/lib/billing/autumn-config";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";

const AUTUMN_API_VERSION = "2.2.0";
/** As in go-svc. The SDK itself waits for ever. */
const TIMEOUT_MS = 3_000;

/**
 * How many days back the workspace's plan shows activity, for the activity that this app reads
 * itself. go-svc has the same rule for the rest (`activity-log-history.go`). Null shows everything:
 * for a plan without the feature, and when Autumn can't be asked, because nobody loses history to an
 * outage. Tests skip the remote check when `autumnApiKey` is omitted.
 */
export async function readActivityHistoryDays(input: {
  organizationId: string;
  autumnApiKey?: string;
}): Promise<number | null> {
  if (process.env.NODE_ENV === "test" && input.autumnApiKey === undefined) return null;
  const secretKey = input.autumnApiKey ?? getAutumnSecretKey();
  if (!secretKey) return null;
  try {
    const autumn = new Autumn({
      secretKey,
      serverURL: getAutumnApiUrl(),
      xApiVersion: AUTUMN_API_VERSION,
      failOpen: false,
    });
    const { balance } = await autumn.check(
      {
        customerId: input.organizationId,
        featureId: autumnFeatureIds.activityLogHistoryDays,
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    return balance && !balance.unlimited && balance.granted > 0 ? balance.granted : null;
  } catch {
    return null;
  }
}
