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
import { generateText, Output, type LanguageModel } from "ai";
import { z } from "zod";

import {
  credentialSourceForLanguageModel,
  extractAiSdkTokenUsage,
  trackMeterOnlyAiCall,
} from "@/lib/billing/agent-runtime-usage";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import type { ResolvedAgentLanguageModel } from "@/lib/providers/language-model";
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";
import type { EmailAgentIntentKind } from "./types";

const emailRequestIntentSchema = z.object({
  kind: z.enum(["translate", "check", "keyword_research", "unknown"]),
  sourceLocale: z.string().trim().nullable(),
  targetLocale: z.string().trim().nullable(),
  instructions: z.string().trim().nullable(),
  confidence: z.number().min(0).max(1),
  missingFields: z.array(z.enum(["sourceLocale", "targetLocale"])),
});

export type EmailRequestIntent = z.infer<typeof emailRequestIntentSchema>;

type CreateEmailRequestInterpreterOptions = {
  model: LanguageModel;
  /** Called with the model's token usage once it has answered. */
  onUsage?: (usage: unknown) => Promise<void>;
};

const maxEmailIntentSubjectChars = 500;
const maxEmailIntentBodyChars = 12_000;
const maxEmailIntentOutputTokens = 1_000;

function truncateForIntent(value: string, maxChars: number) {
  if (value.length <= maxChars) {
    return value;
  }
  return `${value.slice(0, maxChars)}\n[truncated]`;
}

export function normalizeLocale(locale: string | null) {
  const value = locale?.trim().replaceAll("_", "-");
  if (!value) {
    return null;
  }

  try {
    return new Intl.Locale(value).toString();
  } catch {
    return value.toLowerCase();
  }
}

function normalizeInstructions(instructions: string | null) {
  const value = instructions?.trim();
  return value ? value : null;
}

function normalizeEmailRequestIntent(intent: EmailRequestIntent): EmailRequestIntent {
  const sourceLocale = normalizeLocale(intent.sourceLocale);
  const targetLocale = normalizeLocale(intent.targetLocale);
  const missingFields = new Set(intent.missingFields);

  if (!sourceLocale) {
    missingFields.add("sourceLocale");
  } else {
    missingFields.delete("sourceLocale");
  }

  if (!targetLocale) {
    missingFields.add("targetLocale");
  } else {
    missingFields.delete("targetLocale");
  }

  return {
    kind: (intent.kind ?? "translate") as EmailAgentIntentKind,
    sourceLocale,
    targetLocale,
    instructions: normalizeInstructions(intent.instructions),
    confidence: intent.confidence,
    missingFields: [...missingFields] as EmailRequestIntent["missingFields"],
  };
}

function buildIntentPrompt(input: { subject: string; text: string }) {
  return [
    "Classify the user's email-agent request and extract the actionable fields.",
    'Set kind to "translate" when the user asks to translate or localize files/images.',
    'Set kind to "check" when the user asks to validate, review, inspect, QA, or find localization issues.',
    'Set kind to "keyword_research" when the user asks for localized keyword, SEO keyword, search demand, or market query research.',
    'Set kind to "unknown" when the request is not a localization-agent task.',
    "For translate/localize requests, return the source locale and target locale as BCP 47 locale tags when they are present.",
    "Infer common language names and regions, such as English to en, Vietnamese to vi, Brazilian Portuguese to pt-BR, and French Canada to fr-CA.",
    'Treat phrases like "from English into Vietnamese", "from English to Vietnamese", and "English to Vietnamese" as explicit source and target locales.',
    "Only set a locale when the email clearly asks for it. Do not guess from the sender, attachment name, or signature.",
    "Put translation preferences in instructions, such as tone, formality, audience, terminology, or style constraints.",
    "Do not include attachment handling, greetings, or unrelated email text in instructions.",
    "",
    `Subject: ${truncateForIntent(input.subject, maxEmailIntentSubjectChars) || "(none)"}`,
    "",
    "Body:",
    truncateForIntent(input.text, maxEmailIntentBodyChars) || "(none)",
  ].join("\n");
}

export function createEmailRequestInterpreter({
  model,
  onUsage,
}: CreateEmailRequestInterpreterOptions) {
  return async (input: { subject: string; text: string }) => {
    const { output, usage } = await generateText({
      model,
      output: Output.object({
        schema: emailRequestIntentSchema,
      }),
      instructions:
        "You are a precise email intake parser for a localization agent. Return only structured data.",
      prompt: buildIntentPrompt(input),
      temperature: 0,
      maxOutputTokens: maxEmailIntentOutputTokens,
    });

    await onUsage?.(usage);
    return normalizeEmailRequestIntent(output);
  };
}

function buildClarificationPrompt(input: { text: string }) {
  return [
    "The user is replying to a request for missing translation locale information.",
    "Extract any source locale and target locale they mention.",
    'Keep kind as "translate" for clarification replies unless the user clearly changes the task.',
    "Return the locales as BCP 47 locale tags when they are present.",
    "Infer common language names and regions, such as English to en, Vietnamese to vi-VN, Brazilian Portuguese to pt-BR, and French Canada to fr-CA.",
    "If the user only mentions one language, assume it is the target locale unless they explicitly label it as source.",
    "Put translation preferences in instructions, such as tone, formality, audience, terminology, or style constraints.",
    "",
    "User reply:",
    truncateForIntent(input.text, maxEmailIntentBodyChars) || "(none)",
  ].join("\n");
}

export function createClarificationInterpreter({
  model,
  onUsage,
}: CreateEmailRequestInterpreterOptions) {
  return async (input: { text: string }) => {
    const { output, usage } = await generateText({
      model,
      output: Output.object({
        schema: emailRequestIntentSchema,
      }),
      instructions:
        "You are a precise email intake parser for a localization agent. This is a clarification reply. Return only structured data.",
      prompt: buildClarificationPrompt(input),
      temperature: 0,
      maxOutputTokens: maxEmailIntentOutputTokens,
    });

    await onUsage?.(usage);
    return normalizeEmailRequestIntent(output);
  };
}

/** A translate request with no locales, so the sender is asked for the target locale. */
const unreadEmailRequestIntent: EmailRequestIntent = {
  kind: "translate",
  sourceLocale: null,
  targetLocale: null,
  instructions: null,
  confidence: 0,
  missingFields: ["targetLocale"],
};

const logger = createLogger("email-intent");

/**
 * Reads the request with the workspace's model. When the workspace's own key cannot be
 * loaded or its model fails, the sender is asked for the target locale; failures on
 * Hyperlocalise's model still throw, as before own keys were used here.
 */
async function interpretWithWorkspaceModel(
  organizationId: string,
  interpret: (options: CreateEmailRequestInterpreterOptions) => Promise<EmailRequestIntent>,
): Promise<EmailRequestIntent> {
  let languageModel: ResolvedAgentLanguageModel;
  try {
    languageModel = await resolveHyperlocaliseAgentLanguageModel({
      organizationId,
      projectId: null,
    });
  } catch (error) {
    logger.warn({ err: serializeErrorForLog(error) }, "workspace model could not be loaded");
    return unreadEmailRequestIntent;
  }

  try {
    return await interpret({
      model: languageModel.model,
      onUsage: (usage) =>
        trackMeterOnlyAiCall({
          organizationId,
          source: "email_request_reading",
          lineItemId: "ai.chat.tokens",
          tokenUsage: extractAiSdkTokenUsage(usage),
          modelId: languageModel.modelId,
          credentialSource: credentialSourceForLanguageModel(languageModel),
        }),
    });
  } catch (error) {
    if (languageModel.source === "gateway") {
      throw error;
    }
    logger.warn(
      { err: serializeErrorForLog(error), source: languageModel.source },
      "workspace model could not read the email request",
    );
    return unreadEmailRequestIntent;
  }
}

export async function interpretEmailRequest(input: {
  subject: string;
  text: string;
  organizationId: string;
}): Promise<EmailRequestIntent> {
  return interpretWithWorkspaceModel(input.organizationId, (options) =>
    createEmailRequestInterpreter(options)({ subject: input.subject, text: input.text }),
  );
}

export async function interpretClarificationReply(input: {
  text: string;
  organizationId: string;
}): Promise<EmailRequestIntent> {
  return interpretWithWorkspaceModel(input.organizationId, (options) =>
    createClarificationInterpreter(options)({ text: input.text }),
  );
}
