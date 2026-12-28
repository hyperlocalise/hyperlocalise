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
import { asc, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

/** The columns that projects and project templates both have. */
const SHARED_SETTINGS = [
  "translationContext",
  "sourceLocale",
  "targetLocales",
  "teamId",
  "defaultJobTemplateId",
  "automaticallyGroupIdenticalStrings",
  "sourceTextEditable",
  "sourceReviewRequired",
  "approvedTranslationsOnSourceChange",
  "deliveryRequirement",
  "pretranslationMemoryThreshold",
  "pretranslationConfirmExactMatches",
  "pretranslationLockExactMatches",
  "pretranslationAiFill",
  "pretranslationStrictTerminology",
  "pretranslationMemoryExamples",
  "qaCheckPolicy",
  "qaScoringPolicy",
  "placeholderPatterns",
] as const;

type SharedSettings = Record<(typeof SHARED_SETTINGS)[number], unknown>;

function pickSettings(row: SharedSettings) {
  return Object.fromEntries(SHARED_SETTINGS.map((name) => [name, row[name]])) as SharedSettings;
}

/** What a template gives new projects. A null QA policy means the project default. */
export async function readTemplateSettings(templateId: string) {
  const [template] = await db
    .select()
    .from(schema.projectTemplates)
    .where(eq(schema.projectTemplates.id, templateId));
  if (!template) {
    throw new Error(`E2E project template not found: ${templateId}`);
  }
  const memories = await db
    .select({ id: schema.projectTemplateMemories.memoryId })
    .from(schema.projectTemplateMemories)
    .where(eq(schema.projectTemplateMemories.templateId, templateId))
    .orderBy(asc(schema.projectTemplateMemories.priority));
  const glossaries = await db
    .select({ id: schema.projectTemplateGlossaries.glossaryId })
    .from(schema.projectTemplateGlossaries)
    .where(eq(schema.projectTemplateGlossaries.templateId, templateId))
    .orderBy(asc(schema.projectTemplateGlossaries.priority));
  return {
    ...pickSettings(template),
    description: template.projectDescription,
    memoryIds: memories.map(({ id }) => id),
    glossaryIds: glossaries.map(({ id }) => id),
  };
}

/** What a project has now, to compare with `readTemplateSettings`. */
export async function readProjectSettings(projectId: string) {
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  if (!project) {
    throw new Error(`E2E project not found: ${projectId}`);
  }
  const memories = await db
    .select({ id: schema.projectMemories.memoryId })
    .from(schema.projectMemories)
    .where(eq(schema.projectMemories.projectId, projectId))
    .orderBy(asc(schema.projectMemories.priority));
  const glossaries = await db
    .select({ id: schema.projectGlossaries.glossaryId })
    .from(schema.projectGlossaries)
    .where(eq(schema.projectGlossaries.projectId, projectId))
    .orderBy(asc(schema.projectGlossaries.priority));
  return {
    ...pickSettings(project),
    description: project.description,
    memoryIds: memories.map(({ id }) => id),
    glossaryIds: glossaries.map(({ id }) => id),
  };
}

/** The templates of a workspace as `{ id, name }`, by name. */
export async function readTemplates(organizationId: string) {
  return db
    .select({ id: schema.projectTemplates.id, name: schema.projectTemplates.name })
    .from(schema.projectTemplates)
    .where(eq(schema.projectTemplates.organizationId, organizationId))
    .orderBy(asc(schema.projectTemplates.name));
}

/** How many files, strings and jobs a project has. */
export async function countProjectContent(projectId: string) {
  return {
    files: await db.$count(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.projectId, projectId),
    ),
    strings: await db.$count(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.projectId, projectId),
    ),
    jobs: await db.$count(schema.jobs, eq(schema.jobs.projectId, projectId)),
  };
}
