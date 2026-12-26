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

import { and, eq, inArray } from "drizzle-orm";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { waitsForApproval, type SyncPush } from "@/lib/projects/content-sync/sync-push";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

import { IterableApiError, isIterableNotFound, type IterableClient } from "./client";
import {
  hashIterableContent,
  hashIterableText,
  isIterableTextHash,
  translateIterableContent,
  type IterableFields,
} from "./content";
import { loadIterableAutomationClient } from "./credentials";
import { selectInScopeIterableMappings } from "./discover-scope";
import {
  canReplaceIterableText,
  DEFAULT_ITERABLE_EXISTING_TRANSLATION_POLICY,
  isIterableExistingTranslationPolicy,
  type IterableExistingTranslationPolicy,
} from "./existing-translation-policy";
import { mapProjectLocalesToIterable } from "./locale";
import {
  findIterableLocalizedCopy,
  needsIterableLocalizedCopy,
  prepareIterableLocalizedCopy,
  type IterableSyncState,
} from "./localized-copy";
import { readIterableLocale, type IterableLocale } from "./remote";
import { iterableSnippetLocaleCopyName } from "./source-path";

const logger = createLogger("push-iterable-templates");

const MAX_WARNINGS = 20;

export type PushIterableTemplatesResult = {
  pushedLocales: number;
  skippedLocales: number;
  failedLocales: number;
  itemsProcessed: number;
  warnings: string[];
};

export function readIterablePushSourcePaths(
  inputSnapshot: Record<string, unknown> | null | undefined,
): string[] | undefined {
  const raw = inputSnapshot?.sourcePaths;
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw.filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
}

async function loadSourceContent(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
}): Promise<string | null> {
  const latest = await getLatestRepositorySourceFileVersion(input);
  if (!latest) {
    return null;
  }
  const stored = await getStoredFileContent({
    organizationId: input.organizationId,
    projectId: input.projectId,
    fileId: latest.storedFileId,
  });
  return stored.content.toString("utf8");
}

/** Reads a setting of the language, or else of the source template. */
async function readWithSourceFallback<T>(
  read: (templateId: number, locale?: string) => Promise<T>,
  input: { templateId: string; sourceId: string; locale: string },
): Promise<T> {
  try {
    return await read(Number(input.templateId), input.locale);
  } catch (error) {
    if (!isIterableNotFound(error)) {
      throw error;
    }
  }
  return read(Number(input.sourceId));
}

async function writeIterableLocale(input: {
  client: IterableClient;
  state: IterableSyncState;
  templateId: string;
  locale: IterableLocale;
  fields: IterableFields;
}): Promise<void> {
  const { client, state, fields, locale } = input;
  const target = { templateId: Number(input.templateId), locale: locale.code };
  const from = { templateId: input.templateId, sourceId: state.sourceId, locale: locale.code };
  switch (state.resourceKind) {
    case "email": {
      const { fromName } = await readWithSourceFallback(client.getEmailTemplate, from);
      await client.updateEmailTemplate({
        ...target,
        subject: fields.subject,
        preheaderText: fields.preheaderText,
        html: fields.html,
        plainText: fields.plainText,
        fromName,
      });
      return;
    }
    case "in_app": {
      const current = await readWithSourceFallback(client.getInAppTemplate, from);
      const saveToInbox = current.inboxMetadata?.saveToInbox;
      const inboxMetadata = {
        ...(fields.title?.trim() ? { title: fields.title } : {}),
        ...(fields.subtitle?.trim() ? { subtitle: fields.subtitle } : {}),
        ...(fields.icon?.trim() ? { icon: fields.icon } : {}),
        ...(saveToInbox === undefined ? {} : { saveToInbox }),
      };
      await client.updateInAppTemplate({
        ...target,
        html: fields.html,
        ...(Object.keys(inboxMetadata).length > 0 ? { inboxMetadata } : {}),
      });
      return;
    }
    case "push":
      await client.updatePushTemplate({
        ...target,
        title: fields.title,
        message: fields.message,
      });
      return;
    case "sms":
      await client.updateSmsTemplate({ ...target, message: fields.message });
      return;
    case "snippet": {
      const source = await client.getSnippet(state.sourceId);
      await client.putSnippet(iterableSnippetLocaleCopyName(state.sourceId, locale.projectLocale), {
        content: fields.content,
        variables: source.variables ?? [],
      });
    }
  }
}

async function saveSyncState(
  state: IterableSyncState,
  values: Partial<typeof schema.iterableTemplateSyncStates.$inferInsert>,
): Promise<void> {
  await db
    .update(schema.iterableTemplateSyncStates)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(schema.iterableTemplateSyncStates.id, state.id));
}

/** Pushes one language. Answers with the reason when it does not. */
async function pushLocale(input: {
  client: IterableClient;
  state: IterableSyncState;
  /** The template that gets the translations, or null when there is no copy yet. */
  templateId: string | null;
  prepareTemplate: () => Promise<string>;
  locale: IterableLocale;
  sourceContent: string;
  approved: Record<string, string>;
  policy: IterableExistingTranslationPolicy;
  onRemoteNewer: () => void;
}): Promise<{ skipped: string } | null> {
  const { client, state, locale } = input;
  const kind = state.resourceKind;
  const remote = input.templateId
    ? await readIterableLocale(client, kind, input.templateId, locale)
    : null;
  const fields = translateIterableContent({
    kind,
    sourceContent: input.sourceContent,
    sourceTokens: state.handlebarsTokens,
    approved: input.approved,
    remote,
  });
  const contentHash = hashIterableContent(JSON.stringify(fields));
  if (remote) {
    const lastPushHash = state.lastPushContentHash[locale.code];
    const isOurs = lastPushHash !== undefined;
    const seenHash = state.importedTranslationHashes[locale.code];
    const isUnchanged = isIterableTextHash(seenHash)
      ? seenHash === hashIterableText(kind, remote)
      : isOurs;
    if (isUnchanged && lastPushHash === contentHash) {
      return { skipped: "nothing changed since the last push." };
    }
    if (!canReplaceIterableText({ policy: input.policy, isOurs, isUnchanged })) {
      input.onRemoteNewer();
      return {
        skipped:
          "Iterable has a translation that was not written by Hyperlocalise. To replace it, set Existing translations to Overwrite all languages.",
      };
    }
  }

  const templateId = await input.prepareTemplate();
  await writeIterableLocale({ client, state, templateId, locale, fields });
  state.lastPushContentHash = { ...state.lastPushContentHash, [locale.code]: contentHash };
  state.importedTranslationHashes = {
    ...state.importedTranslationHashes,
    [locale.code]: hashIterableText(kind, fields),
  };
  await saveSyncState(state, {
    lastPushContentHash: state.lastPushContentHash,
    importedTranslationHashes: state.importedTranslationHashes,
    lastPushedAt: new Date(),
  });
  return null;
}

function describePushError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return error instanceof IterableApiError && error.status === 400
    ? `Iterable refused this language. Check that it is under Project Settings in Iterable. (${message})`
    : message;
}

export async function runPushIterableTemplates(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: string[];
  /** Set when a sync runs the push. */
  sync?: SyncPush;
}): Promise<PushIterableTemplatesResult> {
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
  if (!project) {
    throw new Error("iterable_native_project_required");
  }
  const { locales, unmappedProjectTargets } = mapProjectLocalesToIterable({
    projectSourceLocale: project.sourceLocale ?? "en",
    projectTargetLocales: project.targetLocales ?? [],
    configuredSourceLocale: config.sourceLocale,
  });
  for (const locale of unmappedProjectTargets) {
    input.sync?.onSkipped("locale_unmapped", locale);
  }

  const states = schema.iterableTemplateSyncStates;
  const allStates = await db
    .select()
    .from(states)
    .where(
      and(
        eq(states.organizationId, input.organizationId),
        eq(states.automationId, input.automation.id),
        eq(states.projectId, projectId),
        inArray(states.status, ["active", "push_failed"]),
      ),
    );
  const selectedPaths = input.sourcePaths?.length ? new Set(input.sourcePaths) : null;
  const inScope = selectInScopeIterableMappings(allStates, {
    ...config,
    onlyChosen: Boolean(input.sync),
  }).filter((state) => !selectedPaths || selectedPaths.has(state.sourcePath));

  const policy = isIterableExistingTranslationPolicy(config.existingTranslationPolicy)
    ? config.existingTranslationPolicy
    : DEFAULT_ITERABLE_EXISTING_TRANSLATION_POLICY;
  const translationService = new ProjectTranslationService();
  const result: PushIterableTemplatesResult = {
    pushedLocales: 0,
    skippedLocales: 0,
    failedLocales: 0,
    itemsProcessed: inScope.length,
    warnings: [],
  };
  const warn = (message: string) => {
    if (result.warnings.length < MAX_WARNINGS && !result.warnings.includes(message)) {
      result.warnings.push(message);
    }
  };

  for (const state of inScope) {
    const sourceContent = await loadSourceContent({
      organizationId: input.organizationId,
      projectId,
      sourcePath: state.sourcePath,
    });
    if (!sourceContent) {
      result.failedLocales += locales.length;
      warn(`${state.sourceName}: the project has no imported file.`);
      continue;
    }

    const usesCopy = needsIterableLocalizedCopy(state);
    let templateId: string | null = usesCopy ? null : state.sourceId;
    let isCopyLoaded = !usesCopy;
    let isCopyReady = !usesCopy;
    let lastError: string | null = null;
    for (const locale of locales) {
      const label = `${state.sourceName} [${locale.code}]`;
      try {
        const approved = await translationService.loadAsPrefilledEntries({
          organizationId: input.organizationId,
          projectId,
          sourcePath: state.sourcePath,
          targetLocale: locale.projectLocale,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        if (waitsForApproval(input.sync, approved, locale.projectLocale)) {
          result.skippedLocales += 1;
          continue;
        }
        if (approved.translatedKeyCount === 0) {
          result.skippedLocales += 1;
          warn(`${label}: no approved translations.`);
          continue;
        }
        if (!isCopyLoaded) {
          templateId = await findIterableLocalizedCopy(client, state);
          isCopyLoaded = true;
        }
        const outcome = await pushLocale({
          client,
          state,
          templateId,
          prepareTemplate: async () => {
            if (!isCopyReady) {
              templateId = await prepareIterableLocalizedCopy(
                client,
                state,
                sourceContent,
                templateId,
              );
              isCopyReady = true;
            }
            return templateId!;
          },
          locale,
          sourceContent,
          approved: approved.prefilled,
          policy,
          onRemoteNewer: () => input.sync?.onSkipped("remote_newer", locale.projectLocale),
        });
        if (outcome) {
          result.skippedLocales += 1;
          warn(`${label}: ${outcome.skipped}`);
        } else {
          result.pushedLocales += 1;
        }
      } catch (error) {
        lastError = describePushError(error);
        logger.warn(
          { sourceId: state.sourceId, locale: locale.code, error: lastError },
          "iterable push locale failed",
        );
        result.failedLocales += 1;
        warn(`${label}: ${lastError}`);
      }
    }
    await saveSyncState(state, {
      status: lastError ? "push_failed" : "active",
      lastError: lastError ? { message: lastError } : null,
    });
  }

  return result;
}
