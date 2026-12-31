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
import { and, eq, sql } from "drizzle-orm";

import { trackAiCallTokenUsage } from "@/lib/billing/agent-runtime-usage";
import { ensureAiFeaturesAllowed, type AiFeaturesError } from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { hyperlocaliseProofreadingModelId } from "@/lib/providers/managed-model-ids";

import {
  findGrammarMistakes,
  grammarCheckVersion,
  isGrammarCheckable,
  type GrammarGenerate,
} from "./grammar-check";
import type { GrammarMistake } from "./grammar-mistake";
import { answersGrammarOf, saveGrammarAnswers } from "./grammar-page";

/** A person waits for this answer, and the next change to the text asks again. */
const LIVE_GRAMMAR_CHECK_TIMEOUT_MS = 20_000;

/**
 * Runs the `grammar` check on the text someone has open in the editor. When it is the saved
 * translation, the answer is shared with QA scans: one that either has already is not paid for again.
 */
export async function checkLiveGrammar(
  input: {
    organizationId: string;
    projectId: string;
    translationKeyId: string | null;
    sourceLocale: string;
    targetLocale: string;
    sourceText: string;
    targetText: string;
    signal?: AbortSignal;
  },
  options: { generate?: GrammarGenerate; defer?: (task: () => Promise<unknown>) => void } = {},
): Promise<Result<GrammarMistake[], AiFeaturesError | { code: "grammar_check_failed" }>> {
  if (!isGrammarCheckable(input)) return ok([]);

  const saved = input.translationKeyId
    ? await loadSavedTranslation({ ...input, translationKeyId: input.translationKeyId })
    : null;
  if (saved?.answer && answersGrammarOf(saved.answer, { ...saved, ...input })) {
    return ok(saved.answer.mistakes);
  }

  const allowed = await ensureAiFeaturesAllowed({
    organizationId: input.organizationId,
    projectId: input.projectId,
    modelSource: "managed",
  });
  if (!allowed.ok) return err(allowed.error);

  const timeout = AbortSignal.timeout(LIVE_GRAMMAR_CHECK_TIMEOUT_MS);
  const id = "open";
  const result = await findGrammarMistakes(
    {
      sourceLocale: input.sourceLocale,
      segments: [
        {
          id,
          targetLocale: input.targetLocale,
          sourceText: input.sourceText,
          targetText: input.targetText,
        },
      ],
    },
    {
      generate: options.generate,
      abortSignal: input.signal ? AbortSignal.any([input.signal, timeout]) : timeout,
    },
  );
  await trackAiCallTokenUsage(
    {
      organizationId: input.organizationId,
      source: "content_editor_grammar",
      lineItemId: "ai.check.tokens",
      tokenUsage: result.tokenUsage,
      modelId: hyperlocaliseProofreadingModelId,
      credentialSource: "gateway",
      projectId: input.projectId,
    },
    { defer: options.defer },
  );
  const mistakes = result.mistakes.get(id);
  if (!mistakes) return err({ code: "grammar_check_failed" });

  if (saved) {
    await saveGrammarAnswers([
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationId: saved.translationId,
        mistakes,
        sourceHash: saved.sourceHash,
        targetHash: saved.targetHash,
        checkVersion: grammarCheckVersion(input.targetLocale),
      },
    ]);
  }
  return ok(mistakes);
}

/** The string's saved translation with its last answer, when it is exactly the text to check. */
async function loadSavedTranslation(input: {
  organizationId: string;
  projectId: string;
  translationKeyId: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
}) {
  const translations = schema.projectTranslations;
  const keys = schema.projectTranslationKeys;
  const [saved] = await db
    .select({
      translationId: translations.id,
      sourceHash: sql<string>`md5(${keys.sourceText})`,
      targetHash: sql<string>`md5(${translations.text})`,
      answer: schema.translationGrammarChecks,
    })
    .from(translations)
    .innerJoin(keys, eq(translations.translationKeyId, keys.id))
    .leftJoin(
      schema.translationGrammarChecks,
      eq(schema.translationGrammarChecks.translationId, translations.id),
    )
    .where(
      and(
        eq(translations.organizationId, input.organizationId),
        eq(translations.projectId, input.projectId),
        eq(translations.translationKeyId, input.translationKeyId),
        eq(translations.targetLocale, input.targetLocale),
        eq(translations.text, input.targetText),
        eq(keys.sourceText, input.sourceText),
      ),
    )
    .limit(1);
  return saved ?? null;
}
