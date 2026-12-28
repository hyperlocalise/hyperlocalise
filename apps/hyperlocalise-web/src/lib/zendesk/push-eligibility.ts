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
import {
  loadPushLocaleTranslationProgress,
  toPushLocaleProgressRow,
  type PushLocaleProgressRow,
} from "@/lib/projects/locale-progress/push-translation-progress";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";
import { sourceKeysMissingApprovedTranslations } from "@/lib/sanity/push-sanity-translations";

import { getZendeskConnection } from "./connections";
import { zendeskSourceEntries } from "./item-document";
import type { ZendeskPushItem } from "./zendesk-push-item";

export type ZendeskPushEligibility = {
  eligibleLocaleCount: number;
  mappedArticleCount: number;
  items: ZendeskPushItem[];
};

export async function getZendeskPushEligibility(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  includeLocaleProgress?: boolean;
}): Promise<ZendeskPushEligibility | null> {
  const { organizationId, automation } = input;
  const zendesk = automation.toolConfig.zendesk;
  if (!zendesk?.enabled) {
    return null;
  }
  const eligibility: ZendeskPushEligibility = {
    eligibleLocaleCount: 0,
    mappedArticleCount: 0,
    items: [],
  };

  const projectId = automation.projectId?.trim();
  if (!projectId || !zendesk.connectionId) {
    return eligibility;
  }
  const [project] = await db
    .select({ targetLocales: schema.projects.targetLocales })
    .from(schema.projects)
    .where(
      and(eq(schema.projects.id, projectId), eq(schema.projects.organizationId, organizationId)),
    )
    .limit(1);
  const connection = await getZendeskConnection({
    organizationId,
    connectionId: zendesk.connectionId,
  });
  if (!project || !connection) {
    return eligibility;
  }
  const targetLocales =
    zendesk.targetLocales.length > 0 ? zendesk.targetLocales : (project.targetLocales ?? []);
  if (targetLocales.length === 0) {
    return eligibility;
  }

  const syncStates = await db
    .select()
    .from(schema.zendeskItemSyncStates)
    .where(
      and(
        eq(schema.zendeskItemSyncStates.organizationId, organizationId),
        eq(schema.zendeskItemSyncStates.automationId, automation.id),
        eq(schema.zendeskItemSyncStates.helpCenterSubdomain, connection.helpCenterSubdomain),
      ),
    );

  const translationService = new ProjectTranslationService();
  for (const state of syncStates) {
    const latest = await getLatestRepositorySourceFileVersion({
      organizationId,
      projectId,
      sourcePath: state.sourcePath,
    });
    const stored = latest?.storedFileId
      ? await getStoredFileContent({ organizationId, projectId, fileId: latest.storedFileId })
      : null;
    const sourceKeys = stored
      ? Object.keys(zendeskSourceEntries(state.itemKind, stored.content.toString("utf8")))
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

    eligibility.eligibleLocaleCount += eligibleLocales.length;
    if (eligibleLocales.length > 0) {
      eligibility.mappedArticleCount += 1;
    }
    eligibility.items.push({
      documentId: `${state.itemKind}:${state.itemId}`,
      sourcePath: state.sourcePath,
      status: "active",
      eligibleLocaleCount: eligibleLocales.length,
      targetLocaleCount: targetLocales.length,
      eligibleLocales,
      locales,
      lastPushedAt: state.lastPushedAt?.toISOString() ?? null,
      lastError: null,
    });
  }
  return eligibility;
}
