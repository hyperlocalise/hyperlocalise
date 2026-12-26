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
import { hyperlocaliseManagedGatewayModelId } from "@/lib/providers/language-model";
import { qaCheckLevelForLocale, type QaCheckSetting } from "@/packages/qa/setting-checks/qa-policy";

import {
  findGrammarMistakes,
  GRAMMAR_CHECK_VERSION,
  isGrammarCheckable,
  repeatsSpelling,
  type GrammarGenerate,
  type GrammarMistake,
} from "./grammar-check";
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
 * Runs the `grammar` check on one page of translations. It runs on our own small model whatever
 * model the workspace chose, and asks only about strings that changed since the last answer.
 */
export async function checkGrammarPage(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  sourceLocale: string;
  setting: QaCheckSetting;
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
    if (
      previous?.sourceHash === row.sourceHash &&
      previous.targetHash === row.targetHash &&
      previous.checkVersion === GRAMMAR_CHECK_VERSION
    ) {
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
        lineItemId: "ai.translate.tokens",
        tokenUsage: result.tokenUsage,
        modelId: hyperlocaliseManagedGatewayModelId,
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
          checkVersion: GRAMMAR_CHECK_VERSION,
        });
      }
      // Saved before the page is committed, so a retried step does not pay for them again.
      await saveAnswers(answers);
    } else {
      logger.warn(
        { runId: input.runId, projectId: input.projectId, code: allowed.error.code },
        "translation qa scan skipped the grammar check",
      );
    }
  }

  const findings: GrammarPageResult["findings"] = [];
  const reported: GrammarPageResult["mistakes"] = new Map();
  for (const row of rows) {
    const misspelled = misspelledByTranslation.get(row.translationId) ?? new Set();
    const mistakes = (answered.get(row.translationId) ?? []).filter(
      (mistake) => !repeatsSpelling(mistake, misspelled),
    );
    reported.set(row.translationId, mistakes);
    for (const mistake of mistakes) {
      findings.push({
        runId: input.runId,
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyId: row.translationKeyId,
        translationId: row.translationId,
        sourcePath: row.sourcePath,
        key: row.key,
        targetLocale: row.targetLocale,
        checkType: "grammar",
        severity: qaCheckLevelForLocale(input.setting, row.targetLocale).severity,
        category: "qa",
        message: `${mistake.explanation} Suggestion: ${mistake.suggestion}`,
        relatedTokens: [mistake.text, mistake.suggestion],
        sourceText: row.sourceText,
        targetText: row.targetText,
        ruleVersion: QA_CHECK_VERSION,
        origin: "ai",
        mqmDimension: "linguistic_conventions",
        mqmSubcategory: "grammar",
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

async function saveAnswers(answers: GrammarAnswer[]) {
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

/** The words that this run's spelling check flagged in each translation, in lower case. */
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
