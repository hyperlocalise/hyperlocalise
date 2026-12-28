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
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { experimentalDecide, geminiDecisionModelId } from "@/lib/ai/decide";
import { addAiTokenUsage } from "@/lib/billing/agent-runtime-usage";
import type { AiTokenUsage } from "@/lib/billing/usage-control";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";

import type { QeDecide, QeVisualContext } from "./quality-decision";
import { isQaDomain, type QaDomain } from "@/packages/qa/setting-checks/quality-domains";
import {
  estimateQualityClassifyThenExplain,
  type QePipelineSegment,
} from "./quality-estimate-pipeline";
import {
  estimateQualityBatch,
  planQualityEstimateBatches,
  QE_CONCURRENCY,
  type QeEstimate,
} from "./quality-estimation";

/**
 * HL-960 benchmark: the classify-then-explain estimator against the language-model-only one, on
 * a labelled set with human MQM annotations. Not part of `vp test`; run with
 *
 *   QE_EVAL_DATASET=/path/to/labelled.jsonl vp run test:eval src/lib/qa/quality-estimation.eval.ts
 *
 * Each JSONL line: { id, sourceLocale, targetLocale, domain?, source, translation, humanScore
 * (0–100 MQM score), humanMaxSeverity ("none" | "minor" | "major" | "critical"), screenshot?
 * (an image path, relative to the dataset) }. The report is written next to the dataset.
 *
 * Prices per 1M tokens default to AI Gateway list prices and can be overridden with
 * QE_EVAL_PRICE_<LUNA_IN|LUNA_OUT|JEV_IN|GEMINI_IN|GEMINI_OUT>.
 */

type LabelledSegment = {
  id: string;
  sourceLocale: string;
  targetLocale: string;
  domain?: string;
  source: string;
  translation: string;
  humanScore: number;
  humanMaxSeverity: "none" | "minor" | "major" | "critical";
  screenshot?: string;
};

type Variant = {
  name: string;
  estimates: Map<string, QeEstimate>;
  usage: Map<string, AiTokenUsage>;
  wallMs: number;
};

const datasetPath = process.env.QE_EVAL_DATASET;
const THRESHOLD = Number(process.env.QE_EVAL_THRESHOLD ?? 70);
const LUNA = "openai/gpt-6-luna";

function price(name: string, fallback: number) {
  const value = Number(process.env[`QE_EVAL_PRICE_${name}`]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const PRICES: Record<string, { input: number; output: number }> = {
  [LUNA]: { input: price("LUNA_IN", 0.1), output: price("LUNA_OUT", 0.5) },
  "typesafe-ai/jev": { input: price("JEV_IN", 0.042), output: 0 },
  [geminiDecisionModelId]: { input: price("GEMINI_IN", 0), output: price("GEMINI_OUT", 0) },
};

function costUsd(usage: Map<string, AiTokenUsage>) {
  let total = 0;
  for (const [model, tokens] of usage) {
    const rate = PRICES[model] ?? { input: 0, output: 0 };
    total += (tokens.inputTokens * rate.input + tokens.outputTokens * rate.output) / 1_000_000;
  }
  return total;
}

function pearson(xs: number[], ys: number[]) {
  const n = xs.length;
  if (n < 2) return Number.NaN;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i += 1) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    dx += (xs[i]! - mx) ** 2;
    dy += (ys[i]! - my) ** 2;
  }
  return num / Math.sqrt(dx * dy);
}

function ranks(values: number[]) {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const result = Array.from<number>({ length: values.length });
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]!.value === order[i]!.value) j += 1;
    for (let k = i; k <= j; k += 1) result[order[k]!.index] = (i + j) / 2;
    i = j + 1;
  }
  return result;
}

const isMajorOrAbove = (severity: string) => severity === "major" || severity === "critical";

function metrics(variant: Variant, labelled: readonly LabelledSegment[]) {
  const scored = labelled.filter((segment) => variant.estimates.has(segment.id));
  const human = scored.map((segment) => segment.humanScore);
  const model = scored.map((segment) => variant.estimates.get(segment.id)!.score);
  const positives = scored.filter((segment) => isMajorOrAbove(segment.humanMaxSeverity));
  const flagged = (segment: LabelledSegment) =>
    variant.estimates.get(segment.id)!.errors.some((error) => isMajorOrAbove(error.severity));
  const truePositives = positives.filter(flagged).length;
  const predicted = scored.filter(flagged).length;
  const cost = costUsd(variant.usage);
  return {
    variant: variant.name,
    estimated: scored.length,
    of: labelled.length,
    pearson: pearson(human, model),
    spearman: pearson(ranks(human), ranks(model)),
    recallMajorPlus: positives.length ? truePositives / positives.length : Number.NaN,
    precisionMajorPlus: predicted ? truePositives / predicted : Number.NaN,
    costUsdPer1000: labelled.length ? (cost / labelled.length) * 1000 : 0,
    wallSeconds: variant.wallMs / 1000,
  };
}

function groupKey(segment: LabelledSegment) {
  return `${segment.sourceLocale}\u0000${segment.targetLocale}\u0000${segment.domain ?? "general"}`;
}

function groupBy<T>(items: readonly T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const list = groups.get(key(item)) ?? [];
    list.push(item);
    groups.set(key(item), list);
  }
  return groups;
}

function domainOf(segment: LabelledSegment): QaDomain {
  return isQaDomain(segment.domain) ? segment.domain : "general";
}

async function runLunaOnly(labelled: readonly LabelledSegment[]): Promise<Variant> {
  const started = Date.now();
  const estimates = new Map<string, QeEstimate>();
  let usage: AiTokenUsage | null = null;
  const segments = labelled.map((segment) => ({
    ...segment,
    sourceText: segment.source,
    targetText: segment.translation,
  }));
  const groups = groupBy(segments, groupKey);
  const batches = [...groups.values()].flatMap((group) => planQualityEstimateBatches(group));
  await mapWithConcurrency(batches, QE_CONCURRENCY, async (batch) => {
    const first = batch[0]!;
    const result = await estimateQualityBatch(
      {
        sourceLocale: first.sourceLocale,
        targetLocale: first.targetLocale,
        domain: domainOf(first),
        segments: batch,
      },
      { onUsage: (tokens) => (usage = addAiTokenUsage(usage, tokens)) },
    );
    if (isErr(result)) return;
    for (const [id, estimate] of result.value) estimates.set(id, estimate);
  });
  return {
    name: "luna-only",
    estimates,
    usage: new Map(usage ? [[LUNA, usage]] : []),
    wallMs: Date.now() - started,
  };
}

/** A decision call that can force a model, so text-only segments can be tried on Gemini too. */
function decideWith(forceModel: string | null): QeDecide {
  return async (options) => {
    const result = await experimentalDecide({
      ...options,
      model: forceModel ?? options.model,
      maxRetries: 1,
      providerOptions: { gateway: { zeroDataRetention: true } },
    });
    return {
      answers: result.answers as Record<string, unknown>,
      usage: result.usage,
      response: { modelId: result.response.modelId },
    };
  };
}

async function runPipeline(
  name: string,
  labelled: readonly LabelledSegment[],
  options: { forceModel: string | null; visual: Map<string, QeVisualContext> },
): Promise<Variant> {
  const started = Date.now();
  const estimates = new Map<string, QeEstimate>();
  const usage = new Map<string, AiTokenUsage>();
  const groups = groupBy(labelled, groupKey);
  for (const group of groups.values()) {
    const first = group[0]!;
    const segments: QePipelineSegment[] = group.map((segment) => ({
      id: segment.id,
      sourceText: segment.source,
      targetText: segment.translation,
      targetLocale: segment.targetLocale,
      visual: options.visual.get(segment.id) ?? null,
    }));
    const result = await estimateQualityClassifyThenExplain({
      sourceLocale: first.sourceLocale,
      domain: domainOf(first),
      threshold: THRESHOLD,
      segments,
      decide: decideWith(options.forceModel),
    });
    for (const [id, estimate] of result.estimates) estimates.set(id, estimate);
    for (const [model, tokens] of result.decisionUsage) {
      usage.set(model, addAiTokenUsage(usage.get(model), tokens)!);
    }
    if (result.generateUsage) {
      usage.set(LUNA, addAiTokenUsage(usage.get(LUNA), result.generateUsage)!);
    }
  }
  return { name, estimates, usage, wallMs: Date.now() - started };
}

async function loadScreenshots(labelled: readonly LabelledSegment[], baseDir: string) {
  const visual = new Map<string, QeVisualContext>();
  for (const segment of labelled) {
    if (!segment.screenshot) continue;
    const file = path.resolve(baseDir, segment.screenshot);
    const extension = path.extname(file).slice(1).toLowerCase();
    const mediaType = extension === "jpg" ? "image/jpeg" : (`image/${extension}` as const);
    visual.set(segment.id, {
      data: new Uint8Array(await readFile(file)),
      mediaType: mediaType as `image/${string}`,
      screenshotId: file,
      marker: null,
      figmaFrame: null,
    });
  }
  return visual;
}

describe.skipIf(!datasetPath)("quality estimation benchmark (HL-960)", () => {
  it("reports correlation, recall at major and above, cost and wall time", async () => {
    const raw = await readFile(datasetPath!, "utf8");
    const labelled = raw
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as LabelledSegment);
    const baseDir = path.dirname(datasetPath!);
    const visual = await loadScreenshots(labelled, baseDir);
    const withScreenshots = labelled.filter((segment) => visual.has(segment.id));

    const variants = [
      await runLunaOnly(labelled),
      await runPipeline("decisions-jev", labelled, { forceModel: null, visual: new Map() }),
      await runPipeline("decisions-gemini", labelled, {
        forceModel: geminiDecisionModelId,
        visual: new Map(),
      }),
    ];
    const report = {
      threshold: THRESHOLD,
      segments: labelled.length,
      locales: [...new Set(labelled.map((segment) => segment.targetLocale))],
      all: variants.map((variant) => metrics(variant, labelled)),
      // Separate numbers on segments with screenshots: text only against the visual path.
      withScreenshots:
        withScreenshots.length === 0
          ? null
          : [
              metrics(variants[1]!, withScreenshots),
              metrics(
                await runPipeline("decisions-visual", withScreenshots, {
                  forceModel: null,
                  visual,
                }),
                withScreenshots,
              ),
            ],
      usage: Object.fromEntries(
        variants.map((variant) => [variant.name, Object.fromEntries(variant.usage)]),
      ),
    };
    const out = path.join(baseDir, `qe-benchmark-${Date.now()}.json`);
    await writeFile(out, `${JSON.stringify(report, null, 2)}\n`);
    console.table(report.all);
    if (report.withScreenshots) console.table(report.withScreenshots);
    console.log(`Report written to ${out}`);
    expect(report.all[0]!.estimated).toBeGreaterThan(0);
  });
});
