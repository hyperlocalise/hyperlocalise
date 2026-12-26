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
import {
  listGlossaryTermsForProject,
  resolveProjectGlossarySourceLocale,
} from "@/lib/glossary/query-glossary-terms";

import type { ProviderQaGlossaryTerm } from "./types";

export async function loadProjectGlossaryTerms(input: {
  organizationId: string;
  projectId: string;
  sourceLocale?: string | null;
  targetLocales: string[];
}): Promise<ProviderQaGlossaryTerm[]> {
  const sourceLocale = await resolveProjectGlossarySourceLocale({
    organizationId: input.organizationId,
    projectId: input.projectId,
    contentSourceLocale: input.sourceLocale,
  });
  const rows = await listGlossaryTermsForProject({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceLocale,
    targetLocales: input.targetLocales,
  });

  return rows.map((row) => ({
    sourceTerm: row.sourceTerm,
    targetTerm: row.targetTerm,
    targetLocale: row.targetLocale,
    forbidden: row.forbidden,
    caseSensitive: row.caseSensitive,
    ...(row.exactFormOnly ? { exactFormOnly: true } : {}),
    ...(row.acceptedTargetTerms ? { acceptedTargetTerms: row.acceptedTargetTerms } : {}),
    ...(row.overriddenBy ? { overriddenBy: row.overriddenBy } : {}),
  }));
}
