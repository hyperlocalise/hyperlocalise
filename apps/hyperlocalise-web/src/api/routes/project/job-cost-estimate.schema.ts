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
  modelChoiceSchema,
  type LlmModelChoice,
  type ManagedMachineTranslationChoice,
} from "@/lib/providers/shared/model-preferences";

import { fileTranslationJobInputSchema, keysTranslationJobInputSchema } from "./job.schema";

/** The create job dialog lists up to 500 files, each its own job. */
const MAX_ESTIMATED_JOBS = 1_000;
/** Languages can have a model of their own, so one job can run on several. */
const MAX_MODELS = 20;

/** The jobs to estimate, each as the project jobs route takes it, by the model they run on. */
export const jobCostEstimateBodySchema = z.object({
  parts: z
    .array(
      z.object({
        model: modelChoiceSchema.refine(
          (model): model is LlmModelChoice | ManagedMachineTranslationChoice =>
            model.source === "managed",
          "A model on the workspace's own key uses no AI credit",
        ),
        jobs: z
          .array(
            z.discriminatedUnion("type", [
              z.object({ type: z.literal("file"), fileInput: fileTranslationJobInputSchema }),
              z.object({ type: z.literal("keys"), keysInput: keysTranslationJobInputSchema }),
            ]),
          )
          .min(1)
          .max(MAX_ESTIMATED_JOBS),
      }),
    )
    .min(1)
    .max(MAX_MODELS),
});

type PartInput = z.input<typeof jobCostEstimateBodySchema>["parts"][number];
export type JobCostEstimateJob = PartInput["jobs"][number];
export type JobCostEstimatePart = Omit<PartInput, "model"> & {
  model: LlmModelChoice | ManagedMachineTranslationChoice;
};
