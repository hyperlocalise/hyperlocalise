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
import { and, eq, inArray } from "drizzle-orm";

import { hasCapability } from "@/api/auth/policy";
import { canAccessGlossary, getVisibleTeamIds } from "@/api/auth/team-access";
import { isInVendorTeam } from "@/api/auth/vendor-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import type { ContentEditorGlossaryConcept } from "@/packages/strings/describing-strings/string-types";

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

/**
 * Marks the concepts whose terms the member may change: managers in every glossary of ours,
 * translators in those of their teams. go-svc checks the same again when they save
 * (`canContributeGlossary`), and offers the same in Iris (`editor-cat-concordance.go`).
 */
export async function markEditableGlossaryConcepts(
  auth: ApiAuthContext,
  concepts: ContentEditorGlossaryConcept[],
): Promise<ContentEditorGlossaryConcept[]> {
  const glossaryIds = new Set(
    concepts.filter((concept) => concept.conceptId).map((concept) => concept.glossaryId),
  );
  if (
    glossaryIds.size === 0 ||
    isInVendorTeam(auth) ||
    !isGlossaryContributorRole(auth.membership.role)
  ) {
    return concepts;
  }

  const teamIds = isGlossaryManageAllowed(auth.membership.role)
    ? null
    : await getVisibleTeamIds(auth);
  if (teamIds?.length === 0) return concepts;

  const editable = await db
    .select({ id: schema.glossaries.id })
    .from(schema.glossaries)
    .where(
      and(
        eq(schema.glossaries.organizationId, auth.organization.localOrganizationId),
        inArray(schema.glossaries.id, [...glossaryIds]),
        eq(schema.glossaries.source, "native"),
        teamIds
          ? and(
              eq(schema.glossaries.controlLevel, "team"),
              inArray(schema.glossaries.teamId, teamIds),
            )
          : undefined,
      ),
    );
  const editableIds = new Set(editable.map(({ id }) => id));
  return concepts.map((concept) =>
    concept.conceptId && editableIds.has(concept.glossaryId)
      ? { ...concept, canEdit: true }
      : concept,
  );
}
