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
import { randomUUID } from "node:crypto";

import { z } from "zod";

import { defineAgentTool } from "@/agents/_runtime/define-agent-tool";
import { loadSharedSkill } from "@/agents/_runtime/loader";
import type { ToolContext } from "@/lib/agent-contracts/tool-context";
import { trackStringTranslationTokenUsage } from "@/lib/billing/agent-runtime-usage";
import { db } from "@/lib/database/client";
import { billLaraUsage } from "@/lib/translation/lara-string-translation";
import { failureCauseMessage } from "@/lib/job-events/failure-cause";
import { loadOrganizationTranslationGenerator } from "@/lib/translation/generation";
import { assembleStringTranslationContextSnapshot } from "@/lib/translation/context";
import { toolCanAccessProject } from "@/lib/tools/tool-access";

const translateStringInputSchema = z.object({
  projectId: z.string().trim().min(1).optional(),
  sourceText: z.string().min(1),
  targetLocales: z.array(z.string().trim().min(1)).min(1),
  sourceLocale: z.string().trim().min(1).optional(),
  context: z.string().optional(),
  maxLength: z.number().int().positive().optional(),
});

const translateStringOutputSchema = z.object({
  translations: z.array(
    z.object({
      locale: z.string(),
      text: z.string(),
    }),
  ),
  /** Requested languages that have no translation, and why. */
  failures: z.array(z.object({ locale: z.string(), reason: z.string() })).optional(),
});

export type TranslateStringInput = z.infer<typeof translateStringInputSchema>;
export type TranslateStringOutput = z.infer<typeof translateStringOutputSchema>;

export async function executeTranslateString(
  input: TranslateStringInput & { projectId: string },
  organizationId: string,
  /** The model's id for this tool call, so running it again is not charged twice. */
  toolCallId: string = randomUUID(),
): Promise<TranslateStringOutput> {
  const generator = await loadOrganizationTranslationGenerator(input.projectId, organizationId);
  if (!generator.ok) {
    throw new Error(generator.message);
  }

  const bindingContext = [loadSharedSkill("string-translation"), input.context?.trim() || null]
    .filter(Boolean)
    .join("\n\n");

  const jobInput = {
    type: "string" as const,
    sourceText: input.sourceText,
    sourceLocale: input.sourceLocale ?? "en",
    targetLocales: input.targetLocales,
    context: bindingContext || undefined,
    maxLength: input.maxLength,
  };

  const contextSnapshot = await assembleStringTranslationContextSnapshot(input.projectId, jobInput);

  const result = await generator.translateStringJob({
    projectName: generator.project.name,
    projectTranslationContext: generator.project.translationContext,
    jobInput,
    contextSnapshot: contextSnapshot.ok ? contextSnapshot.snapshot : undefined,
    origin: { flow: "string_job", organizationId, projectId: input.projectId },
  });

  await trackStringTranslationTokenUsage({
    organizationId: organizationId,
    source: "chat_translate_string",
    projectId: input.projectId,
    tokenUsage: result.tokenUsage,
    otherModelUsage: result.otherModelUsage,
  });

  await billLaraUsage(db, {
    organizationId,
    workKey: `translate_string:${organizationId}:${toolCallId}`,
    characters: result.laraCharacters,
    projectId: input.projectId,
  });

  const failures = (result.failures ?? []).map(({ locale, cause }) => ({
    locale,
    reason: failureCauseMessage(cause) ?? "The translation failed.",
  }));
  return { translations: result.translations, ...(failures.length > 0 ? { failures } : {}) };
}

export function createTranslateStringTool(ctx: ToolContext) {
  return defineAgentTool({
    description:
      "Translate source text into one or more target locales using project translation context, glossary, and translation memory.",
    inputSchema: translateStringInputSchema,
    outputSchema: translateStringOutputSchema,
    execute: async (input, options) => {
      const projectId = input.projectId ?? ctx.projectId;
      if (!projectId) {
        throw new Error("translate_string requires projectId in tool input or agent context.");
      }

      if (!(await toolCanAccessProject(ctx, projectId))) {
        throw new Error("Project not found or not accessible.");
      }

      return executeTranslateString(
        { ...input, projectId },
        ctx.organizationId,
        options?.toolCallId,
      );
    },
  });
}
