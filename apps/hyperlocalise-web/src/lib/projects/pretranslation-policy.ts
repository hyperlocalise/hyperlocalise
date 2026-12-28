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

/** The lowest memory match score a project may reuse; Reports' lowest match band starts here. */
export const MIN_PRETRANSLATION_MEMORY_THRESHOLD = 50;
/** Reuses exact matches only, and is the default. */
export const MAX_PRETRANSLATION_MEMORY_THRESHOLD = 100;

/**
 * How a translation job fills strings before the model runs. Mirrors `nativeproject.Pretranslation`
 * (Go), which go-svc and the public API read and write.
 */
export type PretranslationPolicy = {
  /** The lowest memory match score reused, 50 to 100. */
  memoryThreshold: number;
  /** Exact (100%) memory matches are saved as approved instead of needing review. */
  confirmExactMatches: boolean;
  /** Confirmed exact matches are also locked, so they skip post-editing. */
  lockExactMatches: boolean;
  /** The model translates the strings the memory did not fill; off, they stay empty for people. */
  aiFill: boolean;
  /**
   * A string whose answer still breaks a glossary term after its retry is left empty for people.
   * Off, the answer is saved for review, since a correctly inflected term reads as missing.
   */
  strictTerminology: boolean;
  /** The model sees approved translations of similar strings from the project's memories. */
  memoryExamples: boolean;
};

/** How jobs behaved before the settings existed: exact matches for review, the model for the rest. */
export const DEFAULT_PRETRANSLATION_POLICY: PretranslationPolicy = {
  memoryThreshold: MAX_PRETRANSLATION_MEMORY_THRESHOLD,
  confirmExactMatches: false,
  lockExactMatches: false,
  aiFill: true,
  strictTerminology: false,
  memoryExamples: false,
};

const memoryThresholdSchema = z
  .number()
  .int()
  .min(MIN_PRETRANSLATION_MEMORY_THRESHOLD)
  .max(MAX_PRETRANSLATION_MEMORY_THRESHOLD);

/** A job's overrides of its project's settings; the fields left out come from the project. */
export const pretranslationOverrideSchema = z
  .object({
    memoryThreshold: memoryThresholdSchema.optional(),
    confirmExactMatches: z.boolean().optional(),
    lockExactMatches: z.boolean().optional(),
    aiFill: z.boolean().optional(),
    strictTerminology: z.boolean().optional(),
    memoryExamples: z.boolean().optional(),
  })
  .strict();
export type PretranslationOverride = z.infer<typeof pretranslationOverrideSchema>;

/**
 * The project's settings with a job's overrides on top. Locking needs confirmation, so a job that
 * turns confirmation off does not lock either, and nothing is locked without being confirmed.
 *
 * A job that ignores translation memory asks for the model to translate, so the project's AI fill
 * setting does not hold its strings for people; only the job's own override does.
 */
export function resolvePretranslationPolicy(
  project: PretranslationPolicy,
  override?: PretranslationOverride | null,
  { ignoreTranslationMemory = false }: { ignoreTranslationMemory?: boolean } = {},
): PretranslationPolicy {
  const merged = {
    ...project,
    ...(ignoreTranslationMemory ? { aiFill: true } : {}),
    ...stripUndefined(override ?? {}),
  };
  return { ...merged, lockExactMatches: merged.confirmExactMatches && merged.lockExactMatches };
}

/**
 * Whether a job's overrides turn on saving exact memory matches as approved, or locking them. That
 * skips review, so only people who may change the project's settings may ask for it.
 */
export function overrideApprovesExactMatches(override?: PretranslationOverride | null): boolean {
  return override?.confirmExactMatches === true || override?.lockExactMatches === true;
}

function stripUndefined(value: PretranslationOverride): Partial<PretranslationPolicy> {
  return Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as Partial<PretranslationPolicy>;
}

/** The thresholds the settings offer, highest first. */
export const PRETRANSLATION_MEMORY_THRESHOLD_OPTIONS = [
  100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50,
] as const;
