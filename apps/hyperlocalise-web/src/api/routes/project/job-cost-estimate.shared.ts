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
import type { z } from "zod";

import { aiCostForRole } from "@/api/billing/ai-cost-for-role";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { estimateJobCost, type JobCostEstimate } from "@/lib/translation/job-cost-estimate";

import type { jobCostEstimateBodySchema } from "./job-cost-estimate.schema";

/** What jobs would cost, or why they can't be created in the project's languages. */
export async function projectJobCostEstimate({
  project,
  role,
  parts,
}: {
  project: Parameters<typeof validateJobLocalesAgainstProject>[0] & {
    id: string;
    organizationId: string;
  };
  role: OrganizationMembershipRole;
  parts: z.output<typeof jobCostEstimateBodySchema>["parts"];
}): Promise<Result<ReturnType<typeof estimateFor>, { code: string; message: string }>> {
  for (const job of parts.flatMap(({ jobs }) => jobs)) {
    const locales = validateJobLocalesAgainstProject(
      project,
      job.type === "file" ? job.fileInput : job.keysInput,
    );
    if (isErr(locales)) return err(locales.error);
  }
  const estimate = await estimateJobCost({
    organizationId: project.organizationId,
    projectId: project.id,
    parts,
  });
  return ok(estimateFor(estimate, role));
}

/** The estimate as a role may see it. */
function estimateFor(
  { credit, costUsd, ...estimate }: JobCostEstimate,
  role: OrganizationMembershipRole,
) {
  const cost = aiCostForRole({ costUsd, credit }, role);
  return {
    ...estimate,
    languages: estimate.languages.map((language) =>
      cost.amounts ? language : { ...language, costUsd: null },
    ),
    ...cost,
  };
}
