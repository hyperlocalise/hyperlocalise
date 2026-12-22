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
import { isProjectMutationAllowed } from "@/api/auth/capability-guards";
import { hasCapability } from "@/api/auth/policy";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { isEncodedProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

/** What the shared Hyperlab resources look like to this member. */
export type ReleasesHyperlabAccess = "enabled" | "feature_disabled" | "access_denied";

export type ReleasesAccess =
  /** External TMS projects have no native files to distribute. */
  | { kind: "unsupported_project" }
  | { kind: "access_denied" }
  | {
      kind: "ready";
      canManageDistributions: boolean;
      canManageExperiments: boolean;
      hyperlab: ReleasesHyperlabAccess;
    };

export function resolveReleasesAccess(input: {
  projectId: string;
  role: OrganizationMembershipRole;
  hyperlabFeatureEnabled: boolean;
}): ReleasesAccess {
  if (isEncodedProviderProjectId(input.projectId)) {
    return { kind: "unsupported_project" };
  }
  if (!hasCapability(input.role, "projects:read")) {
    return { kind: "access_denied" };
  }

  const canReadExperiments = hasCapability(input.role, "experiments:read");
  const hyperlab: ReleasesHyperlabAccess = !canReadExperiments
    ? "access_denied"
    : input.hyperlabFeatureEnabled
      ? "enabled"
      : "feature_disabled";

  return {
    kind: "ready",
    canManageDistributions: isProjectMutationAllowed(input.role),
    canManageExperiments: hyperlab === "enabled" && hasCapability(input.role, "experiments:write"),
    hyperlab,
  };
}

/** Encoded external TMS ids (`ext:provider:id`) may still be percent-encoded in the segment. */
export function decodeProjectId(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
