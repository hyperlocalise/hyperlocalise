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

import { db, schema } from "@/lib/database/client";
import {
  DEFAULT_PRETRANSLATION_POLICY,
  type PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";

/** The project's pre-translation settings, or the defaults when the project is not found. */
export async function loadProjectPretranslationPolicy(input: {
  organizationId: string;
  projectId: string;
}): Promise<PretranslationPolicy> {
  const [project] = await db
    .select({
      memoryThreshold: schema.projects.pretranslationMemoryThreshold,
      confirmExactMatches: schema.projects.pretranslationConfirmExactMatches,
      lockExactMatches: schema.projects.pretranslationLockExactMatches,
      aiFill: schema.projects.pretranslationAiFill,
      strictTerminology: schema.projects.pretranslationStrictTerminology,
      memoryExamples: schema.projects.pretranslationMemoryExamples,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  return project ?? DEFAULT_PRETRANSLATION_POLICY;
}
