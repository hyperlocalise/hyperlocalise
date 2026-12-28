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

import { and, eq, exists } from "drizzle-orm";

import { canAccessGlossary, getVisibleTeamIds } from "@/api/auth/team-access";
import { isInVendorTeam } from "@/api/auth/vendor-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import { isQueryableNativeGlossaryId } from "@/lib/glossary/glossary-persisted-id";
import { openFileTaskWhere } from "@/lib/projects/jobs/open-file-task";

/** The glossary a stored file is a picture of, or null when it is no picture of a concept. */
export function readGlossaryPictureGlossaryId(file: {
  metadata: Record<string, unknown> | null;
}): string | null {
  const { uploadSurface, glossaryId } = file.metadata ?? {};
  return uploadSurface === "glossary_concept" && typeof glossaryId === "string" ? glossaryId : null;
}

/**
 * Whether the person may open a picture of the glossary: whoever may open the glossary, and the
 * owner of an open task in a project that uses it, a vendor included, because the editor shows them
 * its terms. go-svc stores the picture and keeps the same rule in `mayReadGlossaryPicture`
 * (apps/go-svc/glossary-pictures.go). Keep them in step.
 */
export async function canReadGlossaryPicture(
  auth: ApiAuthContext,
  glossaryId: string,
): Promise<boolean> {
  if (!isQueryableNativeGlossaryId(glossaryId)) return false;
  if (!isInVendorTeam(auth)) {
    if (await canAccessGlossary(auth, glossaryId, { includeGrants: true })) return true;
    if (await isInTeamOfGlossary(auth, glossaryId)) return true;
  }
  return ownsOpenTaskWithGlossary(auth, glossaryId);
}

async function isInTeamOfGlossary(auth: ApiAuthContext, glossaryId: string) {
  const [glossary] = await db
    .select({ teamId: schema.glossaries.teamId })
    .from(schema.glossaries)
    .where(
      and(
        eq(schema.glossaries.id, glossaryId),
        eq(schema.glossaries.organizationId, auth.organization.localOrganizationId),
      ),
    )
    .limit(1);
  return Boolean(glossary?.teamId && (await getVisibleTeamIds(auth)).includes(glossary.teamId));
}

async function ownsOpenTaskWithGlossary(auth: ApiAuthContext, glossaryId: string) {
  const organizationId = auth.organization.localOrganizationId;
  const [link] = await db
    .select({ projectId: schema.projectGlossaries.projectId })
    .from(schema.projectGlossaries)
    .where(
      and(
        eq(schema.projectGlossaries.organizationId, organizationId),
        eq(schema.projectGlossaries.glossaryId, glossaryId),
        exists(
          db
            .select({ id: schema.jobs.id })
            .from(schema.jobs)
            .where(
              and(
                eq(schema.jobs.projectId, schema.projectGlossaries.projectId),
                eq(schema.jobs.ownerUserId, auth.user.localUserId),
                openFileTaskWhere({ organizationId }),
              ),
            ),
        ),
      ),
    )
    .limit(1);
  return Boolean(link);
}
