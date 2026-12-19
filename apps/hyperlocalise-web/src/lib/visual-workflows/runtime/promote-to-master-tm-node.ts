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
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";

import { enqueueActivityLogEvent } from "@/lib/activity-log/activity-log-writer";
import { db, schema } from "@/lib/database/client";
import { writeApprovedTranslationsToProjectMemories } from "@/lib/memory/write-approved-project-translations";

import type { VisualWorkflowNodeExecutionResult } from "./execution-result";

function failure(code: string, message: string): VisualWorkflowNodeExecutionResult {
  return { ok: false, error: { code, message } };
}

/** The project's Master TMs that can take writes: active native memories, in search order. */
async function masterMemoryIds(organizationId: string, projectId: string): Promise<string[]> {
  const rows = await db
    .select({ id: schema.memories.id })
    .from(schema.projectMemories)
    .innerJoin(
      schema.memories,
      and(
        eq(schema.memories.id, schema.projectMemories.memoryId),
        eq(schema.memories.organizationId, schema.projectMemories.organizationId),
      ),
    )
    .where(
      and(
        eq(schema.projectMemories.organizationId, organizationId),
        eq(schema.projectMemories.projectId, projectId),
        ne(schema.projectMemories.masterPromotion, "none"),
        eq(schema.memories.source, "native"),
        eq(schema.memories.status, "active"),
      ),
    )
    .orderBy(asc(schema.projectMemories.priority), asc(schema.projectMemories.createdAt));
  return rows.map((row) => row.id);
}

/**
 * Promotes a project's approved translations into its Master TMs (manual or automatic ones), in
 * every language or one. A project with no Master TM promotes nothing and says so, so a later
 * step can branch on `reason`. Promotion is an upsert per unit, so a repeat writes the same text.
 */
export async function runPromoteToMasterTmAction(input: {
  organizationId: string;
  projectId: string;
  targetLocale: string;
}): Promise<VisualWorkflowNodeExecutionResult> {
  if (!input.projectId) {
    return failure("missing_promote_config", "Choose a project to promote.");
  }
  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  if (!project) return failure("project_not_found", "Choose a project in this organization.");

  const memoryIds = await masterMemoryIds(input.organizationId, input.projectId);
  if (memoryIds.length === 0) {
    return {
      ok: true,
      output: { promoted: false, reason: "no_master_tm", translations: 0, units: 0, memoryIds: [] },
    };
  }

  const targetLocale = input.targetLocale.trim().replaceAll("_", "-");
  const approved = await db
    .select({ id: schema.projectTranslations.id })
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        eq(schema.projectTranslations.projectId, input.projectId),
        eq(schema.projectTranslations.status, "approved"),
        sql`btrim(${schema.projectTranslations.text}) <> ''`,
        targetLocale ? inArray(schema.projectTranslations.targetLocale, [targetLocale]) : undefined,
      ),
    );
  if (approved.length === 0) {
    return {
      ok: true,
      output: {
        promoted: false,
        reason: "no_approved_translations",
        translations: 0,
        units: 0,
        memoryIds,
      },
    };
  }

  // One memory at a time, so each Master TM's activity event counts its own units.
  const translationIds = approved.map((row) => row.id);
  let units = 0;
  for (const memoryId of memoryIds) {
    const written = await writeApprovedTranslationsToProjectMemories(db, {
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationIds,
      memoryIds: [memoryId],
    });
    units += written;
    // Activity is best effort: a failure is logged by the writer and never fails the step.
    await enqueueActivityLogEvent({
      actorCredentialId: null,
      actorKind: "system",
      actorUserId: null,
      eventType: "translation_memory_promoted",
      organizationId: input.organizationId,
      payload: {
        projectId: input.projectId,
        resourceId: memoryId,
        trigger: "workflow",
        translations: approved.length,
        units: written,
      },
      targetId: memoryId,
      targetKind: "translation_memory",
    });
  }
  return {
    ok: true,
    output: { promoted: true, reason: null, translations: approved.length, units, memoryIds },
  };
}
