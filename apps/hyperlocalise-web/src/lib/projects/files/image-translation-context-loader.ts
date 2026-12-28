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
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { resolveWorkspaceKnowledgeFlag } from "@/lib/flags/workspace-flags";
import {
  FILE_TRANSLATION_GLOSSARY_PAIR_LIMIT,
  listGlossaryTermsForProject,
} from "@/lib/glossary/query-glossary-terms";
import { projectSearchesGuidelines } from "@/lib/knowledge-memory/live-project-guidelines";
import { buildImageTranslationContextLines } from "@/lib/projects/files/image-translation-context";
import { loadTranslationGuidelines } from "@/lib/translation/context";

/**
 * Loads the project's translation context, workspace guidelines (style guide), and
 * attached glossary terms for interactive image regeneration and URL-backed image
 * localization so they match file-translation image jobs.
 */
export async function loadProjectImageTranslationContextLines(input: {
  organizationId: string;
  projectId: string;
  targetLocale: string;
  sourceLocale?: string | null;
  instructions?: string | null;
  /**
   * Reads the text in the source image, which guidelines are matched against. It is a model call,
   * so it runs only when the project has guidelines to match. Empty when the text can't be read.
   */
  readSourceText: () => Promise<string>;
}): Promise<string[]> {
  const [project] = await db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      organizationId: schema.projects.organizationId,
      sourceLocale: schema.projects.sourceLocale,
      translationContext: schema.projects.translationContext,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!project) {
    return [];
  }

  const effectiveSourceLocale = input.sourceLocale?.trim() || project.sourceLocale?.trim() || "";
  const knowledgeMemoryEnabled = await resolveWorkspaceKnowledgeFlag({
    organizationId: project.organizationId,
  }).catch(() => false);

  const loadGuidelines = async () => {
    const sourceText = (await projectSearchesGuidelines({
      organizationId: project.organizationId,
      projectId: project.id,
    }))
      ? await input.readSourceText()
      : "";
    return loadTranslationGuidelines({
      project: {
        id: project.id,
        name: project.name,
        organizationId: project.organizationId,
        translationContext: project.translationContext,
      },
      sourceLocale: effectiveSourceLocale || "en-US",
      targetLocales: [input.targetLocale],
      sourceText,
    });
  };

  const [glossaryTerms, guidelines] = await Promise.all([
    effectiveSourceLocale
      ? listGlossaryTermsForProject({
          organizationId: project.organizationId,
          projectId: project.id,
          sourceLocale: effectiveSourceLocale,
          targetLocales: [input.targetLocale],
          maxPairs: FILE_TRANSLATION_GLOSSARY_PAIR_LIMIT,
        }).catch(() => [])
      : Promise.resolve([]),
    knowledgeMemoryEnabled ? loadGuidelines().catch(() => null) : Promise.resolve(null),
  ]);

  return buildImageTranslationContextLines({
    context: {
      projectName: project.name,
      projectTranslationContext: project.translationContext,
      knowledgeMemory: guidelines?.text || null,
      glossaryTerms: glossaryTerms.map((term) => ({
        sourceTerm: term.sourceTerm,
        targetTerm: term.targetTerm,
        targetLocale: term.targetLocale,
        description: term.description,
        forbidden: term.forbidden,
        caseSensitive: term.caseSensitive,
        ...(term.exactFormOnly ? { exactFormOnly: true } : {}),
        ...(term.overriddenBy ? { overriddenBy: term.overriddenBy } : {}),
      })),
    },
    targetLocale: input.targetLocale,
    instructions: input.instructions,
  });
}
