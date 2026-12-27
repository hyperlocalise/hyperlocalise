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
import {
  checkAutumnBooleanFeature,
  type AutumnBooleanFeatureId,
} from "@/lib/billing/autumn-boolean-feature-access";
import { env } from "@/lib/env";

const ALLOWED_TTL_MS = 60_000;
/** Shorter, so a workspace that has just upgraded is not told for long that it has to. */
const DENIED_TTL_MS = 10_000;
const MAX_ENTRIES = 5_000;

type Entry = { expiresAt: number; allowed: Promise<boolean | null> };

const entries = new Map<string, Entry>();

/**
 * Whether a plan has a feature, remembered for a short time in this server instance.
 *
 * Only for deciding what a page shows. API routes and background work, which enforce the plan, call
 * `isAutumnBooleanFeatureEnabled` and always ask Autumn. An error counts as "no" once and is not
 * remembered.
 */
export async function isAutumnBooleanFeatureShown(input: {
  organizationId: string;
  featureId: AutumnBooleanFeatureId;
}): Promise<boolean> {
  const maxTtlMs = env.AUTUMN_PLAN_CHECK_CACHE_MS ?? ALLOWED_TTL_MS;
  const key = `${input.organizationId}:${input.featureId}`;
  const known = entries.get(key);
  if (known && known.expiresAt > Date.now()) {
    return (await known.allowed) === true;
  }

  const entry: Entry = {
    expiresAt: Date.now() + maxTtlMs,
    allowed: checkAutumnBooleanFeature(input),
  };
  entries.delete(key);
  entries.set(key, entry);
  if (entries.size > MAX_ENTRIES) {
    // The first key is the oldest one.
    entries.delete(entries.keys().next().value!);
  }

  const allowed = await entry.allowed;
  if (allowed === false) {
    entry.expiresAt = Math.min(entry.expiresAt, Date.now() + DENIED_TTL_MS);
  } else if (allowed === null && entries.get(key) === entry) {
    entries.delete(key);
  }
  return allowed === true;
}

export function clearAutumnBooleanFeatureCacheForTest() {
  entries.clear();
}
