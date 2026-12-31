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
import { externalTmsEnabled } from "@/lib/flags/external-tms-access";
import { getWorkosOrganizationId } from "@/lib/flags/workspace-flags";
import { listSavedExternalTmsProviderKinds } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";

/**
 * Whether the assistant gets the TMS skill. Flags that can't be read count as off here, so that the
 * assistant still answers. What the skill then does checks access again.
 */
export async function resolveOrganizationHasTmsIntegration(
  organizationId: string,
): Promise<boolean> {
  const kinds = await listSavedExternalTmsProviderKinds(organizationId);
  if (kinds.length === 0) return false;
  return externalTmsEnabled((await getWorkosOrganizationId(organizationId)) ?? "");
}
