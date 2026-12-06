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

import { visualWorkScopeSchema } from "@/lib/visual-workflows/schema/definition-schema";

/** How many of the scope's files a preview lists; its counts cover all of them. */
export const SCOPE_PREVIEW_FILE_LIMIT = 50;

export const scopePreviewBodySchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  scope: visualWorkScopeSchema,
  /** The sync or upload "the files from the trigger" stands for; the project's latest when omitted. */
  batchId: z.string().trim().min(1).max(256).optional(),
});
