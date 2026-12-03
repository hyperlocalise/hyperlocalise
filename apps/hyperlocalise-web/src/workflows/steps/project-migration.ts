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
import type { ProjectMigrationPlanFile } from "@/lib/projects/migration/workspace-migration-service";
import type { ProjectMigrationEventData } from "@/lib/workflow/types";

/*
 * Statically imported by a `"use workflow"` module: runtime modules are imported inside the step.
 */

export async function prepareProjectMigrationStep(event: ProjectMigrationEventData) {
  "use step";

  const { prepareProjectMigration } =
    await import("@/lib/projects/migration/workspace-migration-service");
  return prepareProjectMigration(event);
}

export async function importMigrationSourceFileStep(
  event: ProjectMigrationEventData & { file: ProjectMigrationPlanFile },
) {
  "use step";

  const { importMigrationSourceFile } =
    await import("@/lib/projects/migration/workspace-migration-service");
  return importMigrationSourceFile(event);
}

// The step records its own failure; a retry would upload the file a second time.
importMigrationSourceFileStep.maxRetries = 0;

export async function readMigrationIngestStatesStep(versionIds: string[]) {
  "use step";

  const { readMigrationIngestStates } =
    await import("@/lib/projects/migration/workspace-migration-service");
  return readMigrationIngestStates(versionIds);
}

export async function startMigrationTranslationsStep(
  event: ProjectMigrationEventData & {
    total: number;
    notIngested: Array<{ file: ProjectMigrationPlanFile; code: string }>;
  },
) {
  "use step";

  const { startMigrationTranslations } =
    await import("@/lib/projects/migration/workspace-migration-service");
  await startMigrationTranslations(event);
}

export async function importMigrationTranslationStep(
  event: ProjectMigrationEventData & { file: ProjectMigrationPlanFile; locale: string },
) {
  "use step";

  const [{ importMigrationTranslation }, { createTranslationFileImportQueue }] = await Promise.all([
    import("@/lib/projects/migration/workspace-migration-service"),
    import("@/workflows/adapters"),
  ]);
  await importMigrationTranslation(event, { importQueue: createTranslationFileImportQueue() });
}

// The step records its own failure; a retry would queue the same import twice.
importMigrationTranslationStep.maxRetries = 0;

export async function finishProjectMigrationStep(event: ProjectMigrationEventData) {
  "use step";

  const { finishProjectMigration } =
    await import("@/lib/projects/migration/workspace-migration-service");
  await finishProjectMigration(event);
}

/** Closes the move when the workflow itself died, for example on an unexpected error. */
export async function failProjectMigrationStep(event: ProjectMigrationEventData) {
  "use step";

  const { failProjectMigration } =
    await import("@/lib/projects/migration/workspace-migration-service");
  await failProjectMigration({ migrationId: event.migrationId, code: "migration_failed" });
}
