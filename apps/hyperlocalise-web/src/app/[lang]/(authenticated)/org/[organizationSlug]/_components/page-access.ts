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
import { hasCapability, isWorkspaceOperatorRole } from "@/api/auth/policy";
import type { OrganizationMembershipRole } from "@/lib/database/types";

type Role = OrganizationMembershipRole;

/**
 * What a role may do on a page. The page's `page.tsx` and its `EarlyPage` both read it from here, so
 * no button comes or goes when one takes the place of the other.
 */
export const pageAccess = {
  dashboard: (role: Role) => ({
    isContributor: role === "translator" || role === "reviewer",
    canManageJobs: isWorkspaceOperatorRole(role),
    canCreateProject: hasCapability(role, "projects:create"),
    canAddContent: hasCapability(role, "projects:write"),
    canInviteMembers: hasCapability(role, "members:invite"),
    canImportLanguageAssets:
      hasCapability(role, "memories:write") && hasCapability(role, "glossaries:write"),
  }),
  dictionaries: (role: Role) => ({
    canWriteDictionaries: hasCapability(role, "dictionaries:write"),
  }),
  dictionary: (role: Role) => ({
    canWriteDictionaries: hasCapability(role, "dictionaries:write"),
  }),
  glossaries: (role: Role) => ({ canManageGlossaries: hasCapability(role, "glossaries:write") }),
  glossary: (role: Role) => ({ canManageGlossaries: hasCapability(role, "glossaries:write") }),
  memories: (role: Role) => ({ canCreateMemories: hasCapability(role, "memories:write") }),
  memory: (role: Role) => ({ canManageIntegrations: hasCapability(role, "integrations:write") }),
  projects: (role: Role) => ({
    canEditProjects: isProjectMutationAllowed(role),
    // go-svc lets admins and localization managers manage templates; workspace:update is the web
    // capability those two roles share.
    canManageTemplates: hasCapability(role, "workspace:update"),
  }),
  qa: (role: Role) => ({
    canPromoteFindings: hasCapability(role, "write_back:translation"),
    canSendToIssueTracker: hasCapability(role, "reviews:approve"),
  }),
  queries: (role: Role) => ({ canEditIssues: hasCapability(role, "write_back:translation") }),
  query: (role: Role) => ({ canDelete: hasCapability(role, "write_back:translation") }),
  projectBranches: (role: Role) => ({ canManage: isProjectMutationAllowed(role) }),
  projectFiles: (role: Role) => ({
    canImportTranslations: hasCapability(role, "translations:import"),
    // The server still checks the locale's approve grant; this only hides choices the role lacks.
    canApproveImports: hasCapability(role, "reviews:approve"),
    // go-svc refuses a source upload from any other role.
    canUploadSources: hasCapability(role, "projects:write"),
  }),
  projectOverview: (role: Role) => ({
    canEdit: hasCapability(role, "projects:write"),
    canReview: hasCapability(role, "reviews:approve"),
  }),
  projectQueries: (role: Role) => ({
    canEditIssues: hasCapability(role, "write_back:translation"),
    canManageColumns: hasCapability(role, "projects:write"),
  }),
  projectSettings: (role: Role) => ({
    canManageCatBehavior: isWorkspaceOperatorRole(role),
    canManageSync: isProjectMutationAllowed(role),
    canManageQueries: hasCapability(role, "projects:write"),
  }),
  projectSync: (role: Role) => ({
    canManage: isProjectMutationAllowed(role),
    canManageWorkspace: isWorkspaceOperatorRole(role),
  }),
  // Every member manages their own keys. go-svc lists other people's only with `api_keys:read`.
  settingsApiKeys: (role: Role) => ({
    hyperlab: hasCapability(role, "experiments:read")
      ? { canWrite: hasCapability(role, "experiments:write") }
      : null,
  }),
  // The custom field routes let `workspace:update` change fields. Everyone else reads them.
  settingsCustomFields: (role: Role) => ({ canManage: hasCapability(role, "workspace:update") }),
  settingsTeams: (role: Role) => ({ canManageTeams: hasCapability(role, "teams:write") }),
};
