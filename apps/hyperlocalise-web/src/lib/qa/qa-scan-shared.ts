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
import { and, eq, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

import {
  qaPolicyForAnyLocale,
  resolveQaPolicy,
  type QaCheckPolicy,
} from "@/packages/qa/setting-checks/qa-policy";
import { resolveQaScoringPolicy } from "@/packages/qa/setting-checks/qa-scoring";
import type { TranslationQaScanScope } from "./types";
import { translationQaCheckTypes } from "@/packages/qa/setting-checks/qa-check";

export type NativeQaProject = {
  id: string;
  sourceLocale: string;
  targetLocales: string[];
};

export async function loadNativeQaProject(input: {
  organizationId: string;
  projectId: string;
}): Promise<
  ({ ok: true } & NativeQaProject) | { ok: false; code: "project_not_native" | "project_not_found" }
> {
  const [project] = await db
    .select({
      id: schema.projects.id,
      source: schema.projects.source,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);

  if (!project) {
    return { ok: false, code: "project_not_found" };
  }
  if (project.source !== "native") {
    return { ok: false, code: "project_not_native" };
  }
  return {
    ok: true,
    id: project.id,
    sourceLocale: project.sourceLocale ?? "",
    targetLocales: project.targetLocales,
  };
}

/** Marks the run as alive for the recovery sweep, between commits of long steps. */
export async function touchTranslationQaRun(runId: string) {
  await db
    .update(schema.translationQaRuns)
    .set({ updatedAt: new Date() })
    .where(
      and(eq(schema.translationQaRuns.id, runId), eq(schema.translationQaRuns.status, "running")),
    );
}

function uniqueSortedLocales(locales: readonly string[]) {
  return [...new Set(locales)].toSorted();
}

export function scopedLocales(
  projectLocales: readonly string[],
  scope: TranslationQaScanScope | undefined,
) {
  const locales = uniqueSortedLocales(projectLocales);
  if (!scope?.targetLocales || scope.targetLocales.length === 0) return locales;
  const wanted = new Set(scope.targetLocales);
  return locales.filter((locale) => wanted.has(locale));
}

export async function loadQaScoringPolicy(input: { organizationId: string; projectId: string }) {
  const [projectRow] = await db
    .select({ policy: schema.projects.qaScoringPolicy })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  return resolveQaScoringPolicy(projectRow?.policy);
}

export function roundAverage(value: number | null) {
  return value == null ? null : Math.round(value * 10) / 10;
}

/** Limits the scanned keys to the scope's file, files and strings; `undefined` when it has none. */
export function scopedKeyFilter(scope: TranslationQaScanScope | undefined) {
  const keys = schema.projectTranslationKeys;
  const conditions = [
    scope?.repositorySourceFileId
      ? eq(keys.repositorySourceFileId, scope.repositorySourceFileId)
      : undefined,
    scope?.repositorySourceFileIds
      ? sql`${keys.repositorySourceFileId} = any(${sql.param(scope.repositorySourceFileIds)}::uuid[])`
      : undefined,
    scope?.translationKeyIds
      ? sql`${keys.id} = any(${sql.param(scope.translationKeyIds)}::uuid[])`
      : undefined,
  ].filter((condition) => condition !== undefined);
  return conditions.length > 0 ? and(...conditions) : undefined;
}

/**
 * Keeps a scoped scan from resolving findings it did not recheck: those of other files or
 * languages stay open. Reads the `old` alias of the resolve query in `qa-scan-finalize.ts`.
 */
export function scopedFindingFilter(scope: TranslationQaScanScope | undefined) {
  const conditions = [sql`true`];
  if (scope?.targetLocales && scope.targetLocales.length > 0) {
    conditions.push(
      sql`old.target_locale in (${sql.join(
        scope.targetLocales.map((locale) => sql`${locale}`),
        sql`, `,
      )})`,
    );
  }
  if (scope?.repositorySourceFileId) {
    conditions.push(sql`old.translation_key_id in (select k.id from project_translation_keys k
        where k.repository_source_file_id = ${scope.repositorySourceFileId})`);
  }
  if (scope?.repositorySourceFileIds) {
    conditions.push(sql`old.translation_key_id in (select k.id from project_translation_keys k
        where k.repository_source_file_id = any(${sql.param(scope.repositorySourceFileIds)}::uuid[]))`);
  }
  if (scope?.translationKeyIds) {
    conditions.push(
      sql`old.translation_key_id = any(${sql.param(scope.translationKeyIds)}::uuid[])`,
    );
  }
  return sql.join(conditions, sql` and `);
}

export function disabledQaCheckTypes(policy: QaCheckPolicy | null | undefined) {
  const resolved = qaPolicyForAnyLocale(resolveQaPolicy(policy));
  return translationQaCheckTypes.filter((checkType) => !resolved[checkType].enabled);
}
