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
import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_PRETRANSLATION_POLICY,
  overrideApprovesExactMatches,
  pretranslationOverrideSchema,
  resolvePretranslationPolicy,
} from "./pretranslation-policy";

describe("resolvePretranslationPolicy", () => {
  it("keeps the project's settings when the job overrides nothing", () => {
    const project = {
      memoryThreshold: 80,
      confirmExactMatches: true,
      lockExactMatches: true,
      aiFill: false,
      strictTerminology: true,
      memoryExamples: true,
    };
    expect(resolvePretranslationPolicy(project)).toEqual(project);
  });

  it("applies the job's overrides over the project's settings", () => {
    expect(
      resolvePretranslationPolicy(DEFAULT_PRETRANSLATION_POLICY, {
        memoryThreshold: 75,
        aiFill: false,
        strictTerminology: true,
        memoryExamples: true,
      }),
    ).toEqual({
      memoryThreshold: 75,
      confirmExactMatches: false,
      lockExactMatches: false,
      aiFill: false,
      strictTerminology: true,
      memoryExamples: true,
    });
  });

  it("does not lock when the job turns confirmation off", () => {
    expect(
      resolvePretranslationPolicy(
        { ...DEFAULT_PRETRANSLATION_POLICY, confirmExactMatches: true, lockExactMatches: true },
        { confirmExactMatches: false },
      ),
    ).toMatchObject({ confirmExactMatches: false, lockExactMatches: false });
  });

  it("has the model translate for a job that ignores translation memory", () => {
    const project = {
      ...DEFAULT_PRETRANSLATION_POLICY,
      aiFill: false,
      strictTerminology: true,
    };
    expect(
      resolvePretranslationPolicy(project, undefined, { ignoreTranslationMemory: true }),
    ).toEqual({ ...project, aiFill: true });
    expect(
      resolvePretranslationPolicy(project, { aiFill: false }, { ignoreTranslationMemory: true }),
    ).toEqual(project);
  });

  it("never locks what it does not confirm", () => {
    expect(
      resolvePretranslationPolicy(DEFAULT_PRETRANSLATION_POLICY, { lockExactMatches: true }),
    ).toMatchObject({ confirmExactMatches: false, lockExactMatches: false });
  });
});

describe("pretranslationOverrideSchema", () => {
  it("accepts thresholds from 50 to 100", () => {
    expect(pretranslationOverrideSchema.safeParse({ memoryThreshold: 50 }).success).toBe(true);
    expect(pretranslationOverrideSchema.safeParse({ memoryThreshold: 100 }).success).toBe(true);
    expect(pretranslationOverrideSchema.safeParse({ memoryThreshold: 49 }).success).toBe(false);
    expect(pretranslationOverrideSchema.safeParse({ memoryThreshold: 101 }).success).toBe(false);
  });

  it("refuses unknown fields", () => {
    expect(pretranslationOverrideSchema.safeParse({ threshold: 90 }).success).toBe(false);
  });
});

describe("overrideApprovesExactMatches", () => {
  it("is true when a job turns on confirming or locking exact matches", () => {
    expect(overrideApprovesExactMatches({ confirmExactMatches: true })).toBe(true);
    expect(overrideApprovesExactMatches({ lockExactMatches: true })).toBe(true);
  });

  it("is false when a job leaves them alone or turns them off", () => {
    expect(overrideApprovesExactMatches(undefined)).toBe(false);
    expect(overrideApprovesExactMatches({ memoryThreshold: 90, aiFill: false })).toBe(false);
    expect(
      overrideApprovesExactMatches({ confirmExactMatches: false, lockExactMatches: false }),
    ).toBe(false);
  });
});
