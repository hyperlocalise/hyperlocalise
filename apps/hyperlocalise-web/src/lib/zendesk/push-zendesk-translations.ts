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
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";
import { sourceKeysMissingApprovedTranslations } from "@/lib/sanity/push-sanity-translations";
import { selectStoryblokPushSyncStates as selectPushSyncStates } from "@/lib/storyblok/push-storyblok-translations";

import { loadZendeskClient } from "./connections";
import { ZENDESK_PUSH_CONCURRENCY, type ZendeskItemKind } from "./constants";
import {
  composeZendeskTranslation,
  hashZendeskText,
  zendeskSourceEntries,
  type ZendeskItemText,
} from "./item-document";
import type { ZendeskTranslation } from "./types";
import { mapProjectLocalesToZendesk } from "./zendesk-locale";

const logger = createLogger("push-zendesk-translations");

export type ZendeskPushSkipReason = "unchanged" | "translation_published" | "changed_in_zendesk";

export type PushZendeskTranslationsResult = {
  pushedLocales: number;
  failedLocales: number;
  skippedLocales: number;
  outcomes: Array<{
    itemKind: ZendeskItemKind;
    itemId: string;
    locale: string;
    status: "translated" | "skipped" | "failed";
    reason?: string;
  }>;
};

/**
 * What to do with one language, given what Zendesk has now. Saving over a published translation
 * goes live at once, so that needs the publish setting. Text that people wrote in Zendesk since the
 * last import or push stays unless the automation may replace it.
 */
export function decideZendeskPush(input: {
  text: ZendeskItemText;
  existing: ZendeskTranslation | undefined;
  record: { seen: string; sent?: string } | undefined;
  /** The source is a draft, so its translations stay drafts too. */
  sourceIsDraft: boolean;
  publish: boolean;
  overwriteRemoteChanges: boolean;
}): { action: "save"; draft: boolean } | { action: "skip"; reason: ZendeskPushSkipReason } {
  const { existing, record } = input;
  const draft = !input.publish || input.sourceIsDraft;
  if (!existing) {
    return { action: "save", draft };
  }

  const existingHash = hashZendeskText(existing);
  const textHash = hashZendeskText(input.text);
  // Zendesk may clean up HTML, so what it keeps can differ from what we sent.
  const sameText =
    existingHash === textHash || (record?.seen === existingHash && record.sent === textHash);
  if (sameText && !existing.outdated && (!existing.draft || draft)) {
    return { action: "skip", reason: "unchanged" };
  }
  if (!existing.draft && !input.publish) {
    return { action: "skip", reason: "translation_published" };
  }
  const isEmpty = !existing.title.trim() && !existing.body.trim();
  const mayReplace =
    sameText ||
    isEmpty ||
    existing.outdated ||
    record?.seen === existingHash ||
    input.overwriteRemoteChanges;
  if (!mayReplace) {
    return { action: "skip", reason: "changed_in_zendesk" };
  }
  // What is live stays live: a draft would take the page offline.
  return { action: "save", draft: existing.draft && draft };
}

/**
 * Saves approved translations in Zendesk, one language of an item at a time, once all of the item's
 * text is approved in that language.
 */
export async function runPushZendeskTranslations(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: readonly string[];
  signal?: AbortSignal;
}): Promise<PushZendeskTranslationsResult> {
  const { organizationId, automation } = input;
  const zendesk = automation.toolConfig.zendesk;
  if (!zendesk?.enabled || !zendesk.connectionId) {
    throw new Error("push_zendesk_translations_not_configured");
  }

  const projectId = automation.projectId?.trim();
  const [project] = projectId
    ? await db
        .select({
          sourceLocale: schema.projects.sourceLocale,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1)
    : [];
  if (!projectId || !project) {
    throw new Error("push_zendesk_translations_project_required");
  }

  const { client, helpCenterSubdomain } = await loadZendeskClient({
    organizationId,
    connectionId: zendesk.connectionId,
    signal: input.signal,
  });
  const locales = await client.getLocales();
  if (isErr(locales)) {
    throw new Error(locales.error.message);
  }
  const mapping = mapProjectLocalesToZendesk({
    projectSourceLocale: project.sourceLocale?.trim() || "en",
    projectTargetLocales:
      zendesk.targetLocales.length > 0 ? zendesk.targetLocales : (project.targetLocales ?? []),
    zendeskLocales: locales.value.locales,
  });
  if (!mapping.sourceLocale) {
    throw new Error("zendesk_source_locale_unavailable");
  }

  // Items of a help center that the automation used before have ids that mean nothing in this one.
  const syncStates = selectPushSyncStates(
    await db
      .select()
      .from(schema.zendeskItemSyncStates)
      .where(
        and(
          eq(schema.zendeskItemSyncStates.automationId, automation.id),
          eq(schema.zendeskItemSyncStates.helpCenterSubdomain, helpCenterSubdomain),
        ),
      ),
    input.sourcePaths,
  );

  const translationService = new ProjectTranslationService();
  const result: PushZendeskTranslationsResult = {
    pushedLocales: 0,
    failedLocales: 0,
    skippedLocales: 0,
    outcomes: [],
  };

  await mapWithConcurrency(syncStates, ZENDESK_PUSH_CONCURRENCY, async (state) => {
    const record = (
      locale: string,
      status: "translated" | "skipped" | "failed",
      reason?: string,
    ) => {
      const counter = {
        translated: "pushedLocales",
        skipped: "skippedLocales",
        failed: "failedLocales",
      } as const;
      result[counter[status]] += 1;
      result.outcomes.push({
        itemKind: state.itemKind,
        itemId: state.itemId,
        locale,
        status,
        ...(reason ? { reason } : {}),
      });
    };
    const recordItem = (status: "skipped" | "failed", reason: string) =>
      mapping.targets.forEach((target) => record(target.projectLocale, status, reason));

    const latestVersion = await getLatestRepositorySourceFileVersion({
      organizationId,
      projectId,
      sourcePath: state.sourcePath,
    });
    if (!latestVersion?.storedFileId) {
      recordItem("skipped", "source_file_missing");
      return;
    }
    const stored = await getStoredFileContent({
      organizationId,
      projectId,
      fileId: latestVersion.storedFileId,
    });
    const sourceContent = stored.content.toString("utf8");
    const sourceKeys = Object.keys(zendeskSourceEntries(state.itemKind, sourceContent));

    const live = await client.listTranslations(state.itemKind, state.itemId);
    if (isErr(live)) {
      recordItem("failed", live.error.status === 404 ? "item_deleted" : live.error.message);
      return;
    }
    const source = live.value.find((entry) => entry.locale === mapping.sourceLocale);
    // The project translates an earlier text until the next import.
    if (!source || hashZendeskText(source) !== state.sourceHash) {
      recordItem("skipped", "source_changed");
      return;
    }

    const pushRecords = { ...state.pushRecords };
    let pushed = false;
    for (const { projectLocale, zendeskLocale, skippedReason } of mapping.targets) {
      if (!zendeskLocale) {
        record(projectLocale, "skipped", skippedReason);
        continue;
      }
      try {
        const approved = await translationService.loadAsPrefilledEntries({
          organizationId,
          projectId,
          sourcePath: state.sourcePath,
          targetLocale: projectLocale,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        const translations = approved.prefilled as Record<string, string>;
        const text =
          sourceKeysMissingApprovedTranslations(sourceKeys, translations) === 0
            ? composeZendeskTranslation({ kind: state.itemKind, sourceContent, translations })
            : null;
        if (!text) {
          record(projectLocale, "skipped", "incomplete_translations");
          continue;
        }

        const existing = live.value.find((entry) => entry.locale === zendeskLocale);
        const decision = decideZendeskPush({
          text,
          existing,
          record: pushRecords[projectLocale],
          sourceIsDraft: source.draft,
          publish: zendesk.publishTranslations,
          overwriteRemoteChanges: zendesk.overwriteRemoteChanges,
        });
        if (decision.action === "skip") {
          record(projectLocale, "skipped", decision.reason);
          continue;
        }

        const saved = await client.saveTranslation({
          kind: state.itemKind,
          itemId: state.itemId,
          exists: existing !== undefined,
          translation: { locale: zendeskLocale, ...text, draft: decision.draft, outdated: false },
        });
        if (isErr(saved)) {
          record(projectLocale, "failed", saved.error.message);
          continue;
        }
        pushRecords[projectLocale] = {
          seen: hashZendeskText(saved.value),
          sent: hashZendeskText(text),
        };
        pushed = true;
        record(projectLocale, "translated");
      } catch (error) {
        logger.warn(
          {
            itemKind: state.itemKind,
            itemId: state.itemId,
            error: error instanceof Error ? error.message : String(error),
          },
          "zendesk_push_locale_failed",
        );
        record(projectLocale, "failed", "push_failed");
      }
    }

    if (pushed) {
      await db
        .update(schema.zendeskItemSyncStates)
        .set({ lastPushedAt: new Date(), pushRecords })
        .where(eq(schema.zendeskItemSyncStates.id, state.id));
    }
  });

  return result;
}
