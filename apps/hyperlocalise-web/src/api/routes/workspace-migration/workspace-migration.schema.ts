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
import { z } from "zod";

/** Projects one request can start moving. */
export const MAX_PROJECTS_PER_MIGRATION_REQUEST = 50;

const externalIdSchema = z.string().trim().min(1).max(200);

export const projectPreviewParamsSchema = z.object({
  organizationSlug: z.string().min(1),
  externalProjectId: externalIdSchema,
});

export const startProjectMigrationsBodySchema = z.object({
  externalProjectIds: z.array(externalIdSchema).min(1).max(MAX_PROJECTS_PER_MIGRATION_REQUEST),
  translations: z.enum(["approved", "all"]).default("approved"),
  includeBranches: z.boolean().default(true),
});

export const recordLibraryMigrationBodySchema = z.object({
  resourceKind: z.enum(["glossary", "translation_memory"]),
  externalId: externalIdSchema,
  externalName: z.string().trim().min(1).max(500),
  targetId: z.string().trim().min(1).max(200),
});
