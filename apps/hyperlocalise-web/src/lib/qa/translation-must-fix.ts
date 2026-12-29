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
import { getRepositorySourceFilePlaceholderSettings } from "@/lib/projects/files/source-file-message-format";

import { allowedStrayText } from "./allowed-stray-text";
import {
  findMustFixViolations,
  type MustFixViolation,
  onlyCharacterLimit,
  serverMustFixCheckTypes,
} from "./qa-must-fix-check";

/**
 * The first must-fix QA failure of one translation of a native project, or null. go-svc holds
 * editor saves to the same rule (`contenteditor.RejectMustFix`). A go-svc error is thrown, so
 * the rule is never skipped.
 */
export async function findTranslationMustFixViolation(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  sourceText: string;
  targetText: string;
  targetLocale: string;
  maxLength?: number | null;
}): Promise<MustFixViolation | null> {
  const [project] = await db
    .select({ qaCheckPolicy: schema.projects.qaCheckPolicy })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  const mustFixTypes = serverMustFixCheckTypes(project?.qaCheckPolicy, input.targetLocale);
  if (mustFixTypes.size === 0 || (onlyCharacterLimit(mustFixTypes) && !input.maxLength)) {
    return null;
  }

  const settings = await getRepositorySourceFilePlaceholderSettings(input);
  const violations = await findMustFixViolations({
    mustFixTypes,
    customChecks: project?.qaCheckPolicy?.custom_check?.rules,
    targetLocale: input.targetLocale,
    isAllowedStrayText: allowedStrayText(input),
    rows: [
      {
        sourceText: input.sourceText,
        targetText: input.targetText,
        sourcePath: input.sourcePath,
        maxLength: input.maxLength,
        messageFormat: settings?.messageFormat ?? null,
        placeholderPatterns: settings?.placeholderPatterns ?? null,
      },
    ],
  });
  return violations.get(0) ?? null;
}
