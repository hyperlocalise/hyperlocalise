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
import {
  hasCapability,
  isWorkspaceOperatorRole,
  type OrganizationCapability,
} from "@/api/auth/policy";
import type { OrganizationMembershipRole } from "@/lib/database/types";

export function roleHasCapability(
  role: OrganizationMembershipRole,
  capability: OrganizationCapability,
): boolean {
  return hasCapability(role, capability);
}

export function isProjectCreateAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "projects:create");
}

export function isProjectWriteAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "projects:write");
}

/** Project metadata mutations (update, delete, sync settings). */
export function isProjectMutationAllowed(role: OrganizationMembershipRole): boolean {
  return isProjectWriteAllowed(role);
}

/** Project CAT policy is restricted to admins and localization managers. */
export function isProjectContentEditorBehaviorMutationAllowed(
  role: OrganizationMembershipRole,
): boolean {
  return isWorkspaceOperatorRole(role);
}

export function isJobCreateAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "jobs:create");
}

export function isJobWriteAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "jobs:write");
}

/** Job lifecycle mutations (retry, cancel, update). */
export function isJobMutationAllowed(role: OrganizationMembershipRole): boolean {
  return isJobWriteAllowed(role);
}

export function isAiActionAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "ai_actions:run");
}

export function isReviewApproveAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "reviews:approve");
}

/** Translation memories are shared across projects, so changing or deleting entries is for managers. */
export function isMemoryWriteAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "memories:write");
}

/**
 * Whether this role may make a job confirm or lock exact memory matches. The same people who may
 * change the project's pre-translation settings in go-svc (`canManageContentEditorBehavior`).
 */
export function isPretranslationApprovalOverrideAllowed(role: OrganizationMembershipRole): boolean {
  return role === "admin" || role === "localization_manager";
}

export function isWriteBackApproveAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "write_back:approve");
}

export function isWriteBackTranslationAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "write_back:translation");
}

/** Importing translated or bilingual files into a project. */
export function isTranslationImportAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "translations:import");
}

export function isIntegrationsReadAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "integrations:read");
}

export function isProviderCredentialReadAllowed(role: OrganizationMembershipRole): boolean {
  return hasCapability(role, "provider_credentials:read");
}
