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
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  loadPushLocaleTranslationProgress,
  toPushLocaleProgressRow,
  type PushLocaleProgressRow,
} from "@/lib/projects/locale-progress/push-translation-progress";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";
import { sourceKeysMissingApprovedTranslations } from "@/lib/sanity/push-sanity-translations";

import type { NotionPushItem } from "./notion-push-item";
import { notionSourceEntries } from "./page-source";

const PAGE_CONCURRENCY = 8;

export type NotionPushEligibility = {
  eligibleLocaleCount: number;
  mappedPageCount: number;
  items: NotionPushItem[];
};

export async function getNotionPushEligibility(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  includeLocaleProgress?: boolean;
}): Promise<NotionPushEligibility | null> {
  const { organizationId, automation } = input;
  const notion = automation.toolConfig.notion;
  if (!notion?.enabled) {
    return null;
  }
  const eligibility: NotionPushEligibility = {
    eligibleLocaleCount: 0,
    mappedPageCount: 0,
    items: [],
  };

  const projectId = automation.projectId?.trim();
  if (!projectId) {
    return eligibility;
  }
  const [project] = await db
    .select({ targetLocales: schema.projects.targetLocales })
    .from(schema.projects)
    .where(
      and(eq(schema.projects.id, projectId), eq(schema.projects.organizationId, organizationId)),
    )
    .limit(1);
  if (!project) {
    return eligibility;
  }
  const targetLocales =
    notion.targetLocales.length > 0 ? notion.targetLocales : (project.targetLocales ?? []);
  if (targetLocales.length === 0) {
    return eligibility;
  }

  const syncStates = await db
    .select()
    .from(schema.notionPageSyncStates)
    .where(
      and(
        eq(schema.notionPageSyncStates.organizationId, organizationId),
        eq(schema.notionPageSyncStates.automationId, automation.id),
      ),
    );

  const translationService = new ProjectTranslationService();
  const readItem = async (state: (typeof syncStates)[number]): Promise<NotionPushItem> => {
    const latest = await getLatestRepositorySourceFileVersion({
      organizationId,
      projectId,
      sourcePath: state.sourcePath,
    });
    const stored = latest?.storedFileId
      ? await getStoredFileContent({ organizationId, projectId, fileId: latest.storedFileId })
      : null;
    const sourceKeys = stored
      ? Object.keys(notionSourceEntries(stored.content.toString("utf8")))
      : [];

    const eligibleLocales: string[] = [];
    const locales: PushLocaleProgressRow[] = [];
    for (const targetLocale of sourceKeys.length > 0 ? targetLocales : []) {
      const localeInput = {
        organizationId,
        projectId,
        sourcePath: state.sourcePath,
        targetLocale,
      };
      let approved: Record<string, string>;
      if (input.includeLocaleProgress) {
        const progress = await loadPushLocaleTranslationProgress(
          (request) => translationService.loadAsPrefilledEntries(request),
          localeInput,
        );
        locales.push(toPushLocaleProgressRow(targetLocale, progress));
        approved = progress.approvedPrefilled as Record<string, string>;
      } else {
        const loaded = await translationService.loadAsPrefilledEntries({
          ...localeInput,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        approved = loaded.prefilled as Record<string, string>;
      }
      if (sourceKeysMissingApprovedTranslations(sourceKeys, approved) === 0) {
        eligibleLocales.push(targetLocale);
      }
    }

    return {
      documentId: state.pageId,
      sourcePath: state.sourcePath,
      status: "active",
      eligibleLocaleCount: eligibleLocales.length,
      targetLocaleCount: targetLocales.length,
      eligibleLocales,
      locales,
      lastPushedAt: state.lastPushedAt?.toISOString() ?? null,
      lastError: null,
    };
  };
  // An automation can have a thousand pages and more, and people wait for this.
  const items = await mapWithConcurrency(syncStates, PAGE_CONCURRENCY, readItem);
  return {
    eligibleLocaleCount: items.reduce((sum, item) => sum + item.eligibleLocaleCount, 0),
    mappedPageCount: items.filter((item) => item.eligibleLocaleCount > 0).length,
    items,
  };
}
