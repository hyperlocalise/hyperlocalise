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
import { apiClient } from "@/lib/api-client-instance";

export function migrationApi() {
  return apiClient.api.orgs[":organizationSlug"].migrations;
}

export function migrationsQueryKey(organizationSlug: string) {
  return ["workspace-migrations", organizationSlug];
}

/** A request the migration API refused, keyed by its `error` code. */
export class MigrationRequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export async function errorCodeOf(response: Response) {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : "request_failed";
}
