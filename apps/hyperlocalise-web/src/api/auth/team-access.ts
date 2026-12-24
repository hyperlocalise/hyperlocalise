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
import { and, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";

import { hasCapability } from "@/api/auth/policy";
import { isInVendorTeam } from "@/api/auth/vendor-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { glossaryHiddenFromAiSql, memoryHiddenFromAiSql, projectAiOffSql } from "@/lib/ai/ai-policy";
import { db, schema } from "@/lib/database/client";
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

/** A language, or the language column of the glossary terms a query reads. */
type LocaleOperand = string | typeof schema.glossaryTerms.locale;

/**
 * Options for the project gate. `includeGrants` also opens it to project access grants
 * (`lib/projects/access/project-grant-scope.ts`). A grant only narrows, so a caller that passes it
 * also checks the languages and changes the grant allows (`resolveCallerProjectAccessLevel`).
 */
export type ProjectAccessOptions = {
  includeGrants?: boolean;
  /**
   * Counts only what opens this language: grants that cover it (with `includeGrants`), and
   * projects that do not limit their owning team to other languages.
   */
  grantLocale?: string;
};

/** True unless the project limits its owning team to languages that leave this one out. */
function owningTeamReadsLocaleSql(
  owningTeamLocales: SQL | typeof schema.projects.owningTeamLocales,
  locale: LocaleOperand,
): SQL {
  return sql`(cardinality(${owningTeamLocales}) = 0 or ${locale} = any(${owningTeamLocales}))`;
}

/** Projects whose content the caller may read: all, or for a model those with AI on. */
function readableProjectScope(auth: ApiAuthContext): SQL {
  const inOrganization = eq(
    schema.projects.organizationId,
    auth.organization.localOrganizationId,
  );
  return auth.readsForAi
    ? and(inOrganization, sql`not ${projectAiOffSql(schema.projects.id)}`)!
    : inOrganization;
}

/** The same for glossaries: a model reads none that only projects with AI off use. */
function readableGlossaryScope(auth: ApiAuthContext): SQL {
  const inOrganization = eq(
    schema.glossaries.organizationId,
    auth.organization.localOrganizationId,
  );
  return auth.readsForAi
    ? and(inOrganization, sql`not ${glossaryHiddenFromAiSql()}`)!
    : inOrganization;
}

/** The same for translation memories. */
function readableMemoryScope(auth: ApiAuthContext): SQL {
  const inOrganization = eq(schema.memories.organizationId, auth.organization.localOrganizationId);
  return auth.readsForAi
    ? and(inOrganization, sql`not ${memoryHiddenFromAiSql()}`)!
    : inOrganization;
}

export async function buildAccessibleProjectsWhere(
  auth: ApiAuthContext,
  options: ProjectAccessOptions = {},
): Promise<SQL> {
  const organizationId = auth.organization.localOrganizationId;
  await ensureOrganizationProjectTeamsBackfilled(organizationId);

  const organizationScope = readableProjectScope(auth);

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  // A vendor reaches no project through a team or a grant (`vendor-access.ts`).
  if (isInVendorTeam(auth)) {
    return sql`false`;
  }

  const visibleTeamIds = await getVisibleTeamIds(auth);
  const inOwningTeam =
    visibleTeamIds.length > 0 ? inArray(schema.projects.teamId, visibleTeamIds) : sql`false`;
  const teamVisibility =
    options.grantLocale === undefined
      ? inOwningTeam
      : and(
          inOwningTeam,
          owningTeamReadsLocaleSql(schema.projects.owningTeamLocales, options.grantLocale),
        )!;
  if (!options.includeGrants) {
    return and(organizationScope, teamVisibility)!;
  }

  const grantVisibility = projectGrantVisibilitySql({
    organizationId,
    userId: auth.user.localUserId,
    locale: options.grantLocale,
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

export async function getAccessibleProjectIds(
  auth: ApiAuthContext,
  options: ProjectAccessOptions = {},
) {
  const projects = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(await buildAccessibleProjectsWhere(auth, options));

  return projects.map((project) => project.id);
}

export async function buildAccessibleJobsWhere(
  auth: ApiAuthContext,
  options: ProjectAccessOptions = {},
): Promise<SQL> {
  const inOrganization = eq(schema.jobs.organizationId, auth.organization.localOrganizationId);
  const organizationScope = auth.readsForAi
    ? and(inOrganization, sql`not ${projectAiOffSql(sql`${schema.jobs.projectId}`)}`)!
    : inOrganization;

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth, options);

  if (accessibleProjectIds.length === 0) {
    return sql`false`;
  }

  return and(organizationScope, inArray(schema.jobs.projectId, accessibleProjectIds))!;
}

export async function buildProjectLinkedGlossaryWhere(
  auth: ApiAuthContext,
  options: ProjectAccessOptions = {},
): Promise<SQL> {
  const organizationScope = readableGlossaryScope(auth);

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth, options);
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

/**
 * Whether the caller reads a language on a project that a glossary or memory is linked to: through
 * its owning team, unless the project limits that team to other languages, or through a grant that
 * covers the language.
 */
function linkedProjectReadsLocaleSql(
  auth: ApiAuthContext,
  link: { table: SQL; libraryMatches: SQL },
  locale: LocaleOperand,
): SQL {
  const organizationId = auth.organization.localOrganizationId;
  const userId = auth.user.localUserId;
  return sql`exists (
    select 1 from ${link.table} link
    join ${schema.projects} linked_project on linked_project.id = link.project_id
    where ${link.libraryMatches}
      and link.organization_id = ${organizationId}
      and linked_project.organization_id = ${organizationId}
      and (
        (
          linked_project.team_id in (${ownTeamIdsSql(organizationId, userId)})
          and ${owningTeamReadsLocaleSql(sql`linked_project.owning_team_locales`, locale)}
        )
        or ${projectGrantVisibilitySql({
          organizationId,
          userId,
          projectIdColumn: sql`linked_project.id`,
          locale,
        })}
      )
  )`;
}

/** The teams the person is in. A vendor team gives them nothing (`vendor-access.ts`). */
function ownTeamIdsSql(organizationId: string, userId: string): SQL {
  return sql`
    select own_membership.team_id from ${schema.teamMemberships} own_membership
    join ${schema.teams} own_team on own_team.id = own_membership.team_id
    where own_membership.user_id = ${userId}
      and own_team.organization_id = ${organizationId}
      and not own_team.is_vendor`;
}

/**
 * Whether the caller reads a language of a glossary they can open. All ways in add up: a workspace
 * glossary, one they created and one of their team are open in every language, and a linked
 * project opens the languages they read there. The source language is always readable, so callers
 * that return it on its own allow it themselves.
 *
 * This only narrows: check that the caller can open the glossary too (`canAccessGlossary` or
 * `buildProjectLinkedGlossaryWhere`). Keep in step with apps/go-svc/library-read-locales.go.
 */
export function glossaryReadsLocaleWhere(auth: ApiAuthContext, locale: LocaleOperand): SQL {
  if (hasOrganizationWideProjectAccess(auth)) {
    return sql`true`;
  }
  const organizationId = auth.organization.localOrganizationId;
  return or(
    eq(schema.glossaries.controlLevel, "org"),
    eq(schema.glossaries.createdByUserId, auth.user.localUserId),
    sql`${schema.glossaries.teamId} in (${ownTeamIdsSql(organizationId, auth.user.localUserId)})`,
    linkedProjectReadsLocaleSql(
      auth,
      {
        table: sql`${schema.projectGlossaries}`,
        libraryMatches: sql`link.glossary_id = ${schema.glossaries.id}`,
      },
      locale,
    ),
  )!;
}

/** `glossaryReadsLocaleWhere` for the target languages of a memory, which only projects open. */
export function memoryReadsLocaleWhere(auth: ApiAuthContext, locale: LocaleOperand): SQL {
  if (hasOrganizationWideProjectAccess(auth)) {
    return sql`true`;
  }
  return linkedProjectReadsLocaleSql(
    auth,
    {
      table: sql`${schema.projectMemories}`,
      libraryMatches: sql`link.memory_id = ${schema.memories.id}`,
    },
    locale,
  );
}

export async function buildProjectLinkedMemoryWhere(
  auth: ApiAuthContext,
  options: ProjectAccessOptions = {},
): Promise<SQL> {
  const organizationScope = readableMemoryScope(auth);

  if (hasOrganizationWideProjectAccess(auth)) {
    return organizationScope;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth, options);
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
  // A chat_ui thread is private to the person who started it: project access does not
  // open someone else's chat. The owner is the sender of the first user message, as
  // go-svc shows it (`conversation-reads.go`), so a manager's reply does not make them
  // an owner once they lose the manager role.
  const chatOwnerEmail = db
    .select({ senderEmail: schema.interactionMessages.senderEmail })
    .from(schema.interactionMessages)
    .where(
      and(
        eq(schema.interactionMessages.interactionId, schema.interactions.id),
        eq(schema.interactionMessages.senderType, "user"),
      ),
    )
    .orderBy(schema.interactionMessages.createdAt, schema.interactionMessages.id)
    .limit(1);
  // Unscoped chats and chats on a live provider project id (`ext:…`) stay visible to
  // their owner. Those ids are not in the local projects table, so `inArray` alone
  // would hide them.
  const unscopedChatProject = or(
    isNull(schema.interactions.projectId),
    sql`${schema.interactions.projectId} like 'ext:%'`,
  );
  const ownedChatFilter = and(
    eq(schema.interactions.source, "chat_ui"),
    sql`(${chatOwnerEmail}) = ${auth.user.email}`,
    accessibleProjectIds.length > 0
      ? or(unscopedChatProject, inArray(schema.interactions.projectId, accessibleProjectIds))
      : unscopedChatProject,
  )!;

  const projectFilter =
    accessibleProjectIds.length > 0
      ? or(
          and(
            ne(schema.interactions.source, "chat_ui"),
            inArray(schema.interactions.projectId, accessibleProjectIds),
          ),
          ownedChatFilter,
        )
      : ownedChatFilter;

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

export async function canAccessGlossary(
  auth: ApiAuthContext,
  glossaryId: string,
  options: ProjectAccessOptions = {},
) {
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
          readableGlossaryScope(auth),
        ),
      )
      .limit(1);

    return glossary ?? null;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth, options);
  const orgGlossaryScope = eq(schema.glossaries.controlLevel, "org");
  if (accessibleProjectIds.length === 0) {
    const [glossary] = await db
      .select({ id: schema.glossaries.id })
      .from(schema.glossaries)
      .where(
        and(
          eq(schema.glossaries.id, glossaryId),
          readableGlossaryScope(auth),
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
        readableGlossaryScope(auth),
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

export type StoredFileAccessInput = {
  id: string;
  organizationId: string;
  projectId: string | null;
  createdByUserId: string | null;
  sourceInteractionId: string | null;
  /** The project a route serves a file of no project through. Its rules then apply to the file. */
  viaProjectId?: string;
};

/**
 * What the conversation a stored file came from says about opening the file: `open` when the
 * user can read the conversation, `hidden` when they cannot, and `none` when the project and
 * uploader rules decide.
 *
 * Three cases they cannot read are still left to those rules: a file someone made a source file
 * of its project, which is project content from then on (the people working on its tasks need
 * it); a file of a Slack, email or other shared conversation in a project; and the user's own
 * upload to a shared conversation outside any project. go-svc applies the same rule in
 * `storedFileConversationHiddenSQL` (`stored-files-conversation-access.go`).
 */
export async function storedFileConversationAccess(
  auth: ApiAuthContext,
  file: StoredFileAccessInput,
): Promise<"open" | "hidden" | "none"> {
  if (!file.sourceInteractionId) {
    return "none";
  }

  const inOrganization = and(
    eq(schema.interactions.id, file.sourceInteractionId),
    eq(schema.interactions.organizationId, auth.organization.localOrganizationId),
  );
  const [interaction] = await db
    .select({ source: schema.interactions.source })
    .from(schema.interactions)
    .where(inOrganization)
    .limit(1);
  if (!interaction) {
    return "none";
  }

  const [readable] = await db
    .select({ id: schema.interactions.id })
    .from(schema.interactions)
    .where(and(inOrganization, await buildAccessibleInteractionsWhere(auth)))
    .limit(1);
  if (readable) {
    return "open";
  }

  const sourceOfProjectId = file.projectId ?? file.viaProjectId;
  if (sourceOfProjectId) {
    const [sourceVersion] = await db
      .select({ id: schema.repositorySourceFileVersions.id })
      .from(schema.repositorySourceFileVersions)
      .where(
        and(
          eq(schema.repositorySourceFileVersions.storedFileId, file.id),
          eq(schema.repositorySourceFileVersions.projectId, sourceOfProjectId),
        ),
      )
      .limit(1);
    if (sourceVersion) {
      return "none";
    }
  }

  const isPrivate =
    interaction.source === "chat_ui" ||
    (!file.projectId && file.createdByUserId !== auth.user.localUserId);
  return isPrivate ? "hidden" : "none";
}

export async function canAccessStoredFile(
  auth: ApiAuthContext,
  input: StoredFileAccessInput,
  options: ProjectAccessOptions = {},
) {
  if (input.organizationId !== auth.organization.localOrganizationId) {
    return false;
  }

  const conversationAccess = await storedFileConversationAccess(auth, input);
  if (conversationAccess !== "none") {
    return conversationAccess === "open";
  }

  const projectId = input.projectId ?? input.viaProjectId;
  if (projectId) {
    const project = await canAccessProject(auth, projectId, options);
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

export async function canAccessMemory(
  auth: ApiAuthContext,
  memoryId: string,
  options: ProjectAccessOptions = {},
) {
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
          readableMemoryScope(auth),
        ),
      )
      .limit(1);

    return memory ?? null;
  }

  const accessibleProjectIds = await getAccessibleProjectIds(auth, options);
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
        readableMemoryScope(auth),
        inArray(schema.projectMemories.projectId, accessibleProjectIds),
      ),
    )
    .limit(1);

  return memory ?? null;
}
