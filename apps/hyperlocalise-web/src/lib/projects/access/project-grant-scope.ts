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
import { and, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import {
  buildProjectGrantScope,
  isProjectGrantRole,
  keepOwningTeamManagement,
  type ProjectGrantEntry,
  type ProjectGrantScope,
} from "@/lib/projects/access/project-grant-policy";

// The vendor checks here are written out rather than imported from
// `lib/workos/vendor-membership.ts`, which reads the schema when it loads: `api/auth/team-access.ts`
// imports this module, and many tests load it with a partial schema mock.

/** Whether the person is in a vendor team of the workspace. */
function vendorMemberSql(userId: string | typeof schema.users.id, organizationId: string): SQL {
  return sql`exists (
    select 1 from team_memberships vtm join teams vt on vt.id = vtm.team_id
    where vtm.user_id = ${userId} and vt.organization_id = ${organizationId} and vt.is_vendor
  )`;
}

async function isInVendorTeam(
  organizationId: string,
  userId: string,
  database: DatabaseClient,
): Promise<boolean> {
  const [row] = await database
    .select({ teamId: schema.teamMemberships.teamId })
    .from(schema.teamMemberships)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMemberships.teamId))
    .where(
      and(
        eq(schema.teamMemberships.userId, userId),
        eq(schema.teams.organizationId, organizationId),
        eq(schema.teams.isVendor, true),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Project access through grants: a project shared with a person, or with a team they are in,
 * beyond its owning team. The team rule itself lives in `api/auth/team-access.ts`.
 *
 * Keep in step with `projectGrantAccessSQL` in apps/go-svc/project-access.go.
 */
export function projectGrantVisibilitySql(input: {
  organizationId: string;
  /** A person's id, or the users column of a query over several tables. */
  userId: string | typeof schema.users.id;
  projectIdColumn?: SQL | typeof schema.projects.id;
  /** Counts only grants that cover this language, a value or a column. */
  locale?: string | typeof schema.glossaryTerms.locale;
}): SQL {
  const projectId = input.projectIdColumn ?? schema.projects.id;
  // Every grant role reads the grant's languages, and no languages means all of them.
  const coversLocale =
    input.locale === undefined
      ? sql``
      : sql` and (cardinality(g.locales) = 0 or ${input.locale} = any(g.locales))`;
  return sql`exists (
    select 1 from ${schema.projectAccessGrants} g
    where g.project_id = ${projectId}
      and g.organization_id = ${input.organizationId}${coversLocale}
      and (
        g.user_id = ${input.userId}
        or g.team_id in (
          select tm.team_id from ${schema.teamMemberships} tm
          join ${schema.teams} t on t.id = tm.team_id
          where tm.user_id = ${input.userId}
            and t.organization_id = ${input.organizationId}
            and not t.is_vendor
        )
      )
      and not ${vendorMemberSql(input.userId, input.organizationId)}
  )`;
}

/** The grants that name this person, directly or through a team, on one project. */
export async function loadProjectGrantEntries(input: {
  organizationId: string;
  userId: string;
  projectId: string;
  /** The open transaction, when there is one. */
  database?: DatabaseClient;
}): Promise<ProjectGrantEntry[]> {
  const database = input.database ?? db;
  // A vendor never reaches a project through a grant (`api/auth/vendor-access.ts`).
  if (await isInVendorTeam(input.organizationId, input.userId, database)) {
    return [];
  }

  const userTeamIds = database
    .select({ teamId: schema.teamMemberships.teamId })
    .from(schema.teamMemberships)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMemberships.teamId))
    .where(
      and(
        eq(schema.teamMemberships.userId, input.userId),
        eq(schema.teams.organizationId, input.organizationId),
        eq(schema.teams.isVendor, false),
      ),
    );

  const rows = await database
    .select({ role: schema.projectAccessGrants.role, locales: schema.projectAccessGrants.locales })
    .from(schema.projectAccessGrants)
    .where(
      and(
        eq(schema.projectAccessGrants.organizationId, input.organizationId),
        eq(schema.projectAccessGrants.projectId, input.projectId),
        or(
          eq(schema.projectAccessGrants.userId, input.userId),
          inArray(schema.projectAccessGrants.teamId, userTeamIds),
        ),
      ),
    );

  return rows
    .filter((row) => isProjectGrantRole(row.role))
    .map((row) => ({ role: row.role, locales: row.locales ?? [] }));
}

/**
 * How a person reaches a project they can see: in full (org-wide, or through the owning team),
 * or in part: through grants, or an owning team limited to some languages.
 */
export type ProjectAccessLevel = { kind: "full" } | { kind: "grant"; scope: ProjectGrantScope };

/**
 * Whether the person is in the team that owns the project (or the default team for a project
 * with none), and the languages the project limits that team to. Empty means every language.
 */
async function loadOwningTeamAccess(input: {
  organizationId: string;
  userId: string;
  projectId: string;
}): Promise<{ inOwningTeam: boolean; locales: string[] }> {
  // A join and not `exists (…)` in the select: Drizzle leaves the table out of the columns there when
  // a query reads one table, so a subquery's own `team_id` would stand in for the project's.
  const [row] = await db
    .select({
      membershipId: schema.teamMemberships.id,
      locales: schema.projects.owningTeamLocales,
    })
    .from(schema.projects)
    .leftJoin(
      schema.teams,
      and(
        eq(schema.teams.organizationId, schema.projects.organizationId),
        or(
          eq(schema.teams.id, schema.projects.teamId),
          and(isNull(schema.projects.teamId), eq(schema.teams.slug, "default")),
        ),
      ),
    )
    .leftJoin(
      schema.teamMemberships,
      and(
        eq(schema.teamMemberships.teamId, schema.teams.id),
        eq(schema.teamMemberships.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  return { inOwningTeam: Boolean(row?.membershipId), locales: row?.locales ?? [] };
}

/**
 * The access level for a project the caller already passed `canAccessProject` on. Org-wide
 * roles get `full`, and so do owning-team members unless the project limits the owning team to
 * some languages: then they read, translate and approve in those languages (plus what their
 * grants add) and still manage the project as a whole. Anyone else is there through grants.
 *
 * Keep in step with `loadProjectGrantScope` in apps/go-svc/project-access.go.
 */
export async function resolveProjectAccessLevel(input: {
  organizationId: string;
  userId: string;
  projectId: string;
  workspaceRole: OrganizationMembershipRole;
  organizationWide: boolean;
}): Promise<ProjectAccessLevel> {
  if (input.organizationWide) {
    return { kind: "full" };
  }
  const owningTeam = await loadOwningTeamAccess(input);
  if (owningTeam.inOwningTeam && owningTeam.locales.length === 0) {
    return { kind: "full" };
  }
  const entries = await loadProjectGrantEntries(input);
  if (!owningTeam.inOwningTeam) {
    return { kind: "grant", scope: buildProjectGrantScope(input.workspaceRole, entries) };
  }
  return {
    kind: "grant",
    scope: keepOwningTeamManagement(
      input.workspaceRole,
      buildProjectGrantScope(input.workspaceRole, [
        ...entries,
        { role: "manager", locales: owningTeam.locales },
      ]),
    ),
  };
}
