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
import type { ResolvedIdentity } from "autumn-js/backend";
import { eq } from "drizzle-orm";

import type { ApiAuthContext } from "@/api/auth/workos";
import { getAutumnApiUrl } from "@/lib/billing/autumn-config";
import { db, schema } from "@/lib/database/client";
import { ok, type Result } from "@/lib/primitives/result/results";

const AUTUMN_API_VERSION = "2.2.0";

/**
 * Customer identity mapping for Autumn:
 *
 * - `customerId` = `organizations.id` (internal UUID) for stable org-scoped billing
 * - `customerData.name` = organization display name
 * - `customerData.email` = acting authenticated user email (billing contact hint)
 */
export type ResolveAutumnCustomerIdentityError = {
  code: "billing_customer_unavailable";
};

export function resolveAutumnCustomerIdentity(
  auth: ApiAuthContext,
): Result<ResolvedIdentity, ResolveAutumnCustomerIdentityError> {
  return ok({
    customerId: auth.organization.localOrganizationId,
    customerData: {
      name: auth.organization.name,
      email: auth.user.email,
    },
  });
}

export function isAutumnCustomerNotFoundError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  return error.message.includes("customer_not_found");
}

/** Registers the workspace in Autumn when limit checks run before billing UI has loaded. */
export async function ensureAutumnBillingCustomer(input: {
  organizationId: string;
  autumnApiKey: string;
  name?: string;
  email?: string;
}): Promise<void> {
  let name = input.name;
  if (!name) {
    const [organization] = await db
      .select({ name: schema.organizations.name })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, input.organizationId))
      .limit(1);
    name = organization?.name ?? "Workspace";
  }

  const autumn = new Autumn({
    secretKey: input.autumnApiKey,
    serverURL: getAutumnApiUrl(),
    xApiVersion: AUTUMN_API_VERSION,
    failOpen: false,
  });

  await autumn.customers.getOrCreate({
    customerId: input.organizationId,
    name,
    email: input.email,
  });
}
