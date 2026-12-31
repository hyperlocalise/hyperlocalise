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
import { readWorkosFeatureFlag, waitForWorkosFeatureFlags } from "./workos-adapter";
import { WORKSPACE_EXTERNAL_TMS_FLAG } from "./workos-flag-entities";
import { externalTmsEnabled, getWorkosOrganizationId } from "./workspace-flags";

const FLAGS_READY_TIMEOUT_MS = 5_000;

export { externalTmsEnabled };

/**
 * Whether the organization may use its TMS credentials. Syncs and other background work depend on
 * the answer, so a flag that can't be read throws `external_tms_access_unknown` and the work is
 * tried again. `externalTmsEnabled` answers `false` then, which is right only for showing a page.
 */
export async function canUseExternalTms(organizationId: string) {
  const workosId = await getWorkosOrganizationId(organizationId);
  if (!workosId) return false;
  try {
    if (!(await waitForWorkosFeatureFlags({ timeoutMs: FLAGS_READY_TIMEOUT_MS }))) return false;
    return await readWorkosFeatureFlag(WORKSPACE_EXTERNAL_TMS_FLAG, {
      organization: { id: workosId },
    });
  } catch (cause) {
    throw new Error("external_tms_access_unknown", { cause });
  }
}

export async function requireExternalTms(organizationId: string) {
  if (!(await canUseExternalTms(organizationId))) throw new Error("external_tms_disabled");
}
