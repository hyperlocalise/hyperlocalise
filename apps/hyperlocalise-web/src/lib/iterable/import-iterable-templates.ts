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

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { loadTranslationPresence } from "@/lib/marketing-emails/existing-translations";
import { openTranslationJobForImport } from "@/lib/marketing-emails/open-translation-job";
import {
  protectPersonalizationTags,
  saveEmailSourceFile,
} from "@/lib/marketing-emails/source-file";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

import type { IterableClient } from "./client";
import { ITERABLE_IMPORT_CONCURRENCY, ITERABLE_MESSAGE_MEDIUMS } from "./constants";
import { hashIterableContent, iterableContentType, serializeIterableContent } from "./content";
import { loadIterableAutomationClient } from "./credentials";
import {
  DEFAULT_ITERABLE_EXISTING_TRANSLATION_POLICY,
  isIterableExistingTranslationPolicy,
  type IterableExistingTranslationPolicy,
} from "./existing-translation-policy";
import { ITERABLE_HANDLEBARS_PATTERN } from "./handlebars";
import { mapProjectLocalesToIterable } from "./locale";
import { isIterableLocalizedCopyName } from "./localized-copy";
import { readIterableResource, type IterableLocale } from "./remote";
import { seedIterableLocales } from "./seed-iterable-locales";
import { buildIterableSourcePath, isIterableLocaleSuffixSnippetName } from "./source-path";
import type { IterableResourceKind } from "./types";

const logger = createLogger("import-iterable-templates");

const MAX_WARNINGS = 20;

export type ImportIterableTemplatesResult = {
  imported: number;
  skipped: number;
  failed: number;
  translationsImported: number;
  translationsSkipped: number;
  jobsCreated: number;
  jobIds: string[];
  unmappedProjectTargets: string[];
  warnings: string[];
};

const KIND_BY_MEDIUM = {
  Email: "email",
  InApp: "in_app",
  Push: "push",
  SMS: "sms",
} as const satisfies Record<(typeof ITERABLE_MESSAGE_MEDIUMS)[number], IterableResourceKind>;

type ImportItem = { kind: IterableResourceKind; id: string; name: string };

type ImportContext = {
  client: IterableClient;
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  projectId: string;
  workflowRunId?: string;
  sourceLocale: string;
  projectSourceLocale: string;
  locales: IterableLocale[];
  policy: IterableExistingTranslationPolicy;
};

function selectedIds(ids: readonly string[] | null | undefined): Set<string> {
  return new Set((ids ?? []).map((id) => id.trim()).filter((id) => id.length > 0));
}

/** What the automation imports, and a warning for each choice that is not there. */
async function listImportItems(input: {
  client: IterableClient;
  templateIds: Set<string>;
  snippetIds: Set<string>;
  onlyChosen?: boolean;
  locales: readonly IterableLocale[];
}): Promise<{ items: ImportItem[]; warnings: string[] }> {
  const [templates, snippets] = await Promise.all([
    Promise.all(ITERABLE_MESSAGE_MEDIUMS.map((medium) => input.client.listAllTemplates(medium))),
    input.client.listSnippets(),
  ]);
  const allTemplates: ImportItem[] = templates.flat().map((template) => ({
    kind: KIND_BY_MEDIUM[template.messageMedium],
    id: String(template.templateId),
    name: template.name,
  }));
  const localeSuffixes = input.locales.map((locale) => locale.projectLocale);
  const missingTemplates = [...input.templateIds].filter(
    (id) => !allTemplates.some((template) => template.id === id),
  );
  const missingSnippets = [...input.snippetIds].filter(
    (id) => !snippets.some((snippet) => snippet.name === id || String(snippet.id) === id),
  );
  return {
    items: [
      ...allTemplates.filter(
        (template) =>
          !isIterableLocalizedCopyName(template.name) &&
          ((!input.onlyChosen && input.templateIds.size === 0) ||
            input.templateIds.has(template.id)),
      ),
      ...snippets
        .filter(
          (snippet) =>
            !isIterableLocaleSuffixSnippetName(snippet.name, localeSuffixes) &&
            ((!input.onlyChosen && input.snippetIds.size === 0) ||
              input.snippetIds.has(snippet.name) ||
              input.snippetIds.has(String(snippet.id))),
        )
        // Iterable addresses a snippet by its name.
        .map((snippet): ImportItem => ({ kind: "snippet", id: snippet.name, name: snippet.name })),
    ],
    warnings: [
      ...missingTemplates.map((id) => `Template ${id} is not in Iterable any more.`),
      ...missingSnippets.map((id) => `Snippet ${id} is not in Iterable any more.`),
    ],
  };
}

/** The project's languages in which some text of a file has no approved translation. */
async function localesToTranslate(context: ImportContext, sourcePath: string): Promise<string[]> {
  const translationService = new ProjectTranslationService();
  const left: string[] = [];
  for (const { projectLocale } of context.locales) {
    const { isComplete } = await loadTranslationPresence({
      translationService,
      organizationId: context.organizationId,
      projectId: context.projectId,
      sourcePath,
      targetLocale: projectLocale,
    });
    if (!isComplete) {
      left.push(projectLocale);
    }
  }
  return left;
}

/**
 * Saves a template or snippet as a file, with the translations that Iterable has, and opens a job for
 * the languages that are left.
 */
async function importItem(context: ImportContext, item: ImportItem) {
  const { client, organizationId, automation, projectId } = context;
  const automationId = automation.id;
  const states = schema.iterableTemplateSyncStates;
  const [state] = await db
    .select()
    .from(states)
    .where(
      and(
        eq(states.organizationId, organizationId),
        eq(states.automationId, automationId),
        eq(states.resourceKind, item.kind),
        eq(states.sourceId, item.id),
      ),
    )
    .limit(1);
  const previous = state?.projectId === projectId ? state : null;

  const source = await readIterableResource(client, item.kind, item.id);
  const sourceName = source.name || item.name;
  const file = serializeIterableContent(item.kind, source.fields);
  const sourceContentHash = hashIterableContent(file.content);
  // An item keeps its file when it is renamed in Iterable, so its translations stay with it.
  const sourcePath = previous?.sourcePath ?? buildIterableSourcePath({ ...item, name: sourceName });

  const sourceFileId = await saveEmailSourceFile({
    organizationId,
    project: { id: projectId },
    sourcePath,
    content: file.content,
    contentType: iterableContentType(item.kind),
    uploadSurface: "iterable_automation",
    hash: sourceContentHash,
    sourceLocale: context.sourceLocale,
    workflowRunId: context.workflowRunId,
  });
  if (!sourceFileId) {
    throw new Error("could not save it as a file");
  }
  await protectPersonalizationTags({
    organizationId,
    projectId,
    sourcePath,
    pattern: ITERABLE_HANDLEBARS_PATTERN,
  });

  const cloneTemplateId = state?.cloneTemplateId ?? null;
  const seeds = await seedIterableLocales({
    client,
    organizationId,
    projectId,
    sourcePath,
    sourceContent: file.content,
    resourceKind: item.kind,
    sourceName,
    templateIds: cloneTemplateId ? [item.id, cloneTemplateId] : [item.id],
    locales: context.locales,
    policy: context.policy,
    importedHashes: previous?.importedTranslationHashes ?? {},
  });

  const values = {
    projectId,
    sourceName,
    sourcePath,
    sourceLocale: context.sourceLocale,
    sourceContentHash,
    editorKind: source.editorKind,
    handlebarsTokens: file.tokens,
    importedTranslationHashes: seeds.importedHashes,
    cloneTemplateId,
    status: "active" as const,
    lastError: null,
    lastImportedAt: new Date(),
  };
  await db
    .insert(states)
    .values({ organizationId, automationId, resourceKind: item.kind, sourceId: item.id, ...values })
    .onConflictDoUpdate({
      target: [states.organizationId, states.automationId, states.resourceKind, states.sourceId],
      set: { ...values, updatedAt: new Date() },
    });
  const job = await openTranslationJobForImport({
    automation,
    organizationId,
    projectId,
    sourceFileId,
    sourceLocale: context.projectSourceLocale,
    targetLocales: automation.toolConfig.createNativeTmsJob?.enabled
      ? await localesToTranslate(context, sourcePath)
      : [],
  });
  return { seeds, job };
}

export async function runImportIterableTemplates(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  /** Without anything chosen of a kind, brings in nothing of it, instead of all of it. */
  onlyChosen?: boolean;
  workflowRunId?: string;
}): Promise<ImportIterableTemplatesResult> {
  const config = input.automation.toolConfig.iterable;
  if (!config?.enabled || !config.workosUserId) {
    throw new Error("iterable_not_configured");
  }
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    throw new Error("iterable_project_required");
  }

  const loaded = await loadIterableAutomationClient({
    localOrganizationId: input.organizationId,
    workosUserId: config.workosUserId,
  });
  if (isErr(loaded)) {
    throw new Error(loaded.error.message, { cause: loaded.error.code });
  }
  const { client } = loaded.value;

  const [project] = await db
    .select({
      source: schema.projects.source,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project || project.source !== "native") {
    throw new Error("iterable_native_project_required");
  }

  const localeMapping = mapProjectLocalesToIterable({
    projectSourceLocale: project.sourceLocale ?? "en",
    projectTargetLocales: project.targetLocales ?? [],
    configuredSourceLocale: config.sourceLocale,
  });
  if (!localeMapping.sourceSuffix) {
    throw new Error("iterable_source_locale_unmapped");
  }
  const context: ImportContext = {
    client,
    organizationId: input.organizationId,
    automation: input.automation,
    projectId,
    workflowRunId: input.workflowRunId,
    sourceLocale: localeMapping.sourceSuffix,
    projectSourceLocale: project.sourceLocale?.trim() || "en",
    locales: localeMapping.locales,
    policy: isIterableExistingTranslationPolicy(config.existingTranslationPolicy)
      ? config.existingTranslationPolicy
      : DEFAULT_ITERABLE_EXISTING_TRANSLATION_POLICY,
  };

  const { items, warnings } = await listImportItems({
    client,
    templateIds: selectedIds(config.templateIds),
    snippetIds: selectedIds(config.snippetIds),
    onlyChosen: input.onlyChosen,
    locales: context.locales,
  });
  const result: ImportIterableTemplatesResult = {
    imported: 0,
    skipped: 0,
    failed: 0,
    translationsImported: 0,
    translationsSkipped: 0,
    jobsCreated: 0,
    jobIds: [],
    unmappedProjectTargets: localeMapping.unmappedProjectTargets,
    warnings,
  };

  await mapWithConcurrency(items, ITERABLE_IMPORT_CONCURRENCY, async (item) => {
    try {
      const { seeds, job } = await importItem(context, item);
      result.imported += 1;
      result.translationsImported += seeds.imported;
      result.translationsSkipped += seeds.skipped;
      result.warnings.push(...seeds.warnings);
      if (job.jobId) {
        result.jobsCreated += 1;
        result.jobIds.push(job.jobId);
      }
      if (job.warning) {
        result.warnings.push(`${item.name}: ${job.warning}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(
        { kind: item.kind, sourceId: item.id, error: message },
        "iterable template import failed",
      );
      result.failed += 1;
      result.warnings.push(`Could not import "${item.name}": ${message}`);
    }
  });
  result.warnings = [...new Set(result.warnings)].slice(0, MAX_WARNINGS);
  return result;
}
