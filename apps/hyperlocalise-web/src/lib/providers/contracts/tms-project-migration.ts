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
import type { TmsProviderContext } from "./tms-provider";

/**
 * What a TMS must expose for a project to be moved into a native Hyperlocalise project.
 *
 * Each provider adapter returns one of these from `TmsProvider.projectMigration()`, or null when
 * it cannot export projects yet. The migration runner only talks to this contract, so supporting
 * another TMS means implementing it in that provider's adapter and nothing else.
 *
 * Locales are the codes the provider already reports for the project (`sourceLocale`,
 * `targetLocales` in project metadata). The adapter maps them back to its own ids when it calls
 * its API.
 */
export type TmsMigrationScope = TmsProviderContext & {
  externalProjectId: string;
  signal?: AbortSignal;
};

/** One project the connected TMS can move, with enough detail for the preview. */
export type TmsMigrationProjectSummary = {
  externalProjectId: string;
  name: string;
  description: string | null;
  sourceLocale: string | null;
  targetLocales: string[];
  lastActivityAt: string | null;
};

/** One source file to recreate in the native project. */
export type TmsMigrationFile = {
  externalFileId: string;
  /** Path inside its branch, without the branch name, e.g. `locales/en/app.json`. */
  sourcePath: string;
  filename: string;
  /** TMS branch or version the file lives on; null for the main line. */
  branch: string | null;
  format: string | null;
};

/** Files and branches discovered in one TMS project. */
export type TmsMigrationInventory = {
  project: TmsMigrationProjectSummary;
  branches: string[];
  files: TmsMigrationFile[];
};

/** `approved` brings only reviewed translations; `all` brings every saved translation. */
export type TmsMigrationTranslationMode = "approved" | "all";

export interface TmsProjectMigrationSource {
  listProjects(context: TmsProviderContext): Promise<TmsMigrationProjectSummary[]>;

  /** Returns null when the TMS has no such project. */
  getInventory(scope: TmsMigrationScope): Promise<TmsMigrationInventory | null>;

  downloadSourceFile(scope: TmsMigrationScope, file: TmsMigrationFile): Promise<Uint8Array>;

  /**
   * The file rendered in `locale`, in the source file's own format. Returns null when the TMS
   * has nothing to export for that locale.
   */
  downloadTranslationFile(
    scope: TmsMigrationScope,
    file: TmsMigrationFile,
    locale: string,
    mode: TmsMigrationTranslationMode,
  ): Promise<Uint8Array | null>;
}
