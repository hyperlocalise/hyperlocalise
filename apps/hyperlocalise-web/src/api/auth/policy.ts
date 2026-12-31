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
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { workosRoleSlugToMembershipRole } from "@/lib/workos/membership-role";

/**
 * Organization capability matrix. Authorization runs only after WorkOS-
 * authoritative membership is established in `workos-session.ts`.
 *
 * Role slugs and scope notes: `./LOCALIZATION_ROLES.md`.
 * Security invariants: `./AUTH_INVARIANTS.md`.
 */
const MEMBER_READ_CAPABILITIES = [
  "workspace:read",
  "projects:read",
  "teams:read",
  "glossaries:read",
  "memories:read",
  "dictionaries:read",
  "jobs:read",
  "experiments:read",
] as const;

const JOB_CONTRIBUTOR_CAPABILITIES = ["jobs:create", "jobs:write", "ai_actions:run"] as const;

const WRITE_BACK_TRANSLATION_CAPABILITIES = ["write_back:translation"] as const;

/** Importing translated or bilingual files. Translators work string by string in their tasks. */
const TRANSLATION_IMPORT_CAPABILITIES = ["translations:import"] as const;

const REVIEW_CAPABILITIES = [
  "reviews:read",
  "reviews:approve",
  "write_back:approve",
  "agent_write:approve",
] as const;

const MEMORY_REVIEW_CAPABILITIES = ["memories:review"] as const;

/** Technical contributors: projects, sync jobs, integrations visibility; no review or org admin. */
const DEVELOPER_CAPABILITIES = [
  ...MEMBER_READ_CAPABILITIES,
  ...JOB_CONTRIBUTOR_CAPABILITIES,
  ...WRITE_BACK_TRANSLATION_CAPABILITIES,
  ...TRANSLATION_IMPORT_CAPABILITIES,
  "projects:create",
  "projects:write",
  "integrations:read",
  "experiments:write",
] as const;

const LOCALIZATION_MANAGER_CAPABILITIES = [
  ...MEMBER_READ_CAPABILITIES,
  ...JOB_CONTRIBUTOR_CAPABILITIES,
  ...WRITE_BACK_TRANSLATION_CAPABILITIES,
  ...TRANSLATION_IMPORT_CAPABILITIES,
  ...REVIEW_CAPABILITIES,
  ...MEMORY_REVIEW_CAPABILITIES,
  "workspace:update",
  "members:invite",
  "teams:write",
  "projects:create",
  "projects:write",
  "glossaries:write",
  "memories:write",
  "dictionaries:write",
  "provider_credentials:read",
  "provider_credentials:write",
  "api_keys:read",
  "api_keys:write",
  "integrations:read",
  "integrations:write",
  "experiments:write",
  "billing:read",
  "activity_logs:read",
] as const;

const ADMIN_CAPABILITIES_LIST = [
  "billing:write",
  // Rename, move or archive the workspace. Must match `internal/authz/authz.go`.
  "workspace:manage",
  "activity_logs:export",
  ...LOCALIZATION_MANAGER_CAPABILITIES,
] as const;

export type OrganizationCapability = (typeof ADMIN_CAPABILITIES_LIST)[number];

export const ORGANIZATION_CAPABILITIES = [
  ...new Set(ADMIN_CAPABILITIES_LIST),
] as readonly OrganizationCapability[];

const MEMBER_CAPABILITIES = new Set<OrganizationCapability>(MEMBER_READ_CAPABILITIES);

const TRANSLATOR_CAPABILITIES = new Set<OrganizationCapability>([
  ...MEMBER_READ_CAPABILITIES,
  ...JOB_CONTRIBUTOR_CAPABILITIES,
  ...WRITE_BACK_TRANSLATION_CAPABILITIES,
]);

const DEVELOPER_CAPABILITY_SET = new Set<OrganizationCapability>(DEVELOPER_CAPABILITIES);

const REVIEWER_CAPABILITIES = new Set<OrganizationCapability>([
  ...MEMBER_READ_CAPABILITIES,
  ...JOB_CONTRIBUTOR_CAPABILITIES,
  ...WRITE_BACK_TRANSLATION_CAPABILITIES,
  ...TRANSLATION_IMPORT_CAPABILITIES,
  ...REVIEW_CAPABILITIES,
  ...MEMORY_REVIEW_CAPABILITIES,
]);

const TRANSLATOR_CAPABILITY_SET = new Set<OrganizationCapability>(TRANSLATOR_CAPABILITIES);

const LOCALIZATION_MANAGER_CAPABILITY_SET = new Set<OrganizationCapability>(
  LOCALIZATION_MANAGER_CAPABILITIES,
);

const ADMIN_CAPABILITIES = new Set<OrganizationCapability>(ADMIN_CAPABILITIES_LIST);

const ROLE_CAPABILITIES: Record<OrganizationMembershipRole, ReadonlySet<OrganizationCapability>> = {
  admin: ADMIN_CAPABILITIES,
  localization_manager: LOCALIZATION_MANAGER_CAPABILITY_SET,
  developer: DEVELOPER_CAPABILITY_SET,
  reviewer: REVIEWER_CAPABILITIES,
  translator: TRANSLATOR_CAPABILITY_SET,
  member: MEMBER_CAPABILITIES,
};

export function getCapabilitiesForRole(role: OrganizationMembershipRole): OrganizationCapability[] {
  return [...(ROLE_CAPABILITIES[role] ?? [])];
}

export function resolveCapabilitiesFromWorkosRoleSlug(
  roleSlug: string | undefined,
): OrganizationCapability[] {
  const role = workosRoleSlugToMembershipRole(roleSlug);
  if (!role) {
    return [];
  }

  return getCapabilitiesForRole(role);
}

export function hasCapability(
  role: OrganizationMembershipRole,
  capability: OrganizationCapability,
): boolean {
  return ROLE_CAPABILITIES[role]?.has(capability) ?? false;
}

export function assertCapability(
  role: OrganizationMembershipRole,
  capability: OrganizationCapability,
) {
  if (!hasCapability(role, capability)) {
    throw new Error("forbidden");
  }
}

/** Workspace operators who can manage integrations, credentials, and members. */
export function isWorkspaceOperatorRole(role: string): boolean {
  return hasCapability(role as OrganizationMembershipRole, "integrations:write");
}

/**
 * @deprecated Prefer `isWorkspaceOperatorRole` or an explicit capability check.
 */
export function isAdminRole(role: string): boolean {
  return isWorkspaceOperatorRole(role);
}

/** Roles that satisfy the "at least one admin" workspace invariant. */
export function isOrganizationAdminRole(role: OrganizationMembershipRole): boolean {
  return role === "admin";
}

export function enrichAuthContextWithCapabilities<
  T extends { membership: { role: OrganizationMembershipRole } },
>(auth: T): T & { capabilities: OrganizationCapability[] } {
  return {
    ...auth,
    capabilities: getCapabilitiesForRole(auth.membership.role),
  };
}
