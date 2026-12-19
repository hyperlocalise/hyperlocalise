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
import { and, eq } from "drizzle-orm";

import { hasCapability } from "@/api/auth/policy";
import { canAccessGlossary } from "@/api/auth/team-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";

export function isGlossaryManageAllowed(role: ApiAuthContext["membership"]["role"]) {
  return hasCapability(role, "glossaries:write");
}

export function isGlossaryContributorRole(role: ApiAuthContext["membership"]["role"]) {
  return role === "translator" || isGlossaryManageAllowed(role);
}

/**
 * Loads a stored glossary the member can see. Live TMS glossary ids
 * (`crowdin:glossary:{id}`) have no row, so they return null; go-svc serves those.
 */
export async function getOwnedGlossary(auth: ApiAuthContext, glossaryId: string) {
  const glossary = await canAccessGlossary(auth, glossaryId);
  if (!glossary) {
    return null;
  }

  const [record] = await db
    .select()
    .from(schema.glossaries)
    .where(
      and(
        eq(schema.glossaries.id, glossaryId),
        eq(schema.glossaries.organizationId, auth.organization.localOrganizationId),
      ),
    )
    .limit(1);

  return record ?? null;
}
