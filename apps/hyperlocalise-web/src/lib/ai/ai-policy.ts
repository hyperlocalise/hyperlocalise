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
import { and, eq, type SQL, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

import { AI_DISABLED_CODE, type AiDisabledBy, aiDisabledMessage } from "./ai-disabled";

export { AI_DISABLED_CODE, type AiDisabledBy, aiDisabledMessage };

/**
 * The widest switch that has AI off for a project, or for the workspace alone when `projectId` is
 * null or is a project of a connected TMS, which has no switch of its own. Null means AI is on.
 *
 * Admins switch AI off so that none of their content reaches a model, whoever runs it and whoever
 * pays for it. Off wins: AI runs on a project only when its workspace, its owning team and the
 * project itself all leave it on. go-svc and the Lambdas read the same columns in
 * internal/aipolicy. A caller that gets an error must not call a model.
 */
export async function readAiDisabledBy(input: {
  organizationId: string;
  projectId: string | null;
}): Promise<AiDisabledBy | null> {
  const [row] = await db
    .select({
      workspace: schema.organizations.aiDisabled,
      team: schema.teams.aiDisabled,
      project: schema.projects.aiDisabled,
    })
    .from(schema.organizations)
    .leftJoin(
      schema.projects,
      and(
        eq(schema.projects.organizationId, schema.organizations.id),
        eq(schema.projects.id, input.projectId ?? ""),
      ),
    )
    .leftJoin(schema.teams, eq(schema.teams.id, schema.projects.teamId))
    .where(eq(schema.organizations.id, input.organizationId))
    .limit(1);
  if (row?.workspace) return "workspace";
  if (row?.team) return "team";
  if (row?.project) return "project";
  return null;
}

export class AiDisabledError extends Error {
  readonly code = AI_DISABLED_CODE;

  constructor(readonly disabledBy: AiDisabledBy) {
    super(aiDisabledMessage(disabledBy));
    this.name = "AiDisabledError";
  }
}

/** Throws `AiDisabledError` when AI is switched off. For code about to build or call a model. */
export async function assertAiSwitchedOn(input: {
  organizationId: string;
  projectId: string | null;
}): Promise<void> {
  const disabledBy = await readAiDisabledBy(input);
  if (disabledBy) throw new AiDisabledError(disabledBy);
}

/**
 * The widest switch that has AI off for any of these projects, or for a project that one of these
 * stored files or jobs belongs to. Null when AI is on for all of them. For work that puts content
 * of several projects into one model call.
 */
export async function readAiDisabledByAny(input: {
  organizationId: string;
  projectIds: readonly string[];
  fileIds: readonly string[];
  jobIds: readonly string[];
}): Promise<AiDisabledBy | null> {
  const ids = (values: readonly string[]) => sql`any(${sql.param([...values])}::text[])`;
  const [row] = await db
    .select({
      workspace: schema.organizations.aiDisabled,
      team: sql<boolean>`coalesce(bool_or(${schema.teams.aiDisabled}), false)`,
      project: sql<boolean>`coalesce(bool_or(${schema.projects.aiDisabled}), false)`,
    })
    .from(schema.organizations)
    .leftJoin(
      schema.projects,
      and(
        eq(schema.projects.organizationId, schema.organizations.id),
        sql`(
          ${schema.projects.id} = ${ids(input.projectIds)}
          or ${schema.projects.id} in (
            select file.project_id from ${schema.storedFiles} file
            where file.organization_id = ${input.organizationId} and file.id = ${ids(input.fileIds)}
          )
          or ${schema.projects.id} in (
            select job.project_id from ${schema.jobs} job
            where job.organization_id = ${input.organizationId} and job.id = ${ids(input.jobIds)}
          )
        )`,
      ),
    )
    .leftJoin(schema.teams, eq(schema.teams.id, schema.projects.teamId))
    .where(eq(schema.organizations.id, input.organizationId))
    .groupBy(schema.organizations.id);
  if (row?.workspace) return "workspace";
  if (row?.team) return "team";
  if (row?.project) return "project";
  return null;
}

/** `assertAiSwitchedOn` for a queued job about to call a model: AI may have been switched off since. */
export async function assertAiSwitchedOnForJob(jobId: string): Promise<void> {
  const [job] = await db
    .select({ organizationId: schema.jobs.organizationId, projectId: schema.jobs.projectId })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId))
    .limit(1);
  if (!job?.organizationId) throw new Error(`job ${jobId} has no organization`);
  await assertAiSwitchedOn({ organizationId: job.organizationId, projectId: job.projectId });
}

/**
 * True in SQL for a project whose content no model may see: its workspace, its owning team or the
 * project itself has AI off. `projectId` is a column of the query, or a reference to one.
 */
export function projectAiOffSql(projectId: SQL | typeof schema.projects.id): SQL {
  return sql`exists (
    select 1 from ${schema.projects} ai_project
    join ${schema.organizations} ai_organization on ai_organization.id = ai_project.organization_id
    left join ${schema.teams} ai_team on ai_team.id = ai_project.team_id
    where ai_project.id = ${projectId}
      and (ai_project.ai_disabled or ai_organization.ai_disabled or coalesce(ai_team.ai_disabled, false))
  )`;
}

/**
 * True in SQL for a resource that only projects with AI off use. One that a project with AI on uses
 * too is shared on purpose, and one no project uses belongs to the workspace, so agents and MCP
 * clients still read both.
 */
function onlyAiOffProjectsUseSql(links: SQL, matches: SQL): SQL {
  return sql`(
    exists (select 1 from ${links} link where ${matches})
    and not exists (
      select 1 from ${links} link where ${matches} and not ${projectAiOffSql(sql`link.project_id`)}
    )
  )`;
}

/** For a query of glossaries: true for those no model may read. */
export function glossaryHiddenFromAiSql(): SQL {
  return onlyAiOffProjectsUseSql(
    sql`${schema.projectGlossaries}`,
    sql`link.glossary_id = ${schema.glossaries.id}`,
  );
}

/** For a query of translation memories: true for those no model may read. */
export function memoryHiddenFromAiSql(): SQL {
  return onlyAiOffProjectsUseSql(
    sql`${schema.projectMemories}`,
    sql`link.memory_id = ${schema.memories.id}`,
  );
}

/** For a query of spelling dictionaries: true for those no model may read. */
export function dictionaryHiddenFromAiSql(): SQL {
  return onlyAiOffProjectsUseSql(
    sql`${schema.projectSpellcheckDictionaries}`,
    sql`link.library_id = ${schema.spellcheckDictionaries.id}`,
  );
}

/** For a query of guideline documents: true for those no model may read. */
export function guidelineHiddenFromAiSql(): SQL {
  const attached = onlyAiOffProjectsUseSql(
    sql`${schema.guidelineDocumentProjects}`,
    sql`link.document_id = ${schema.guidelineDocuments.id}`,
  );
  return sql`(${attached} or ${projectAiOffSql(sql`${schema.guidelineDocuments.projectId}`)})`;
}
