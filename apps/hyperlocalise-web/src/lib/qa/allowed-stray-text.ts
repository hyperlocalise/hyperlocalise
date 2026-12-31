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
import { findAnswerProblem } from "@/lib/translation/answer-check";

async function loadAllowance(input: {
  organizationId: string;
  projectId: string;
  targetLocale: string;
}) {
  // Needed for few translations, so the code that writes them does not load the glossary with it.
  const { loadProjectGlossaryTerms } =
    await import("@/lib/providers/provider-job-qa/load-glossary-terms");
  const [[project], glossaryTerms] = await Promise.all([
    db
      .select({ instructions: schema.projects.translationContext })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.organizationId, input.organizationId),
          eq(schema.projects.id, input.projectId),
        ),
      )
      .limit(1),
    loadProjectGlossaryTerms({ ...input, targetLocales: [input.targetLocale] }),
  ]);
  return {
    instructions: project?.instructions,
    allowedTerms: glossaryTerms
      .filter((term) => !term.forbidden)
      .flatMap((term) => [term.targetTerm, ...(term.acceptedTargetTerms ?? [])]),
  };
}

/**
 * Says whether a translation with a stray text finding only holds what the project asked for: a
 * glossary term, or a writing system its instructions use. The checkers don't know those. They are
 * read once for each language, when the first finding asks. `internal/straytext` is the Go side.
 */
export function allowedStrayText(project: { organizationId: string; projectId: string }) {
  const byLocale = new Map<string, ReturnType<typeof loadAllowance>>();
  return async (translation: { targetLocale: string; sourceText: string; targetText: string }) => {
    const { targetLocale } = translation;
    const allowance = byLocale.get(targetLocale) ?? loadAllowance({ ...project, targetLocale });
    byLocale.set(targetLocale, allowance);
    const problem = findAnswerProblem({
      locale: targetLocale,
      source: translation.sourceText,
      text: translation.targetText,
      ...(await allowance),
    });
    return problem === null;
  };
}
