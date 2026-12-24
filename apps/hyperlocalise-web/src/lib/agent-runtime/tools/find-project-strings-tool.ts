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
import { and, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";

import { defineAgentTool } from "@/agents/_runtime/define-agent-tool";
import { resolveCallerProjectAccessLevel } from "@/api/auth/team-access";
import { contentEditorSegmentShareParam } from "@/components/content-editor/segment/content-editor-segment-share-link";
import type { ToolContext } from "@/lib/agent-contracts/tool-context";
import {
  apiAuthContextFromToolContext,
  toolAccessibleProjectsWhere,
} from "@/lib/agent-runtime/tools/tool-access";
import { schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  grantScopeAllowsAny,
  grantScopeAllowsLocale,
} from "@/lib/projects/access/project-grant-policy";
import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";
import {
  getProjectTranslationsByKeyIds,
  listProjectTranslationKeysForProject,
} from "@/lib/projects/translations/project-translation-service";

const MAX_TEXTS = 8;
/** Searched when the conversation has no project: those changed last. */
const MAX_PROJECTS = 8;
const MAX_MATCHES_PER_TEXT = 5;
/** Read before ranking, so an exact match is not lost among longer strings that contain it. */
const CANDIDATES_PER_TEXT = 200;

const inputSchema = z.object({
  texts: z
    .array(z.string().trim().min(1).max(500))
    .min(1)
    .max(MAX_TEXTS)
    .describe(
      "The texts to look for, each as it is shown in the product. Leave out values such as names and numbers, which are placeholders in the string.",
    ),
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
    .describe("The project to search. Leave it out to search the projects the person can open."),
  targetLocale: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .optional()
    .describe(
      "BCP-47 tag of a translation language. Set it when the texts are translations, or to get each string's translation.",
    ),
});

type FindProjectStringsInput = z.infer<typeof inputSchema>;

/** One line, as a string is stored: a picture breaks its text wherever the layout does. */
function normalizeText(text: string) {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

async function findProjects(ctx: ToolContext, projectId: string | null) {
  const accessible = await toolAccessibleProjectsWhere({ ...ctx, includeProjectGrants: true });
  const where: SQL | undefined = projectId
    ? and(accessible, eq(schema.projects.id, projectId))
    : accessible;
  return ctx.db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      targetLocales: schema.projects.targetLocales,
      organizationSlug: schema.organizations.slug,
    })
    .from(schema.projects)
    .innerJoin(schema.organizations, eq(schema.projects.organizationId, schema.organizations.id))
    .where(where)
    .orderBy(desc(schema.projects.updatedAt))
    .limit(projectId ? 1 : MAX_PROJECTS);
}

type FoundProject = Awaited<ReturnType<typeof findProjects>>[number];

/** The languages of the project the person may read. */
async function readableLocales(ctx: ToolContext, project: FoundProject) {
  const access = await resolveCallerProjectAccessLevel(
    apiAuthContextFromToolContext(ctx),
    project.id,
  );
  const locales = project.targetLocales;
  if (access.kind === "full") return { canRead: true, locales };
  return {
    canRead: grantScopeAllowsAny(access.scope, "read"),
    locales: locales.filter((locale) => grantScopeAllowsLocale(access.scope, "read", locale)),
  };
}

function editorUrl(
  project: FoundProject,
  string: { key: string; sourcePath: string },
  locale: string | undefined,
) {
  if (!project.organizationSlug || !locale || !env.HYPERLOCALISE_PUBLIC_APP_URL) return null;
  const url = new URL(
    buildProjectSourceFileContentEditorHref(
      project.organizationSlug,
      project.id,
      string.sourcePath,
      locale,
    ),
    env.HYPERLOCALISE_PUBLIC_APP_URL,
  );
  url.searchParams.set(contentEditorSegmentShareParam, string.key);
  return url.toString();
}

async function searchProject(
  ctx: ToolContext,
  project: FoundProject,
  input: { texts: string[]; targetLocale?: string },
) {
  const { canRead, locales } = await readableLocales(ctx, project);
  if (!canRead) return [];
  const targetLocale =
    input.targetLocale && locales.includes(input.targetLocale) ? input.targetLocale : undefined;
  const scope = { organizationId: ctx.organizationId, projectId: project.id };

  const matches = [];
  for (const text of input.texts) {
    const candidates = await listProjectTranslationKeysForProject({
      ...scope,
      targetLocale,
      search: text,
      limit: CANDIDATES_PER_TEXT,
    });
    if (candidates.length === 0) continue;

    const translations = targetLocale
      ? await getProjectTranslationsByKeyIds({
          ...scope,
          targetLocale,
          translationKeyIds: candidates.map(({ id }) => id),
        })
      : [];
    const translationById = new Map(translations.map((row) => [row.translationKeyId, row]));
    const wanted = text.toLowerCase();
    const ranked = candidates
      .map((string) => {
        const translation = translationById.get(string.id);
        const isExact = [string.sourceText, translation?.text ?? ""].some(
          (value) => normalizeText(value).toLowerCase() === wanted,
        );
        return { string, translation, isExact };
      })
      .sort(
        (a, b) =>
          Number(b.isExact) - Number(a.isExact) ||
          a.string.sourceText.length - b.string.sourceText.length,
      )
      .slice(0, MAX_MATCHES_PER_TEXT);

    for (const { string, translation, isExact } of ranked) {
      matches.push({
        text,
        match: isExact ? ("exact" as const) : ("partial" as const),
        projectId: project.id,
        projectName: project.name,
        stringId: string.id,
        key: string.key,
        sourceText: string.sourceText,
        sourcePath: string.sourcePath,
        context: string.context,
        maxLength: string.maxLength,
        ...(targetLocale
          ? {
              targetLocale,
              translation: translation?.text ?? null,
              translationStatus: translation?.status ?? null,
            }
          : {}),
        url: editorUrl(project, string, targetLocale ?? locales[0]),
      });
    }
  }
  return matches;
}

/** Finds the strings behind texts someone sees, for example in a screenshot of the product. */
export function createFindProjectStringsTool(ctx: ToolContext) {
  return defineAgentTool({
    description:
      "Find the strings of a Hyperlocalise project by the text shown in the product. Searches source texts, keys and context, and the translations of targetLocale when it is set. Returns each string's key, file, context, maximum length and a link to it.",
    inputSchema,
    execute: async (input: FindProjectStringsInput) => {
      const projectId = input.projectId ?? ctx.projectId;
      const projects = await findProjects(ctx, projectId);
      if (projects.length === 0) {
        return {
          success: false as const,
          error: projectId
            ? "Project not found or not accessible."
            : "The person has no project they can open.",
        };
      }

      const texts = [...new Set(input.texts.map(normalizeText))];
      const strings = [];
      for (const project of projects) {
        strings.push(...(await searchProject(ctx, project, { ...input, texts })));
      }
      const found = new Set(strings.map(({ text }) => text));
      return {
        success: true as const,
        searchedProjects: projects.map(({ id, name }) => ({ id, name })),
        strings,
        notFound: texts.filter((text) => !found.has(text)),
      };
    },
  });
}
