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
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import type { TranslationQaScanQueue } from "@/lib/workflow/types";
import { createTranslationQaScanQueue } from "@/workflows/adapters";

import { startTranslationQaScan } from "./run-project-qa-scan";

const logger = createLogger("translation-qa-scan-cron");
const DAY_MS = 20 * 60 * 60 * 1000;
/** Hour (UTC) of the daily scan slot. The cron runs every 15 minutes to catch up after it. */
export const DAILY_QA_SCAN_HOUR_UTC = 5;

/** The latest daily slot at or before `now`. */
export function latestDailyQaScanSlot(now: Date) {
  const slot = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), DAILY_QA_SCAN_HOUR_UTC),
  );
  if (slot > now) slot.setUTCDate(slot.getUTCDate() - 1);
  return slot;
}

/**
 * Starts the daily scans that are due. Runs on every cron tick, so a project skipped at the
 * slot (a scoped scan held the lock, or the tick limit was reached) starts on a later tick.
 * A project gets one scheduled attempt per slot: a scheduled scan that failed waits for the
 * next slot instead of starting again every tick.
 */
export async function runDueTranslationQaScans(input: {
  limit: number;
  queue?: TranslationQaScanQueue;
  now?: Date;
}) {
  const queue = input.queue ?? createTranslationQaScanQueue();
  const now = input.now ?? new Date();
  const cutoff = new Date(now.getTime() - DAY_MS);
  const slot = latestDailyQaScanSlot(now);
  const dueProjects = await db
    .select({
      organizationId: schema.projects.organizationId,
      projectId: schema.projects.id,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.source, "native"),
        eq(schema.projects.qaScanCadence, "daily"),
        or(isNull(schema.projects.qaScanLastRunAt), lt(schema.projects.qaScanLastRunAt, cutoff)),
        sql`not exists (
          select 1 from translation_qa_runs
          where translation_qa_runs.project_id = ${schema.projects.id}
            and translation_qa_runs.status = 'running'
        )`,
        sql`not exists (
          select 1 from translation_qa_runs
          where translation_qa_runs.project_id = ${schema.projects.id}
            and translation_qa_runs.trigger = 'scheduled'
            and translation_qa_runs.created_at >= ${slot}
        )`,
      ),
    )
    .orderBy(sql`${schema.projects.qaScanLastRunAt} asc nulls first`)
    .limit(input.limit);

  let started = 0;
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;

  for (const project of dueProjects) {
    started += 1;
    try {
      const result = await startTranslationQaScan({
        organizationId: project.organizationId,
        projectId: project.projectId,
        trigger: "scheduled",
        queue,
      });
      if (!result.ok) {
        skipped += 1;
        logger.info(
          { projectId: project.projectId, code: result.code },
          "scheduled qa scan skipped",
        );
        continue;
      }
      succeeded += 1;
    } catch {
      failed += 1;
      logger.info({ projectId: project.projectId }, "scheduled qa scan failed");
    }
  }

  return {
    scanned: dueProjects.length,
    started,
    succeeded,
    failed,
    skipped,
  };
}
