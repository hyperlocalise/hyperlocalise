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

/** A migration as the Migration settings page receives it from `GET /migrations`. */
export type MigrationView = {
  id: string;
  resourceKind: "project" | "glossary" | "translation_memory";
  externalId: string;
  externalName: string;
  targetId: string | null;
  status: "queued" | "running" | "succeeded" | "completed_with_errors" | "failed";
  stage: "queued" | "files" | "translations" | "done";
  progress: {
    filesTotal: number;
    filesImported: number;
    translationsTotal: number;
    translationsDone: number;
    locales: string[];
    branches: string[];
  } | null;
  failures: Array<{
    stage: "files" | "translations";
    sourcePath: string;
    branch: string | null;
    locale: string | null;
    code: string;
  }>;
  errorCode: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type MigrationBadge = "moving" | "moved" | "movedWithIssues" | "failed";

export function isMigrationActive(view: Pick<MigrationView, "status">): boolean {
  return view.status === "queued" || view.status === "running";
}

export function migrationBadge(view: Pick<MigrationView, "status">): MigrationBadge {
  switch (view.status) {
    case "queued":
    case "running":
      return "moving";
    case "succeeded":
      return "moved";
    case "completed_with_errors":
      return "movedWithIssues";
    case "failed":
      return "failed";
  }
}

/**
 * Overall progress from 0 to 100. Files and translations each count for half, since a file
 * cannot take translations until it is in.
 */
export function migrationProgressPercent(view: Pick<MigrationView, "stage" | "progress">): number {
  if (view.stage === "done") return 100;
  const progress = view.progress;
  if (!progress || view.stage === "queued") return 0;
  const files = progress.filesTotal > 0 ? progress.filesImported / progress.filesTotal : 1;
  if (view.stage === "files") return Math.round(Math.min(files, 1) * 50);
  const translations =
    progress.translationsTotal > 0 ? progress.translationsDone / progress.translationsTotal : 1;
  return Math.round(50 + Math.min(translations, 1) * 50);
}

/** The latest migration of each external resource, newest first in the input. */
export function latestMigrationByExternalId(
  migrations: readonly MigrationView[],
  resourceKind: MigrationView["resourceKind"],
): Map<string, MigrationView> {
  const latest = new Map<string, MigrationView>();
  for (const migration of migrations) {
    if (migration.resourceKind !== resourceKind) continue;
    if (!latest.has(migration.externalId)) latest.set(migration.externalId, migration);
  }
  return latest;
}
