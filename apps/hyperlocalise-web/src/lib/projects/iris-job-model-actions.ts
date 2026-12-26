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
import { eq } from "drizzle-orm";

import { jobCostEstimateBodySchema } from "@/api/routes/project/job-cost-estimate.schema";
import { projectJobCostEstimate } from "@/api/routes/project/job-cost-estimate.shared";
import {
  isUnavailableEngine,
  readWorkspaceModels,
} from "@/api/routes/provider-credential/provider-credential.shared";
import { hasCapability } from "@/api/auth/policy";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import { modelChoiceSchema } from "@/lib/providers/shared/model-preferences";
import { isErr } from "@/lib/primitives/result/results";
import { pinJobModels } from "@/lib/translation/pin-job-models";

type Caller = {
  project: typeof schema.projects.$inferSelect;
  role: OrganizationMembershipRole;
  userId: string;
};

/** The WorkOS ids that feature flags are checked with. */
async function flagAuth({ project, userId }: Caller) {
  const [organization] = await db
    .select({ workosOrganizationId: schema.organizations.workosOrganizationId })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, project.organizationId))
    .limit(1);
  const [user] = await db
    .select({ workosUserId: schema.users.workosUserId })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  return organization && user ? { organization, user } : null;
}

/** The models Iris offers for a new job, as the web app's model picker gets them. */
export async function readJobModels(caller: Caller): Promise<ActionResult> {
  const auth = await flagAuth(caller);
  if (!auth) return fail(404, "project_not_found", "Project not found");
  return ok({
    models: await readWorkspaceModels({
      organizationId: caller.project.organizationId,
      auth,
      // Iris doesn't change keys, so it never learns which ones they are.
      canManage: false,
    }),
    canChangeModels: hasCapability(caller.role, "provider_credentials:write"),
  });
}

/** What the jobs of a dialog would cost before they are created. */
export async function estimateJobs(
  { project, role }: Caller,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const body = jobCostEstimateBodySchema.safeParse({ parts: payload.parts });
  if (!body.success) return fail(400, "invalid_job_cost_estimate", "Invalid estimate payload");
  const estimate = await projectJobCostEstimate({ project, role, parts: body.data.parts });
  return isErr(estimate)
    ? fail(400, estimate.error.code, estimate.error.message)
    : ok({ estimate: estimate.value });
}

/** Checks the model chosen for a job that go-svc is about to create, and how the job stores it. */
export async function pinJobModel(
  caller: Caller,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const model = modelChoiceSchema.safeParse(payload.model);
  const { targetLocales } = payload;
  if (
    !model.success ||
    !Array.isArray(targetLocales) ||
    !targetLocales.every((locale) => typeof locale === "string")
  ) {
    return fail(400, "invalid_job_model", "Choose another model.");
  }
  const auth = await flagAuth(caller);
  if (!auth || (await isUnavailableEngine(model.data, auth))) {
    return fail(
      403,
      "machine_translation_unavailable",
      "Machine translation is not available in this workspace",
    );
  }
  const pinned = await pinJobModels({
    organizationId: caller.project.organizationId,
    model: model.data,
    targetLocales,
  });
  return isErr(pinned) ? fail(400, pinned.error.code, pinned.error.message) : ok(pinned.value);
}
