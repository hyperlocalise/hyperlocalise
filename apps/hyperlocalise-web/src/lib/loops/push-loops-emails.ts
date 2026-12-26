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

import {
  isLoopsLanguageLabelUnsupportedError,
  isLoopsLegacyContentError,
  isLoopsNotFoundError,
  type LoopsClient,
  type LoopsEmailSettings,
} from "./client";
import { loadLoopsAutomationClient } from "./credentials";
import {
  hashLoopsContent,
  isLoopsLanguageCodeMismatch,
  loopsEmailCopyName,
  toLoopsLanguageCode,
} from "./html-envelope";
import {
  rememberLoopsCopy,
  resolveCampaignCopy,
  resolveTransactionalCopy,
} from "./push-copy-resolution";
import {
  type LoopsTranslation,
  missingLoopsSettings,
  translateLoopsEmail,
} from "./translate-email";

const logger = createLogger("push-loops-emails");

export type PushLoopsEmailsResult = {
  pushedLocales: number;
  skippedLocales: number;
  failedLocales: number;
  itemsProcessed: number;
  warnings: string[];
};

export function readLoopsPushSourcePaths(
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

async function loadSourceHtml(input: {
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

function resolvePushLocales(input: {
  automation: WorkspaceAutomationRecord;
  projectTargetLocales: readonly string[];
  sourceLocale: string;
}): string[] {
  const createJob = input.automation.toolConfig.createNativeTmsJob;
  const configured =
    createJob?.useProjectTargetLocales === false && createJob?.targetLocales?.length
      ? createJob.targetLocales
      : [...input.projectTargetLocales];
  return configured
    .map((locale) => locale.trim())
    .filter((locale) => locale && locale.toLowerCase() !== input.sourceLocale.toLowerCase());
}

type LoopsCopyText = { subject?: string; previewText?: string; lmx?: string };

/** Tells whether somebody changed a copy in Loops since a push left it. */
function hashCopy({ subject, previewText, lmx }: LoopsCopyText): string {
  return hashLoopsContent(JSON.stringify([subject ?? "", previewText ?? "", lmx ?? ""]));
}

/** Saves the copy. A team without translations cannot label it with a language, but gets its text. */
async function saveCopy(
  client: LoopsClient,
  update: Parameters<LoopsClient["updateEmailMessage"]>[0],
): Promise<{ languageProblem: string | null; saved: LoopsCopyText }> {
  try {
    const saved = await client.updateEmailMessage(update);
    return {
      saved,
      languageProblem:
        update.languageCode && isLoopsLanguageCodeMismatch(saved.languageCode, update.languageCode)
          ? "Loops kept another language"
          : null,
    };
  } catch (error) {
    if (!update.languageCode || !isLoopsLanguageLabelUnsupportedError(error)) {
      throw error;
    }
    const saved = await client.updateEmailMessage({ ...update, languageCode: undefined });
    return { saved, languageProblem: error instanceof Error ? error.message : String(error) };
  }
}

type PushLocaleInput = {
  client: LoopsClient;
  mapping: typeof schema.loopsEmailSyncStates.$inferSelect;
  locale: string;
  documentHtml: string;
  sourceLmx: string;
  /** Reads the email that the copy translates, for its sender and fallbacks. */
  loadSourceSettings: () => Promise<LoopsEmailSettings>;
  approved: Record<string, string>;
  pushWarning: (message: string) => void;
  sync?: SyncPush;
};

type PushLocaleOutcome = "pushed" | "skipped";

/**
 * Transactional copies stay unpublished. Workflow emails also land as unpublished transactional copies
 * named `{workflow} / {email} [{locale}]`, because Loops has no safe duplicate-workflow endpoint for
 * live triggers.
 */
async function pushLocale(input: PushLocaleInput): Promise<PushLocaleOutcome> {
  const { client, mapping, locale, pushWarning } = input;
  const copyName = loopsEmailCopyName(mapping.sourceName, locale);
  const skip = (problem: Extract<LoopsTranslation, { ok: false }>): PushLocaleOutcome => {
    pushWarning(
      problem.reason === "outdated"
        ? `${copyName}: skipped because the email was imported in an older form. Import it again, then push`
        : `${copyName}: skipped because the email has changed since this copy was made. Approve the other ` +
            `${problem.unapproved} texts, then push again`,
    );
    return "skipped";
  };
  // Without a copy to keep, only an outdated import stops the push. Do not make a copy for that.
  const fresh = translateLoopsEmail({ ...input, copy: null });
  if (!fresh.ok) {
    return skip(fresh);
  }

  const resolveCopy =
    mapping.resourceKind === "campaign" ? resolveCampaignCopy : resolveTransactionalCopy;
  const resolved = await resolveCopy({
    client,
    storedCopyId: mapping.localeCopyIds?.[locale],
    copyName,
    pushWarning,
  });
  const { copyId, emailMessageId, expectedRevisionId } = resolved;
  if (!copyId || !emailMessageId || !expectedRevisionId) {
    throw new Error("loops_copy_create_failed");
  }

  let copy: Awaited<ReturnType<LoopsClient["getEmailMessage"]>> | null = null;
  if (!resolved.created) {
    try {
      const message = await client.getEmailMessage(emailMessageId);
      // A push that failed after it made the copy leaves one without texts.
      copy = message.subject ? message : null;
    } catch (error) {
      if (isLoopsLegacyContentError(error)) {
        pushWarning(`${copyName}: skipped because Loops stores this copy in a legacy format`);
        return "skipped";
      }
      throw error;
    }
  }
  const translated = translateLoopsEmail({ ...input, copy });
  if (!translated.ok) {
    return skip(translated);
  }

  const { texts } = translated;
  const languageCode = toLoopsLanguageCode(locale) ?? undefined;
  const isSame =
    copy !== null &&
    copy.subject === texts.subject &&
    (copy.previewText || undefined) === (texts.previewText || undefined) &&
    copy.lmx === texts.lmx;
  if (input.sync && copy && !isSame && hashCopy(copy) !== mapping.lastPushContentHash?.[locale]) {
    input.sync.onSkipped("remote_newer", locale);
    pushWarning(`${copyName}: left as it is, because the copy was changed in Loops`);
    return "skipped";
  }
  let pushed: LoopsCopyText = copy ?? texts;
  if (!isSame) {
    const { languageProblem, saved } = await saveCopy(client, {
      emailMessageId,
      expectedRevisionId,
      ...texts,
      languageCode,
      settings: missingLoopsSettings(await input.loadSourceSettings(), copy),
    });
    // Loops may write the same email in another way than we sent it.
    pushed = saved.lmx ? saved : texts;
    if (languageProblem) {
      pushWarning(
        `${copyName}: pushed without a language label for ${locale}. Enable LLM translation in the ` +
          `Loops dashboard (Settings → Sending), then set the language there. (${languageProblem})`,
      );
    }
    if (!languageCode) {
      pushWarning(
        `${copyName}: pushed without a language label, because Loops has no two-letter code for ${locale}`,
      );
    }
  }
  await persistCopySuccess(mapping, locale, copyId, copyName, hashCopy(pushed));
  return isSame ? "skipped" : "pushed";
}

async function persistCopySuccess(
  mapping: typeof schema.loopsEmailSyncStates.$inferSelect,
  locale: string,
  copyId: string,
  copyName: string,
  contentHash: string,
): Promise<void> {
  rememberLoopsCopy(mapping, locale, copyId, copyName, contentHash);
  await db
    .update(schema.loopsEmailSyncStates)
    .set({
      localeCopyIds: mapping.localeCopyIds,
      localeCopyNames: mapping.localeCopyNames,
      lastPushContentHash: mapping.lastPushContentHash,
      lastPushedAt: mapping.lastPushedAt,
      status: "active",
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.loopsEmailSyncStates.id, mapping.id));
}

/** The settings of the email that is translated. A published email may be replaced since the import. */
async function loadLoopsSettings(
  client: LoopsClient,
  emailMessageId: string | null,
): Promise<LoopsEmailSettings> {
  if (!emailMessageId) {
    return {};
  }
  try {
    return await client.getEmailMessage(emailMessageId);
  } catch (error) {
    if (isLoopsNotFoundError(error) || isLoopsLegacyContentError(error)) {
      return {};
    }
    throw error;
  }
}

export async function runPushLoopsEmails(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: string[];
  /** Set when a sync runs the push. */
  sync?: SyncPush;
  workflowRunId?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<PushLoopsEmailsResult> {
  const loops = input.automation.toolConfig.loops;
  if (!loops?.enabled || !loops.workosUserId) {
    throw new Error("loops_not_configured");
  }
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    throw new Error("loops_project_required");
  }

  const loaded = await loadLoopsAutomationClient({
    localOrganizationId: input.organizationId,
    workosUserId: loops.workosUserId,
    fetchImpl: input.fetchImpl,
  });
  if (isErr(loaded)) {
    throw new Error(loaded.error.code);
  }

  const [project] = await db
    .select({
      id: schema.projects.id,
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
    throw new Error("loops_project_required");
  }

  const sourceLocale = loops.sourceLocale?.trim() || project.sourceLocale?.trim() || "en";
  const locales = resolvePushLocales({
    automation: input.automation,
    projectTargetLocales: project.targetLocales ?? [],
    sourceLocale,
  });

  const filters = [
    eq(schema.loopsEmailSyncStates.organizationId, input.organizationId),
    eq(schema.loopsEmailSyncStates.automationId, input.automation.id),
  ];
  if (input.sourcePaths?.length) {
    filters.push(inArray(schema.loopsEmailSyncStates.sourcePath, input.sourcePaths));
  }
  const saved = await db
    .select()
    .from(schema.loopsEmailSyncStates)
    .where(and(...filters));
  // An email that was taken out of a sync isn't sent any more.
  const chosen = new Set([...loops.transactionalIds, ...loops.campaignIds, ...loops.workflowIds]);
  const mappings =
    input.sync && chosen.size > 0
      ? saved.filter(({ sourceId, parentId }) => chosen.has(parentId ?? sourceId))
      : saved;

  const result: PushLoopsEmailsResult = {
    pushedLocales: 0,
    skippedLocales: 0,
    failedLocales: 0,
    itemsProcessed: mappings.length,
    warnings: [],
  };
  const pushWarning = (message: string) => {
    if (result.warnings.length < 20 && !result.warnings.includes(message)) {
      result.warnings.push(message);
    }
  };
  const translationService = new ProjectTranslationService();

  for (const mapping of mappings) {
    const label = mapping.sourceName || mapping.sourcePath;
    const sourceHtml = await loadSourceHtml({
      organizationId: input.organizationId,
      projectId,
      sourcePath: mapping.sourcePath,
    });
    if (!sourceHtml) {
      result.failedLocales += locales.length;
      pushWarning(`${label}: failed for ${locales.length} locales (no imported source file)`);
      continue;
    }
    const sourceLmx = mapping.sourceLmx || "";
    if (!sourceLmx) {
      result.failedLocales += locales.length;
      pushWarning(`${label}: failed for ${locales.length} locales (no stored email content)`);
      continue;
    }
    let sourceSettings: Promise<LoopsEmailSettings> | undefined;
    const loadSourceSettings = () =>
      (sourceSettings ??= loadLoopsSettings(loaded.value.client, mapping.emailMessageId));

    for (const locale of locales) {
      try {
        const approved = await translationService.loadAsPrefilledEntries({
          organizationId: input.organizationId,
          projectId,
          sourcePath: mapping.sourcePath,
          targetLocale: locale,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        if (
          waitsForApproval(input.sync, approved, locale) ||
          approved.translatedKeyCount === 0 ||
          approved.loadedKeyCount === 0
        ) {
          result.skippedLocales += 1;
          continue;
        }
        const outcome = await pushLocale({
          client: loaded.value.client,
          mapping,
          locale,
          documentHtml: sourceHtml,
          sourceLmx,
          loadSourceSettings,
          approved: approved.prefilled,
          pushWarning,
          sync: input.sync,
        });
        if (outcome === "skipped") {
          result.skippedLocales += 1;
          continue;
        }
        result.pushedLocales += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "push_failed";
        logger.warn(
          { syncStateId: mapping.id, sourceId: mapping.sourceId, locale, error: String(error) },
          "loops push locale failed",
        );
        result.failedLocales += 1;
        pushWarning(`${label} [${locale}]: failed (${message})`);
        await db
          .update(schema.loopsEmailSyncStates)
          .set({
            status: "push_failed",
            lastError: { message },
            updatedAt: new Date(),
          })
          .where(eq(schema.loopsEmailSyncStates.id, mapping.id));
      }
    }
  }

  return result;
}
