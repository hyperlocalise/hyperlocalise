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
import type { InferResponseType } from "hono/client";
import { http, HttpResponse } from "msw";

import type { JobCostEstimatePart } from "@/api/routes/project/job-cost-estimate.schema";
import type { apiClient } from "@/lib/api-client-instance";

type JobCostEstimate = InferResponseType<
  (typeof apiClient.api.orgs)[":organizationSlug"]["projects"][":projectId"]["job-cost-estimates"]["$post"],
  200
>["estimate"];

/** An answer of the job cost estimate route. */
export function jobCostEstimate(change: Partial<JobCostEstimate> = {}): JobCostEstimate {
  return {
    languages: [
      { locale: "fr-FR", characters: 7_700, words: 1_284, costUsd: 0.62 },
      { locale: "de-DE", characters: 7_700, words: 1_284, costUsd: 0.62 },
      { locale: "ja-JP", characters: 7_700, words: 1_284, costUsd: 0.62 },
    ],
    basis: ["past_jobs"],
    memory: "excluded",
    uncountedFiles: 0,
    amounts: { costUsd: 1.86, leftUsd: 14.3, grantedUsd: 50 },
    credit: { level: "left", enough: true, resetAt: Date.UTC(2027, 0, 1, 12) },
    canChangePlan: true,
    ...change,
  };
}

/** Answers the estimates of a story, the same each time or by the models that are asked about. */
export function jobCostHandler(
  answer: JobCostEstimate | ((parts: JobCostEstimatePart[]) => JobCostEstimate) = jobCostEstimate(),
) {
  return http.post(
    "*/api/orgs/:organizationSlug/projects/:projectId/job-cost-estimates",
    async ({ request }) => {
      const { parts } = (await request.json()) as { parts: JobCostEstimatePart[] };
      return HttpResponse.json({
        estimate: typeof answer === "function" ? answer(parts) : answer,
      });
    },
  );
}
