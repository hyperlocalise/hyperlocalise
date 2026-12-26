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
import type { ApiAuthContext } from "@/api/auth/workos";
import { isAiActionAllowed } from "@/api/auth/capability-guards";
import { ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { isErr } from "@/lib/primitives/result/results";
import { lookupProjectFileStringRepositoryContext } from "@/lib/projects/string-context/project-string-context-service";

import { type FindFreshStringContext, WorkspaceToolError } from "./workspace-tool";

/**
 * go-svc answers only stored summaries and leaves a fresh lookup to this app, which runs the
 * repository agent. Call it once go-svc has let the person into the project.
 */
export function createFreshStringContextLookup(auth: ApiAuthContext): FindFreshStringContext {
  return async (input) => {
    if (!isAiActionAllowed(auth.membership.role)) {
      throw new WorkspaceToolError("forbidden", "Insufficient permissions");
    }
    const organizationId = auth.organization.localOrganizationId;
    const aiFeatures = await ensureAiFeaturesAllowed({
      organizationId,
      projectId: input.projectId,
    });
    if (isErr(aiFeatures)) {
      throw new WorkspaceToolError(aiFeatures.error.code, aiFeatures.error.message);
    }

    const result = await lookupProjectFileStringRepositoryContext({
      organizationId,
      projectId: input.projectId,
      repositoryFullName: null,
      repositories: null,
      branchName: null,
      sourcePath: input.sourcePath,
      key: input.key,
      text: input.text,
      context: input.context ?? null,
      localUserId: auth.user.localUserId,
      workosUserId: auth.user.workosUserId,
      membershipRole: auth.membership.role,
      displayName: null,
      email: auth.user.email,
      forceRefresh: false,
      projectRepositoriesOnly: true,
    });
    if (isErr(result)) {
      throw new WorkspaceToolError(result.error.code, result.error.message);
    }
    return { summary: result.value.summary, cached: result.value.cached };
  };
}
