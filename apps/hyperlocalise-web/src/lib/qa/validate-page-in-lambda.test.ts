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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { err, ok } from "@/lib/primitives/result/results";

import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";
import type { QaPageSegment } from "./qa-validate-report";

const { invokeLambda } = vi.hoisted(() => ({ invokeLambda: vi.fn() }));

vi.mock("@/lib/aws/invoke-lambda", () => ({ invokeLambda }));

import {
  planQaValidateRequests,
  QA_VALIDATE_REQUEST_BYTES,
  validateQaPageInLambda,
} from "./validate-page-in-lambda";

type SentRequest = {
  segments: QaPageSegment[];
  policy: {
    checks: Record<string, unknown>;
    glossaryTerms: { targetLocale: string }[];
    acceptedWordsByLocale: Record<string, string[]>;
    caseSensitiveWordsByLocale: Record<string, string[]>;
  };
};

function segment(id: string, targetLocale: string, targetText = "Bonjour"): QaPageSegment {
  return { id, sourceText: "Hello", targetText, sourcePath: "en.json", targetLocale, maxLength: 0 };
}

function term(targetLocale: string, sourceTerm = "Save") {
  return {
    sourceTerm,
    targetTerm: "Enregistrer",
    targetLocale,
    forbidden: false,
    caseSensitive: false,
  };
}

const words = (...accepted: string[]) => ({ words: accepted, caseSensitiveWords: [] });

const page = {
  functionName: "qa-validate",
  policy: DEFAULT_QA_POLICY,
  glossaryTerms: [term("fr-FR"), term("de-DE")],
  acceptedWordsByLocale: {
    "fr-fr": { words: ["AuthKit", "iPhone"], caseSensitiveWords: ["iPhone"] },
    "de-de": words("AuthKit"),
  },
  segments: [segment("0", "fr-FR"), segment("1", "de-DE"), segment("2", "fr-FR")],
  logContext: { organizationId: "org_1", projectId: "project_1", runId: "run_1", page: 3 },
};

const sentRequests = () => invokeLambda.mock.calls.map((call) => call[1] as SentRequest);

/** Answers like the Lambda: one result per segment, in order. */
async function answer(_name: string, request: SentRequest) {
  return ok({ results: request.segments.map(({ id }) => ({ id, checks: [] })) });
}

describe("validateQaPageInLambda", () => {
  beforeEach(() => {
    invokeLambda.mockReset();
    invokeLambda.mockImplementation(answer);
  });

  it("sends a page in one request with what the check needs", async () => {
    await expect(validateQaPageInLambda(page)).resolves.toEqual([
      { id: "0", checks: [] },
      { id: "1", checks: [] },
      { id: "2", checks: [] },
    ]);

    expect(invokeLambda).toHaveBeenCalledOnce();
    expect(invokeLambda.mock.calls[0]![0]).toBe("qa-validate");
    const [request] = sentRequests();
    expect(request).toMatchObject({
      schemaVersion: 1,
      organizationId: "org_1",
      projectId: "project_1",
      runId: "run_1",
      page: 3,
      segments: page.segments,
      policy: {
        version: 1,
        glossaryTerms: page.glossaryTerms,
        acceptedWordsByLocale: { "fr-fr": ["AuthKit", "iPhone"], "de-de": ["AuthKit"] },
        caseSensitiveWordsByLocale: { "fr-fr": ["iPhone"] },
      },
    });
    expect(request!.policy.checks.spelling).toEqual({ enabled: true, severity: "warning" });
    expect(request!.policy.checks).not.toHaveProperty("quality_estimate");
    expect(request!.policy.checks).not.toHaveProperty("custom_check");
    expect(request!.policy.checks).not.toHaveProperty("grammar");
    expect(request!.policy.checks).not.toHaveProperty("unedited_match");
  });

  it("halves a request whose response is too large, and keeps the order", async () => {
    invokeLambda.mockImplementation(async (name: string, request: SentRequest) =>
      request.segments.length > 1
        ? err({ code: "lambda_payload_too_large" })
        : answer(name, request),
    );

    const results = await validateQaPageInLambda(page);

    expect(results.map(({ id }) => id)).toEqual(["0", "1", "2"]);
    expect(sentRequests().map(({ segments }) => segments.length)).toEqual([3, 2, 1, 1, 1]);
  });

  it("stops halving a request that never fits", async () => {
    invokeLambda.mockResolvedValue(err({ code: "lambda_out_of_memory" }));
    const segments = Array.from({ length: 100 }, (_, index) => segment(String(index), "fr-FR"));

    await expect(validateQaPageInLambda({ ...page, segments })).rejects.toThrow(
      "The qa-validate Lambda failed: lambda_out_of_memory",
    );
    expect(sentRequests().map((request) => request.segments.length)).toEqual([100, 50, 25, 13]);
  });

  it("fails at once on an error that a smaller request would not avoid", async () => {
    invokeLambda.mockResolvedValue(
      err({ code: "lambda_function_error", functionError: "Unhandled", errorType: "wrapError" }),
    );

    await expect(validateQaPageInLambda(page)).rejects.toThrow(
      "The qa-validate Lambda failed: lambda_function_error (wrapError)",
    );
    expect(invokeLambda).toHaveBeenCalledOnce();
  });

  it.each([
    ["another shape", { matches: [] }],
    ["a missing result", { results: [{ id: "0", checks: [] }] }],
    ["another order", { results: ["1", "0", "2"].map((id) => ({ id, checks: [] })) }],
  ])("refuses a response with %s", async (_name, response) => {
    invokeLambda.mockResolvedValue(ok(response));

    await expect(validateQaPageInLambda(page)).rejects.toThrow("lambda_invalid_response");
  });
});

describe("planQaValidateRequests", () => {
  it("splits a large page by language, each with its own terms and words", () => {
    const long = "x".repeat(400);
    const segments = ["fr-FR", "de-DE", "fr-CA", "ja-JP"].map((locale, index) =>
      segment(String(index), locale, long),
    );

    const plans = planQaValidateRequests(
      {
        segments,
        glossaryTerms: [term("fr"), term("de-DE"), term("fr_CA")],
        acceptedWordsByLocale: { "fr-fr": words("un"), "de-de": words("eins"), fr: words("deux") },
      },
      1_600,
    );

    expect(
      plans.map((plan) => ({
        segments: plan.segments.map(({ targetLocale }) => targetLocale),
        terms: plan.glossaryTerms.map(({ targetLocale }) => targetLocale),
        words: Object.keys(plan.acceptedWordsByLocale),
      })),
    ).toEqual([
      { segments: ["fr-FR", "fr-CA"], terms: ["fr", "fr_CA"], words: ["fr-fr", "fr"] },
      { segments: ["de-DE", "ja-JP"], terms: ["de-DE"], words: ["de-de"] },
    ]);
  });

  it("splits one large language by segments and stays within the limit", () => {
    const segments = Array.from({ length: 2_000 }, (_, index) =>
      segment(String(index), "fr-FR", "é".repeat(3_000)),
    );

    const plans = planQaValidateRequests({
      segments,
      glossaryTerms: [term("fr-FR")],
      acceptedWordsByLocale: {},
    });

    expect(plans.length).toBeGreaterThan(1);
    expect(plans.flatMap((plan) => plan.segments)).toEqual(segments);
    for (const plan of plans) {
      expect(plan.glossaryTerms).toHaveLength(1);
      expect(Buffer.byteLength(JSON.stringify(plan))).toBeLessThanOrEqual(
        QA_VALIDATE_REQUEST_BYTES,
      );
    }
  });

  it("does not send a request per segment when a glossary alone is over the limit", () => {
    const segments = Array.from({ length: 200 }, (_, index) => segment(String(index), "fr-FR"));
    const glossaryTerms = Array.from({ length: 50 }, (_, index) => term("fr-FR", `Term ${index}`));

    const plans = planQaValidateRequests(
      { segments, glossaryTerms, acceptedWordsByLocale: {} },
      1_000,
    );

    expect(plans).toHaveLength(1);
  });

  it("plans nothing for an empty page", () => {
    expect(
      planQaValidateRequests({ segments: [], glossaryTerms: [], acceptedWordsByLocale: {} }),
    ).toEqual([]);
  });
});
