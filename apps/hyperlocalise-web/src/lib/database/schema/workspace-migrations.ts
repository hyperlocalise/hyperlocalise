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
import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { externalTmsProviderKindEnum } from "./enums";
import { organizations, users } from "./organizations";
import { organizationExternalTmsProviderCredentials } from "./providers";

/** What one migration moves out of a connected TMS. */
export type WorkspaceMigrationResourceKind = "project" | "glossary" | "translation_memory";

/**
 * `completed_with_errors` means the native resource exists but some files or locales did not
 * come across; `failures` lists them.
 */
export type WorkspaceMigrationStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "completed_with_errors"
  | "failed";

/** Where a project migration is; glossary and memory imports report through their own runs. */
export type WorkspaceMigrationStage = "queued" | "files" | "translations" | "done";

export type WorkspaceMigrationOptions = {
  translations: "approved" | "all";
  includeBranches: boolean;
};

export type WorkspaceMigrationProgress = {
  filesTotal: number;
  filesImported: number;
  /** One per imported file and target locale. */
  translationsTotal: number;
  /** Locale files handed to the translation import, or that had nothing to bring. */
  translationsDone: number;
  locales: string[];
  branches: string[];
};

export type WorkspaceMigrationFailure = {
  stage: "files" | "translations";
  sourcePath: string;
  branch: string | null;
  locale: string | null;
  code: string;
};

/**
 * One resource moved from the workspace's connected TMS into Hyperlocalise. Rows are never
 * edited after they finish, so the Migration settings page doubles as the history of what moved.
 * A resource can only have one active move at a time.
 */
export const workspaceMigrations = pgTable(
  "workspace_migrations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    providerCredentialId: uuid("provider_credential_id").references(
      () => organizationExternalTmsProviderCredentials.id,
      { onDelete: "set null" },
    ),
    providerKind: externalTmsProviderKindEnum("provider_kind").notNull(),
    resourceKind: text("resource_kind").$type<WorkspaceMigrationResourceKind>().notNull(),
    externalId: text("external_id").notNull(),
    // The resource's name in the TMS when the move started.
    externalName: text("external_name").notNull(),
    // Native project, glossary, or translation memory id once it exists.
    targetId: text("target_id"),
    status: text("status").$type<WorkspaceMigrationStatus>().notNull().default("queued"),
    stage: text("stage").$type<WorkspaceMigrationStage>().notNull().default("queued"),
    options: jsonb("options").$type<WorkspaceMigrationOptions>(),
    progress: jsonb("progress").$type<WorkspaceMigrationProgress>(),
    failures: jsonb("failures")
      .$type<WorkspaceMigrationFailure[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    errorCode: text("error_code"),
    workflowRunId: text("workflow_run_id"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_workspace_migrations_org_created").on(table.organizationId, table.createdAt),
    uniqueIndex("workspace_migrations_active_resource_key")
      .on(table.organizationId, table.providerKind, table.resourceKind, table.externalId)
      .where(sql`${table.status} in ('queued', 'running')`),
  ],
);
