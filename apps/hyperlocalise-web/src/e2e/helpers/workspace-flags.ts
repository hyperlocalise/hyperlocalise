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

/**
 * The web app's WorkOS client reads every flag about twice a minute (30 seconds, give or take 10%)
 * and answers from memory in between.
 */
const FLAG_REFRESH_MS = 35_000;

/**
 * Turns a rollout flag on for one workspace, and waits until the web app knows. The flag must be in
 * e2e/workos-emulate.config.yaml.
 */
export async function enableWorkspaceFlag(identity: EmulatorIdentity, slug: string) {
  await createEmulatorWorkosClient().featureFlags.addFlagTarget({
    slug,
    targetId: identity.workosOrganizationId,
  });
  await sleep(FLAG_REFRESH_MS);
}
