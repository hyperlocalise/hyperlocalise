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
import { sleep } from "workflow";

import type { ProjectMigrationPlanFile } from "@/lib/projects/migration/workspace-migration-service";
import type { ProjectMigrationEventData } from "@/lib/workflow/types";

import {
  failProjectMigrationStep,
  finishProjectMigrationStep,
  importMigrationSourceFileStep,
  importMigrationTranslationStep,
  prepareProjectMigrationStep,
  readMigrationIngestStatesStep,
  startMigrationTranslationsStep,
} from "./steps/project-migration";

/** Files or locale files exported from the TMS at once, to stay inside its rate limits. */
const MIGRATION_CONCURRENCY = 4;
/** Source ingest is checked every interval for up to an hour. */
const INGEST_POLL_INTERVAL = "15s";
const INGEST_POLL_ATTEMPTS = 240;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/**
 * Moves one TMS project into a native project: recreate branches and source files, wait for
 * them to be read into strings, then import each locale's translations onto those strings.
 * The TMS is only read.
 */
export async function projectMigrationWorkflow(event: ProjectMigrationEventData) {
  "use workflow";

  try {
    const plan = await prepareProjectMigrationStep(event);
    if (!plan) return;

    const uploaded: Array<{ file: ProjectMigrationPlanFile; versionId: string }> = [];
    for (const batch of chunk(plan.files, MIGRATION_CONCURRENCY)) {
      const versionIds = await Promise.all(
        batch.map((file) => importMigrationSourceFileStep({ ...event, file })),
      );
      batch.forEach((file, index) => {
        const versionId = versionIds[index];
        if (versionId) uploaded.push({ file, versionId });
      });
    }

    const versionIds = uploaded.map((item) => item.versionId);
    let states = await readMigrationIngestStatesStep(versionIds);
    for (let attempt = 0; states.pending > 0 && attempt < INGEST_POLL_ATTEMPTS; attempt += 1) {
      await sleep(INGEST_POLL_INTERVAL);
      states = await readMigrationIngestStatesStep(versionIds);
    }

    // Translations only land on strings that exist, so files that did not ingest are skipped.
    const ingested = new Set(states.ingested);
    const ready = uploaded.filter((item) => ingested.has(item.versionId));
    const notIngested = uploaded
      .filter((item) => !ingested.has(item.versionId))
      .map((item) => ({
        file: item.file,
        code: states.pending > 0 ? "source_ingest_timeout" : "source_ingest_failed",
      }));
    const work = ready.flatMap((item) =>
      plan.locales.map((locale) => ({ file: item.file, locale })),
    );
    await startMigrationTranslationsStep({ ...event, total: work.length, notIngested });

    for (const batch of chunk(work, MIGRATION_CONCURRENCY)) {
      await Promise.all(
        batch.map((item) =>
          importMigrationTranslationStep({ ...event, file: item.file, locale: item.locale }),
        ),
      );
    }

    await finishProjectMigrationStep(event);
  } catch (error) {
    await failProjectMigrationStep(event);
    throw error;
  }
}
