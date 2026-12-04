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
import { and, eq, exists, inArray, isNull, or, sql, type SQL } from "drizzle-orm";

import { hasCapability } from "@/api/auth/policy";
import { isInVendorTeam } from "@/api/auth/vendor-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import { providerAssignedUsersMatch } from "@/lib/providers/jobs/tms-provider-assignee-match";
import { getTmsProviderLiveProject } from "@/lib/providers/jobs/tms-provider-live";
import {
  isLiveProviderGlossaryId,
  isLiveProviderMemoryId,
  parseProviderProjectId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import {
  projectGrantVisibilitySql,
  resolveProjectAccessLevel,
  type ProjectAccessLevel,
} from "@/lib/projects/access/project-grant-scope";
import { backfillOrganizationProjectTeams } from "@/lib/teams/default-workspace-team";

export function hasOrganizationWideProjectAccess(auth: ApiAuthContext) {
  // A vendor never has the whole workspace, whatever their role (`vendor-access.ts`).
  return !isInVendorTeam(auth) && hasCapability(auth.membership.role, "teams:write");
}

export async function getVisibleTeamIds(auth: ApiAuthContext) {
  const organizationId = auth.activeOrganization.localOrganizationId;

  // A vendor never passes the team rule: a team they were left in gives them nothing.
  if (isInVendorTeam(auth)) {
    return [];
  }

  if (hasOrganizationWideProjectAccess(auth)) {
    const teams = await db
      .select({ id: schema.teams.id })
      .from(schema.teams)
      .where(eq(schema.teams.organizationId, organizationId));

    return teams.map((team) => team.id);
  }

  const teams = await db
    .select({ id: schema.teams.id })
    .from(schema.teamMemberships)
    .innerJoin(schema.teams, eq(schema.teamMemberships.teamId, schema.teams.id))
    .where(
      and(
        eq(schema.teamMemberships.userId, auth.user.localUserId),
        eq(schema.teams.organizationId, organizationId),
      ),
    );

  return teams.map((team) => team.id);
}

export async function ensureOrganizationProjectTeamsBackfilled(organizationId: string) {
  const [projectMissingTeam] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(and(eq(schema.projects.organizationId, organizationId), isNull(schema.projects.teamId)))
    .limit(1);

  if (!projectMissingTeam) {
    return;
  }

  await backfillOrganizationProjectTeams(organizationId);
}

/**
 * Options for the project gate. `includeGrants` also opens it to project access grants
 * (`lib/projects/access/project-grant-scope.ts`). Only read paths pass it: a grant only narrows,
 * and what a grant-only person may change is checked where they change it.
 */
export type ProjectAccessOptions = { includeGrants?: boolean };

export async function buildAccessibleProjectsWhere(
  auth: ApiAuthContext,
  options: ProjectAccessOptions = {},
): Promise<SQL> {
  const organizationId = auth.organization.localOrganizationId;
  await ensureOrganizationProjectTeamsBackfilled(organizationId);

  const organizationScope = eq(schema.projects.organizationId, organizationId);

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  // A vendor reaches no project through a team or a grant (`vendor-access.ts`).
  if (isInVendorTeam(auth)) {
    return sql`false`;
  }

  const visibleTeamIds = await getVisibleTeamIds(auth);
  const teamVisibility =
    visibleTeamIds.length > 0 ? inArray(schema.projects.teamId, visibleTeamIds) : sql`false`;
  if (!options.includeGrants) {
    return and(organizationScope, teamVisibility)!;
  }

  const grantVisibility = projectGrantVisibilitySql({
    organizationId,
    userId: auth.user.localUserId,
  });
  return and(organizationScope, or(teamVisibility, grantVisibility))!;
}

/**
 * How the caller reaches a project they can see: in full, or only through grants with their
 * roles and languages (`lib/projects/access/project-grant-scope.ts`).
 */
export async function resolveCallerProjectAccessLevel(
  auth: ApiAuthContext,
  projectId: string,
): Promise<ProjectAccessLevel> {
  return resolveProjectAccessLevel({
    organizationId: auth.organization.localOrganizationId,
    userId: auth.user.localUserId,
    projectId,
    workspaceRole: auth.membership.role,
    organizationWide: hasOrganizationWideProjectAccess(auth),
  });
}

export async function ownedProjectWhere(
  auth: ApiAuthContext,
  projectId: string,
  options: ProjectAccessOptions = {},
) {
  return and(eq(schema.projects.id, projectId), await buildAccessibleProjectsWhere(auth, options))!;
}

/**
 * Resolve whether the caller may use a project id.
 *
 * Native projects stay team-scoped. External TMS project ids (`ext:…`) defer to
 * the connected provider's live API with the caller's credentials — Crowdin and
 * other TMS systems already enforce project membership, so Hyperlocalise must
 * not re-apply team gates after a project is materialized locally.
 */
export async function canAccessProject(
  auth: ApiAuthContext,
  projectId: string,
  options: ProjectAccessOptions = {},
): Promise<{ id: string } | null> {
  const normalizedProjectId = normalizeProjectId(projectId);
  if (typeof normalizedProjectId !== "string" || normalizedProjectId.length === 0) {
    return null;
  }

  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(await ownedProjectWhere(auth, normalizedProjectId, options))
    .limit(1);

  if (project) {
    return project;
  }

  const encodedProject = parseProviderProjectId(normalizedProjectId);
  if (!encodedProject) {
    return null;
  }

  const liveProject = await getTmsProviderLiveProject(
    auth.organization.localOrganizationId,
    encodedProject.externalProjectId,
    { actorUserId: auth.user.localUserId },
  ).catch(() => null);

  if (!liveProject || liveProject.id !== normalizedProjectId) {
    return null;
  }

  return { id: liveProject.id };
}

export async function getAccessibleProjectIds(auth: ApiAuthContext) {
  const projects = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(await buildAccessibleProjectsWhere(auth));

  return projects.map((project) => project.id);
}

export async function buildAccessibleJobsWhere(auth: ApiAuthContext): Promise<SQL> {
  const organizationId = auth.organization.localOrganizationId;
  const organizationScope = eq(schema.jobs.organizationId, organizationId);

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth);

  if (accessibleProjectIds.length === 0) {
    return sql`false`;
  }

  return and(organizationScope, inArray(schema.jobs.projectId, accessibleProjectIds))!;
}

function buildPersonalJobRelationshipWhere(input: {
  userId: string;
  relationship: "assigned" | "created";
  providerAssigneeCandidates?: string[];
}) {
  if (input.relationship === "assigned") {
    return or(
      eq(schema.jobs.ownerUserId, input.userId),
      providerAssignedUsersMatch(input.providerAssigneeCandidates ?? []),
    )!;
  }

  return eq(schema.jobs.createdByUserId, input.userId);
}

export async function buildOrganizationJobsListWhere(
  auth: ApiAuthContext,
  options?: {
    relationship?: "assigned" | "created";
    providerAssigneeCandidates?: string[];
  },
): Promise<SQL> {
  const organizationScope = eq(schema.jobs.organizationId, auth.organization.localOrganizationId);

  // Assigned jobs stay org-wide so assignees can find work they are responsible for
  // even without team project access (for example external translators).
  if (options?.relationship === "assigned") {
    return and(
      organizationScope,
      buildPersonalJobRelationshipWhere({
        userId: auth.user.localUserId,
        relationship: "assigned",
        providerAssigneeCandidates: options.providerAssigneeCandidates,
      }),
    )!;
  }

  if (options?.relationship === "created") {
    return and(
      await buildAccessibleJobsWhere(auth),
      buildPersonalJobRelationshipWhere({
        userId: auth.user.localUserId,
        relationship: "created",
      }),
    )!;
  }

  return buildAccessibleJobsWhere(auth);
}

export async function buildProjectLinkedGlossaryWhere(auth: ApiAuthContext): Promise<SQL> {
  const organizationId = auth.organization.localOrganizationId;
  const organizationScope = eq(schema.glossaries.organizationId, organizationId);

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth);
  const orgGlossaryScope = eq(schema.glossaries.controlLevel, "org");
  if (accessibleProjectIds.length === 0) {
    return and(
      organizationScope,
      or(eq(schema.glossaries.createdByUserId, auth.user.localUserId), orgGlossaryScope),
    )!;
  }

  const linkedGlossaryIds = db
    .selectDistinct({ glossaryId: schema.projectGlossaries.glossaryId })
    .from(schema.projectGlossaries)
    .where(inArray(schema.projectGlossaries.projectId, accessibleProjectIds));

  return and(
    organizationScope,
    or(
      eq(schema.glossaries.createdByUserId, auth.user.localUserId),
      orgGlossaryScope,
      inArray(schema.glossaries.id, linkedGlossaryIds),
    ),
  )!;
}

export async function buildProjectLinkedMemoryWhere(auth: ApiAuthContext): Promise<SQL> {
  const organizationId = auth.organization.localOrganizationId;
  const organizationScope = eq(schema.memories.organizationId, organizationId);

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth);
  if (accessibleProjectIds.length === 0) {
    return sql`false`;
  }

  const linkedMemoryIds = db
    .selectDistinct({ memoryId: schema.projectMemories.memoryId })
    .from(schema.projectMemories)
    .where(inArray(schema.projectMemories.projectId, accessibleProjectIds));

  return and(organizationScope, inArray(schema.memories.id, linkedMemoryIds))!;
}

export async function buildAccessibleInteractionsWhere(auth: ApiAuthContext): Promise<SQL> {
  const organizationId = auth.organization.localOrganizationId;
  const organizationScope = eq(schema.interactions.organizationId, organizationId);

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth);
  // Personal chat_ui threads stay visible to their author when unscoped or when
  // attached to a live provider project id (`ext:…`). Those ids are not in the
  // local projects table, so team-scoped `inArray` alone would hide them.
  const ownedWorkspaceChatFilter = and(
    eq(schema.interactions.source, "chat_ui"),
    or(isNull(schema.interactions.projectId), sql`${schema.interactions.projectId} like 'ext:%'`),
    exists(
      db
        .select({ id: schema.interactionMessages.id })
        .from(schema.interactionMessages)
        .where(
          and(
            eq(schema.interactionMessages.interactionId, schema.interactions.id),
            eq(schema.interactionMessages.senderType, "user"),
            eq(schema.interactionMessages.senderEmail, auth.user.email),
          ),
        )
        .limit(1),
    ),
  )!;

  const projectFilter =
    accessibleProjectIds.length > 0
      ? or(inArray(schema.interactions.projectId, accessibleProjectIds), ownedWorkspaceChatFilter)
      : ownedWorkspaceChatFilter;

  return and(organizationScope, projectFilter)!;
}

export async function canAccessInteraction(auth: ApiAuthContext, interactionId: string) {
  const where = await buildAccessibleInteractionsWhere(auth);

  const [interaction] = await db
    .select({
      id: schema.interactions.id,
      organizationId: schema.interactions.organizationId,
      projectId: schema.interactions.projectId,
      source: schema.interactions.source,
      title: schema.interactions.title,
      sourceThreadId: schema.interactions.sourceThreadId,
      lastMessageAt: schema.interactions.lastMessageAt,
      createdAt: schema.interactions.createdAt,
      updatedAt: schema.interactions.updatedAt,
      status: schema.inboxItems.status,
    })
    .from(schema.interactions)
    .innerJoin(schema.inboxItems, eq(schema.inboxItems.interactionId, schema.interactions.id))
    .where(and(eq(schema.interactions.id, interactionId), where))
    .limit(1);

  return interaction ?? null;
}

export async function canAccessGlossary(auth: ApiAuthContext, glossaryId: string) {
  if (isLiveProviderGlossaryId(glossaryId)) {
    return null;
  }

  if (hasOrganizationWideProjectAccess(auth)) {
    const [glossary] = await db
      .select({ id: schema.glossaries.id })
      .from(schema.glossaries)
      .where(
        and(
          eq(schema.glossaries.id, glossaryId),
          eq(schema.glossaries.organizationId, auth.organization.localOrganizationId),
        ),
      )
      .limit(1);

    return glossary ?? null;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth);
  const orgGlossaryScope = eq(schema.glossaries.controlLevel, "org");
  if (accessibleProjectIds.length === 0) {
    const [glossary] = await db
      .select({ id: schema.glossaries.id })
      .from(schema.glossaries)
      .where(
        and(
          eq(schema.glossaries.id, glossaryId),
          eq(schema.glossaries.organizationId, auth.organization.localOrganizationId),
          or(eq(schema.glossaries.createdByUserId, auth.user.localUserId), orgGlossaryScope),
        ),
      )
      .limit(1);
    return glossary ?? null;
  }

  const [glossary] = await db
    .select({ id: schema.glossaries.id })
    .from(schema.glossaries)
    .leftJoin(
      schema.projectGlossaries,
      eq(schema.projectGlossaries.glossaryId, schema.glossaries.id),
    )
    .where(
      and(
        eq(schema.glossaries.id, glossaryId),
        eq(schema.glossaries.organizationId, auth.organization.localOrganizationId),
        or(
          eq(schema.glossaries.createdByUserId, auth.user.localUserId),
          orgGlossaryScope,
          inArray(schema.projectGlossaries.projectId, accessibleProjectIds),
        ),
      ),
    )
    .limit(1);

  return glossary ?? null;
}

export async function canAccessStoredFile(
  auth: ApiAuthContext,
  input: {
    organizationId: string;
    projectId: string | null;
    createdByUserId?: string | null;
  },
) {
  if (input.organizationId !== auth.organization.localOrganizationId) {
    return false;
  }

  if (input.projectId) {
    const project = await canAccessProject(auth, input.projectId);
    return Boolean(project);
  }

  if (hasOrganizationWideProjectAccess(auth)) {
    return true;
  }

  const uploaderId = input.createdByUserId ?? null;
  if (uploaderId === null) {
    return true;
  }

  return uploaderId === auth.user.localUserId;
}

/**
 * Job create may bind a file of the target project, or an unscoped workspace
 * file the actor uploaded (or one with no uploader). Org-wide roles use
 * `canAccessStoredFile` instead, which also allows admin / localization_manager.
 */
export function canUseUnscopedStoredFileAsJobSource(input: {
  projectId: string | null;
  createdByUserId?: string | null;
  actorUserId?: string | null;
}) {
  if (input.projectId) {
    return true;
  }

  const uploaderId = input.createdByUserId ?? null;
  if (uploaderId === null) {
    return true;
  }

  return uploaderId === (input.actorUserId ?? null);
}

export async function canAccessMemory(auth: ApiAuthContext, memoryId: string) {
  if (isLiveProviderMemoryId(memoryId)) {
    return null;
  }

  if (hasOrganizationWideProjectAccess(auth)) {
    const [memory] = await db
      .select({ id: schema.memories.id })
      .from(schema.memories)
      .where(
        and(
          eq(schema.memories.id, memoryId),
          eq(schema.memories.organizationId, auth.organization.localOrganizationId),
        ),
      )
      .limit(1);

    return memory ?? null;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth);
  if (accessibleProjectIds.length === 0) {
    return null;
  }

  const [memory] = await db
    .select({ id: schema.memories.id })
    .from(schema.memories)
    .innerJoin(schema.projectMemories, eq(schema.projectMemories.memoryId, schema.memories.id))
    .where(
      and(
        eq(schema.memories.id, memoryId),
        eq(schema.memories.organizationId, auth.organization.localOrganizationId),
        inArray(schema.projectMemories.projectId, accessibleProjectIds),
      ),
    )
    .limit(1);

  return memory ?? null;
}
