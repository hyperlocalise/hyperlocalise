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
import { setTimeout as sleep } from "node:timers/promises";

import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";

/** The WorkOS SDK's own interval, for a web app that does not set one. */
const SDK_DEFAULT_POLLING_INTERVAL_MS = 30_000;
/** The SDK raises a shorter interval to this. */
const SDK_MIN_POLLING_INTERVAL_MS = 5_000;
/** A poll waits up to 10% longer than the interval, and then has to finish. */
const POLL_JITTER_FACTOR = 1.1;
const POLL_REQUEST_MARGIN_MS = 1_500;

/**
 * The web app's WorkOS client downloads every flag once per interval (give or take 10%) and
 * answers from memory in between. The interval is WORKOS_FEATURE_FLAGS_POLLING_INTERVAL_MS from
 * e2e/e2e.env, which the web app reads too.
 */
function flagRefreshMs() {
  const configured = Number.parseInt(
    process.env.WORKOS_FEATURE_FLAGS_POLLING_INTERVAL_MS ?? "",
    10,
  );
  const interval =
    Number.isFinite(configured) && configured > 0 ? configured : SDK_DEFAULT_POLLING_INTERVAL_MS;
  const effective = Math.max(SDK_MIN_POLLING_INTERVAL_MS, interval);
  return Math.ceil(effective * POLL_JITTER_FACTOR) + POLL_REQUEST_MARGIN_MS;
}

/**
 * Turns a rollout flag on for one workspace, and waits until the web app knows. The flag must be in
 * e2e/workos-emulate.config.yaml.
 */
export async function enableWorkspaceFlag(identity: EmulatorIdentity, slug: string) {
  await createEmulatorWorkosClient().featureFlags.addFlagTarget({
    slug,
    targetId: identity.workosOrganizationId,
  });
  await sleep(flagRefreshMs());
}

/** Turns a flag off again for the workspace, and waits until the web app knows. */
export async function disableWorkspaceFlag(identity: EmulatorIdentity, slug: string) {
  await createEmulatorWorkosClient().featureFlags.removeFlagTarget({
    slug,
    targetId: identity.workosOrganizationId,
  });
  await sleep(flagRefreshMs());
}
