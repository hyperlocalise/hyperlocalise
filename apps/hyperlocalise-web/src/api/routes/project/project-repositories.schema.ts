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

import { projectIdSchema } from "@/lib/projects/identity/project-id";
import { MAX_PROJECT_REPOSITORIES } from "@/lib/projects/repositories/project-repository-service";
import { repositoryRefSchema } from "@/lib/repositories/repository-ref";

export const projectRepositoriesParamsSchema = z.object({
  projectId: projectIdSchema,
});

export const saveProjectRepositoriesBodySchema = z.object({
  repositories: z
    .array(
      repositoryRefSchema.extend({
        label: z.string().trim().max(40).nullish(),
        pathHint: z.string().trim().max(255).nullish(),
      }),
    )
    .max(MAX_PROJECT_REPOSITORIES),
});
