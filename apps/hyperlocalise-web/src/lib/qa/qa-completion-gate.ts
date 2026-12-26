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
import { and, eq, inArray, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";

import {
  isQaCheckMustFix,
  normalizeQaLocale,
  resolveQaPolicy,
  type QaCheckPolicy,
} from "@/packages/qa/setting-checks/qa-policy";
import {
  translationQaCheckTypes,
  type TranslationQaCheckType,
} from "@/packages/qa/setting-checks/qa-check";

/** Checks that are must fix for at least one locale: blocking and not dismissible. */
export function mustFixCheckTypes(policy: QaCheckPolicy): TranslationQaCheckType[] {
  return translationQaCheckTypes.filter((checkType) => {
    const setting = policy[checkType];
    if (!setting || setting.dismissible !== false) return false;
    const levels = [setting, ...Object.values(setting.locales ?? {})];
    return levels.some((level) => level.enabled && level.severity === "error");
  });
}

/**
 * Open QA findings from must-fix checks on one file's strings, in the given locales. A finding
 * counts only while its source and translation still read as the scan saw them: once someone
 * edits the translation the finding waits for the next scan, so fixing it unblocks the task.
 * Each string, locale and check counts once, however many scans left it open.
 */
export async function countOpenMustFixFindings(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  targetLocales: readonly string[];
  policy: QaCheckPolicy | null | undefined;
  database?: DatabaseClient;
}): Promise<number> {
  const policy = resolveQaPolicy(input.policy);
  const checkTypes = mustFixCheckTypes(policy);
  if (checkTypes.length === 0 || input.targetLocales.length === 0) return 0;

  const findings = schema.translationQaFindings;
  const keys = schema.projectTranslationKeys;
  const translations = schema.projectTranslations;
  const rows = await (input.database ?? db)
    .selectDistinct({
      translationKeyId: findings.translationKeyId,
      targetLocale: findings.targetLocale,
      checkType: findings.checkType,
    })
    .from(findings)
    .innerJoin(keys, eq(keys.id, findings.translationKeyId))
    .innerJoin(
      translations,
      and(
        eq(translations.translationKeyId, findings.translationKeyId),
        eq(translations.targetLocale, findings.targetLocale),
      ),
    )
    .where(
      and(
        eq(findings.organizationId, input.organizationId),
        eq(findings.projectId, input.projectId),
        eq(findings.status, "open"),
        eq(keys.repositorySourceFileId, input.repositorySourceFileId),
        inArray(findings.targetLocale, [...input.targetLocales]),
        inArray(findings.checkType, checkTypes),
        sql`${keys.sourceText} = ${findings.sourceText}`,
        sql`${translations.text} = ${findings.targetText}`,
      ),
    );

  return rows.filter((row) =>
    isQaCheckMustFix(
      policy[row.checkType as TranslationQaCheckType],
      normalizeQaLocale(row.targetLocale),
    ),
  ).length;
}
