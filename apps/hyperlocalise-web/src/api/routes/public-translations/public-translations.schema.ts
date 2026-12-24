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

import {
  MAX_PSEUDO_EXPANSION_PERCENT,
  PSEUDO_LOCALE_PATTERN,
} from "@/lib/projects/files/pseudo-translation";
import { projectIdSchema } from "@/lib/projects/identity/project-id";

export const publicTranslationProjectParamsSchema = z.object({
  projectId: projectIdSchema,
});

/** A `"true"` / `"false"` query or form value; anything else is invalid. */
export const booleanFlagSchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true")
  .optional();

/** How a download is written: branch, approved only, and what to leave out. */
export const translationExportOptionsQuerySchema = z.object({
  branch: z.string().trim().max(128).optional(),
  approvedOnly: booleanFlagSchema,
  skipUntranslatedStrings: booleanFlagSchema,
  skipUntranslatedFiles: booleanFlagSchema,
});

export const downloadPublicTranslationsQuerySchema = z
  .object({
    sourcePath: z.string().trim().min(1).max(2048),
    locale: z.string().trim().min(1).max(32),
  })
  .extend(translationExportOptionsQuerySchema.shape);

export type PublicTranslationProjectParams = z.infer<typeof publicTranslationProjectParamsSchema>;
export type DownloadPublicTranslationsQuery = z.infer<typeof downloadPublicTranslationsQuerySchema>;

export const publicTranslationBuildParamsSchema = z.object({
  projectId: projectIdSchema,
  buildId: z.uuid(),
});

export const createPublicTranslationBuildBodySchema = z
  .object({
    /** Target locales to build; all of the project's when left out. */
    locales: z.array(z.string().trim().min(1).max(32)).max(500).optional(),
    /** Files to build; every file on the branch when left out. */
    sourcePaths: z.array(z.string().trim().min(1).max(2048)).max(5_000).optional(),
    branch: z.string().trim().max(128).optional(),
    approvedOnly: z.boolean().optional(),
    skipUntranslatedStrings: z.boolean().optional(),
    skipUntranslatedFiles: z.boolean().optional(),
    /** Build a pseudo-translation of the source text in one made-up locale instead. */
    pseudo: z
      .object({
        locale: z.string().trim().max(32).regex(PSEUDO_LOCALE_PATTERN).optional(),
        expansionPercent: z.number().int().min(0).max(MAX_PSEUDO_EXPANSION_PERCENT).optional(),
        accents: z.boolean().optional(),
        brackets: z.boolean().optional(),
      })
      .optional(),
    /** Where each file goes in the zip; see `resolveExportPathTemplate`. */
    pathTemplate: z.string().trim().min(1).max(1024).optional(),
  })
  .refine((body) => !(body.pseudo && body.locales?.length), { path: ["locales"] });

export const publicTranslationImportParamsSchema = z.object({
  projectId: projectIdSchema,
  importId: z.string().trim().min(1).max(128),
});

export type CreatePublicTranslationBuildBody = z.infer<
  typeof createPublicTranslationBuildBodySchema
>;
