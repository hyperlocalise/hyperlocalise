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
import { and, eq, inArray, sql } from "drizzle-orm";

import { trackAiCallTokenUsage } from "@/lib/billing/agent-runtime-usage";
import { ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { hyperlocaliseProofreadingModelId } from "@/lib/providers/managed-model-ids";
import {
  createUnspacedSpellcheckWordMatcher,
  normalizeSpellcheckLocale,
} from "@/lib/spellcheck-dictionary/accepted-words";
import { loadAcceptedSpellcheckWords } from "@/lib/spellcheck-dictionary/project-accepted-words";
import {
  aiProofreadingFor,
  qaCheckLevelForLocale,
  type QaCheckPolicy,
} from "@/packages/qa/setting-checks/qa-policy";

import {
  findGrammarMistakes,
  grammarCheckVersion,
  isGrammarCheckable,
  repeatsSpelling,
  type GrammarGenerate,
} from "./grammar-check";
import { grammarMistakeMessage, type GrammarMistake } from "./grammar-mistake";
import { QA_CHECK_VERSION } from "./scan-segment-validation";

const logger = createLogger("translation-qa-scan");

type GrammarRow = {
  translationId: string;
  translationKeyId: string;
  targetLocale: string;
  targetText: string;
  key: string;
  sourceText: string;
  sourcePath: string | null;
  sourceHash: string;
  targetHash: string;
};

type GrammarAnswer = typeof schema.translationGrammarChecks.$inferInsert;

type GrammarPageResult = {
  findings: Array<typeof schema.translationQaFindings.$inferInsert>;
  /** Reported mistakes by translation, so the quality estimate does not report them again. */
  mistakes: Map<string, GrammarMistake[]>;
  /** Strings that the model answered in this step. The others had an answer already. */
  askedCount: number;
  /** Some strings got no answer: the model failed, or the workspace has no AI credit left. */
  incomplete: boolean;
};

/**
 * Runs the `grammar` check on one page of translations, and `spelling` in Chinese and Japanese,
 * which the spellchecker skips. One call finds both and the project's settings decide what is
 * reported (`aiProofreadingFor`), so changing them asks about nothing again. It runs on our own small
 * model whatever model the workspace chose, and asks only about strings that changed.
 */
export async function checkGrammarPage(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  sourceLocale: string;
  policy: Pick<QaCheckPolicy, "grammar" | "spelling">;
  rows: readonly GrammarRow[];
  generate?: GrammarGenerate;
}): Promise<GrammarPageResult> {
  const rows = input.rows.filter(isGrammarCheckable);
  if (rows.length === 0) {
    return { findings: [], mistakes: new Map(), askedCount: 0, incomplete: false };
  }
  const translationIds = rows.map((row) => row.translationId);
  const [stored, misspelledByTranslation] = await Promise.all([
    db
      .select()
      .from(schema.translationGrammarChecks)
      .where(inArray(schema.translationGrammarChecks.translationId, translationIds)),
    loadMisspelledWords(input.runId, translationIds),
  ]);
  const storedById = new Map(stored.map((row) => [row.translationId, row]));

  const answered = new Map<string, GrammarMistake[]>();
  const misses: GrammarRow[] = [];
  for (const row of rows) {
    const previous = storedById.get(row.translationId);
    if (previous && answersGrammarOf(previous, row)) {
      answered.set(row.translationId, previous.mistakes);
    } else {
      misses.push(row);
    }
  }

  const answers: GrammarAnswer[] = [];
  if (misses.length > 0) {
    const allowed = await ensureAiFeaturesAllowed({
      organizationId: input.organizationId,
      projectId: input.projectId,
      modelSource: "managed",
    });
    if (allowed.ok) {
      const result = await findGrammarMistakes(
        {
          sourceLocale: input.sourceLocale,
          segments: misses.map((row) => ({ ...row, id: row.translationId })),
        },
        { generate: input.generate },
      );
      await trackAiCallTokenUsage({
        organizationId: input.organizationId,
        source: "translation_qa_grammar",
        lineItemId: "ai.check.tokens",
        tokenUsage: result.tokenUsage,
        modelId: hyperlocaliseProofreadingModelId,
        credentialSource: "gateway",
        projectId: input.projectId,
      });
      for (const row of misses) {
        const mistakes = result.mistakes.get(row.translationId);
        if (!mistakes) continue;
        answered.set(row.translationId, mistakes);
        answers.push({
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationId: row.translationId,
          mistakes,
          sourceHash: row.sourceHash,
          targetHash: row.targetHash,
          checkVersion: grammarCheckVersion(row.targetLocale),
        });
      }
      // Saved before the page is committed, so a retried step does not pay for them again.
      await saveGrammarAnswers(answers);
    } else {
      logger.warn(
        { runId: input.runId, projectId: input.projectId, code: allowed.error.code },
        "translation qa scan skipped the grammar check",
      );
    }
  }

  const hasSpelling = [...answered.values()].flat().some((mistake) => mistake.kind === "spelling");
  const acceptedWords = hasSpelling
    ? await loadAcceptedSpellcheckWords(
        input,
        rows.map((row) => row.targetLocale),
      )
    : new Map();
  const matchers = new Map(
    [...acceptedWords].map(([locale, words]) => [
      locale,
      createUnspacedSpellcheckWordMatcher(words),
    ]),
  );

  const findings: GrammarPageResult["findings"] = [];
  const reported: GrammarPageResult["mistakes"] = new Map();
  for (const row of rows) {
    const misspelled = misspelledByTranslation.get(row.translationId) ?? new Set();
    const mistakes = (answered.get(row.translationId) ?? []).filter(
      (mistake) =>
        !repeatsSpelling(mistake, misspelled) &&
        aiProofreadingFor(input.policy, row.targetLocale)[mistake.kind ?? "grammar"],
    );
    const isAcceptedWord = matchers.get(normalizeSpellcheckLocale(row.targetLocale));
    reported.set(row.translationId, mistakes);
    for (const mistake of mistakes) {
      const checkType = mistake.kind ?? "grammar";
      if (checkType === "spelling" && isAcceptedWord?.(mistake.text, row.targetText)) continue;
      findings.push({
        runId: input.runId,
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyId: row.translationKeyId,
        translationId: row.translationId,
        sourcePath: row.sourcePath,
        key: row.key,
        targetLocale: row.targetLocale,
        checkType,
        severity: qaCheckLevelForLocale(input.policy[checkType], row.targetLocale).severity,
        category: checkType === "spelling" ? "spelling" : "qa",
        message: grammarMistakeMessage(mistake),
        relatedTokens: [mistake.text, mistake.suggestion],
        sourceText: row.sourceText,
        targetText: row.targetText,
        ruleVersion: QA_CHECK_VERSION,
        origin: "ai",
        mqmDimension: "linguistic_conventions",
        mqmSubcategory: checkType,
        spanStart: mistake.spanStart,
        spanEnd: mistake.spanEnd,
      });
    }
  }
  return {
    findings,
    mistakes: reported,
    askedCount: answers.length,
    incomplete: answered.size < rows.length,
  };
}

export async function saveGrammarAnswers(answers: GrammarAnswer[]) {
  if (answers.length === 0) return;
  await db
    .insert(schema.translationGrammarChecks)
    .values(answers)
    .onConflictDoUpdate({
      target: schema.translationGrammarChecks.translationId,
      set: {
        mistakes: sql`excluded.mistakes`,
        sourceHash: sql`excluded.source_hash`,
        targetHash: sql`excluded.target_hash`,
        checkVersion: sql`excluded.check_version`,
        updatedAt: new Date(),
      },
    });
}

/** Whether a stored answer is for this source text and translation, by the rules of today. */
export function answersGrammarOf(
  stored: Pick<GrammarAnswer, "sourceHash" | "targetHash" | "checkVersion">,
  row: Pick<GrammarRow, "sourceHash" | "targetHash" | "targetLocale">,
) {
  return (
    stored.sourceHash === row.sourceHash &&
    stored.targetHash === row.targetHash &&
    stored.checkVersion === grammarCheckVersion(row.targetLocale)
  );
}

/** The words that the spellchecker flagged in each translation in this run, in lower case. */
async function loadMisspelledWords(runId: string, translationIds: string[]) {
  const findings = await db
    .select({
      translationId: schema.translationQaFindings.translationId,
      relatedTokens: schema.translationQaFindings.relatedTokens,
    })
    .from(schema.translationQaFindings)
    .where(
      and(
        eq(schema.translationQaFindings.runId, runId),
        eq(schema.translationQaFindings.checkType, "spelling"),
        eq(schema.translationQaFindings.origin, "automatic"),
        inArray(schema.translationQaFindings.translationId, translationIds),
      ),
    );
  const words = new Map<string, Set<string>>();
  for (const { translationId, relatedTokens } of findings) {
    const word = relatedTokens[0];
    if (!translationId || !word) continue;
    const known = words.get(translationId) ?? new Set();
    words.set(translationId, known.add(word.toLocaleLowerCase()));
  }
  return words;
}
