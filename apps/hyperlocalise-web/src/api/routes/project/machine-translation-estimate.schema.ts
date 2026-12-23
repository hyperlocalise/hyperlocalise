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

import { laraEngineIds } from "@/lib/providers/lara/lara-engines";

import { fileTranslationJobInputSchema, keysTranslationJobInputSchema } from "./job.schema";

/** The create job dialog lists up to 500 files, each its own job. */
const MAX_ESTIMATED_JOBS = 1_000;

/** The jobs to estimate, each as the project jobs route takes it. */
export const machineTranslationEstimateBodySchema = z.object({
  /** The engine to price. Pages opened before Lara Think existed send none. */
  engine: z.enum(laraEngineIds).default("lara"),
  jobs: z
    .array(
      z.discriminatedUnion("type", [
        z.object({ type: z.literal("file"), fileInput: fileTranslationJobInputSchema }),
        z.object({ type: z.literal("keys"), keysInput: keysTranslationJobInputSchema }),
      ]),
    )
    .min(1)
    .max(MAX_ESTIMATED_JOBS),
});

export type MachineTranslationEstimateJob = z.input<
  typeof machineTranslationEstimateBodySchema
>["jobs"][number];
