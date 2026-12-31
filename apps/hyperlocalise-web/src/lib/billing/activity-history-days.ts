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
 * How long a workspace's answer is kept, as in go-svc. One that hides activity is kept shorter, so
 * that the activity is back soon after an upgrade. So is what stands in while Autumn doesn't answer.
 */
const KEEP_MS = 60_000;
const KEEP_SHORT_MS = 10_000;

const saved = new Map<string, { days: number | null; until: number }>();

/**
 * How many days back the workspace's plan shows activity, for the activity that this app reads
 * itself. go-svc has the same rule for the rest (`activity-log-history.go`). Null shows everything:
 * for a plan without the feature, and when Autumn has never answered, because nobody loses history
 * to an outage. When it stops answering, the last answer stays. Tests skip the remote check when
 * `autumnApiKey` is omitted.
 */
export async function readActivityHistoryDays(input: {
  organizationId: string;
  autumnApiKey?: string;
}): Promise<number | null> {
  if (process.env.NODE_ENV === "test" && input.autumnApiKey === undefined) return null;
  const secretKey = input.autumnApiKey ?? getAutumnSecretKey();
  if (!secretKey) return null;

  const last = saved.get(input.organizationId);
  if (last && Date.now() < last.until) return last.days;

  const keep = (days: number | null, forMs: number) => {
    saved.set(input.organizationId, { days, until: Date.now() + forMs });
    return days;
  };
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
    const isLimited = balance && !balance.unlimited && balance.granted > 0;
    return isLimited ? keep(balance.granted, KEEP_SHORT_MS) : keep(null, KEEP_MS);
  } catch {
    return keep(last?.days ?? null, KEEP_SHORT_MS);
  }
}
