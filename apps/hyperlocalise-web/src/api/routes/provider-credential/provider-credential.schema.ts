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
import {
  llmCapabilities,
  llmModelChoiceSchema,
  modelChoiceSchema,
  ownKeyMachineTranslationEngines,
  type ModelPreferenceUpdate,
} from "@/lib/providers/shared/model-preferences";
import { z } from "zod";

import {
  defaultModelByProvider,
  llmProviderSchema,
  llmProviderContentEditoralog,
} from "@/lib/providers/shared/catalog";

/** Only translation, of all languages or of one, can be set to a machine translation engine. */
export const preferenceSchema = z.discriminatedUnion("capability", [
  z.object({ capability: z.literal("translation"), choice: modelChoiceSchema }),
  z.object({
    capability: z.literal("translationByLocale"),
    locale: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2,8}(?:[-_][A-Za-z0-9]{1,8})*$/)
      .max(32),
    /** Null goes back to the workspace's translation model. */
    choice: modelChoiceSchema.nullable(),
  }),
  z.object({ capability: z.enum(llmCapabilities), choice: llmModelChoiceSchema }),
]) satisfies z.ZodType<ModelPreferenceUpdate>;

const ownKeyEngineProviderSchema = z.enum(
  ownKeyMachineTranslationEngines.map((engine) => engine.provider),
);
/** The workspace's own key for a machine translation engine. */
export const updateEngineKeyBodySchema = z.object({
  provider: ownKeyEngineProviderSchema,
  apiKey: z.string().trim().min(1, "API key is required.").max(4096),
});
export const deleteEngineKeyQuerySchema = z.object({ provider: ownKeyEngineProviderSchema });

export const updateProviderCredentialBodySchema = z
  .object({
    provider: llmProviderSchema,
    apiKey: z.string().trim().min(1, "API key is required.").max(4096),
    defaultModel: z.string().trim().min(1, "Default model is required.").max(256),
  })
  .superRefine((value, context) => {
    if (
      !(llmProviderContentEditoralog[value.provider].models as readonly string[]).includes(
        value.defaultModel,
      )
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose a supported model for the selected provider.",
        path: ["defaultModel"],
      });
    }
  });

export const revealProviderCredentialBodySchema = z.object({
  confirmed: z.literal(true),
});

export const deleteProviderCredentialQuerySchema = z.object({
  provider: llmProviderSchema,
});

export const providerCredentialSummarySchema = z.object({
  organizationId: z.string(),
  provider: llmProviderSchema,
  defaultModel: z.string(),
  maskedApiKeySuffix: z.string(),
  lastValidatedAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const providerCredentialResponseSchema = z.object({
  providerCredentials: z.array(providerCredentialSummarySchema),
  providerCredential: providerCredentialSummarySchema.nullable(),
});

export const revealedProviderCredentialResponseSchema = z.object({
  providerCredential: z.object({
    summary: providerCredentialSummarySchema,
    apiKey: z.string(),
  }),
});

export const providerCredentialDefaults = Object.fromEntries(
  Object.entries(defaultModelByProvider).map(([provider, model]) => [provider, model]),
);

export type DeleteProviderCredentialQuery = z.infer<typeof deleteProviderCredentialQuerySchema>;
export type UpdateProviderCredentialBody = z.infer<typeof updateProviderCredentialBodySchema>;
export type RevealProviderCredentialBody = z.infer<typeof revealProviderCredentialBodySchema>;
export type ProviderCredentialSummary = z.infer<typeof providerCredentialSummarySchema>;
export type ProviderCredentialResponse = z.infer<typeof providerCredentialResponseSchema>;
export type RevealedProviderCredentialResponse = z.infer<
  typeof revealedProviderCredentialResponseSchema
>;
