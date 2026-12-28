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

import { isAllowedWorkspaceIdentity } from "@/lib/workspace/workspace-identity-policy";

export const updateWorkspaceBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .refine(isAllowedWorkspaceIdentity, {
        message: "Choose a workspace name without profanity or reserved words",
      })
      .optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
        message: "Use lowercase letters, numbers, and single hyphens between words",
      })
      .min(2)
      .max(80)
      .refine(isAllowedWorkspaceIdentity, {
        message: "Choose a workspace slug without profanity or reserved words",
      })
      .optional(),
    aiDisabled: z.boolean().optional(),
  })
  .refine(
    ({ name, slug, aiDisabled }) =>
      name !== undefined || slug !== undefined || aiDisabled !== undefined,
    { message: "Provide a name, slug or aiDisabled" },
  );

export type UpdateWorkspaceBody = z.infer<typeof updateWorkspaceBodySchema>;
