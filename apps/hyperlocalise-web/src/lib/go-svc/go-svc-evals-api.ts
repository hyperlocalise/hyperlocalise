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
import type {
  BlindChoice,
  BlindPair,
  EvalBatch,
  EvalCosts,
  EvalJudgeCheck,
  EvalRun,
  EvalStringFilter,
  EvalStringResult,
  EvalTestSet,
  EvalVersion,
  NewEvalVersion,
} from "@/packages/ai/comparing-versions/eval";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** The versions and test sets that the runs of an answer are about. */
export type EvalRunParts = { versions: EvalVersion[]; testSets: EvalTestSet[] };

/** Evals: two versions of the AI translation, compared on approved strings. */
export class GoSvcEvalsApi {
  constructor(private readonly request: GoSvcRequest) {}

  listTestSets(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ testSets: EvalTestSet[] }>(
      orgPath(organizationSlug, "evals", "test-sets"),
      options,
    );
  }

  createTestSet(
    organizationSlug: string,
    body: { projectId: string; name: string; targetLocale: string; size: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ testSet: EvalTestSet }>(
      orgPath(organizationSlug, "evals", "test-sets"),
      { method: "POST", body, ...options },
    );
  }

  listVersions(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ versions: EvalVersion[] }>(
      orgPath(organizationSlug, "evals", "versions"),
      options,
    );
  }

  createVersion(
    organizationSlug: string,
    version: NewEvalVersion,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ version: EvalVersion }>(
      orgPath(organizationSlug, "evals", "versions"),
      // An empty prompt stands for the one that file translation uses.
      { method: "POST", body: { ...version, basePrompt: version.basePrompt ?? "" }, ...options },
    );
  }

  listRuns(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<
      // By the ID of the run.
      { runs: EvalRun[]; judgeChecks?: Record<string, EvalJudgeCheck> } & EvalRunParts
    >(orgPath(organizationSlug, "evals", "runs"), options);
  }

  startRun(
    organizationSlug: string,
    body: { testSetId: string; baselineVersionId: string; candidateVersionId: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ run: EvalRun }>(orgPath(organizationSlug, "evals", "runs"), {
      method: "POST",
      body,
      ...options,
    });
  }

  /** Starts an eval for each language. Those over the limit wait for their turn. */
  startBatch(
    organizationSlug: string,
    body: {
      projectId: string;
      size: number;
      languages: { targetLocale: string; name: string }[];
      baselineVersionId: string;
      candidateVersionId: string;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ batch: EvalBatch }>(orgPath(organizationSlug, "evals", "batches"), {
      method: "POST",
      body,
      ...options,
    });
  }

  getBatch(organizationSlug: string, batchId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<
      {
        batch: EvalBatch;
        runs: EvalRun[];
        judgeChecks: Record<string, EvalJudgeCheck>;
      } & EvalRunParts
    >(orgPath(organizationSlug, "evals", "batches", batchId), options);
  }

  cancelBatch(organizationSlug: string, batchId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "evals", "batches", batchId, "cancel"), {
      method: "POST",
      ...options,
    });
  }

  getRun(organizationSlug: string, runId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<
      { run: EvalRun; judgeCheck: EvalJudgeCheck; costs?: EvalCosts | null } & EvalRunParts
    >(orgPath(organizationSlug, "evals", "runs", runId), options);
  }

  cancelRun(organizationSlug: string, runId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ run: EvalRun }>(
      orgPath(organizationSlug, "evals", "runs", runId, "cancel"),
      { method: "POST", ...options },
    );
  }

  listResults(
    organizationSlug: string,
    runId: string,
    { winner, offset }: { winner: EvalStringFilter; offset: number },
    options: GoSvcRequestOptions = {},
  ) {
    const query = { offset, winner: winner === "all" ? undefined : winner };
    return this.request.json<{ results: EvalStringResult[]; nextOffset: number | null }>(
      orgPath(organizationSlug, "evals", "runs", runId, "results"),
      { query, ...options },
    );
  }

  /** A CSV file with every string. */
  exportRun(organizationSlug: string, runId: string, options: GoSvcRequestOptions = {}) {
    return this.request.download(
      orgPath(organizationSlug, "evals", "runs", runId, "export"),
      options,
    );
  }

  /** For everyone who can approve these translations. Up to 20 strings that this person hasn't compared yet. */
  listBlindPairs(organizationSlug: string, runId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ pairs: BlindPair[]; sourceLocale: string; targetLocale: string }>(
      orgPath(organizationSlug, "evals", "runs", runId, "blind-pairs"),
      options,
    );
  }

  saveChoice(
    organizationSlug: string,
    runId: string,
    stringId: string,
    choice: BlindChoice,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "evals", "runs", runId, "choices", stringId),
      { method: "PUT", body: { choice }, ...options },
    );
  }
}
