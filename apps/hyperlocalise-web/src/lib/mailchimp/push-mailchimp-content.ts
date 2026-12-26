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
  formatMailchimpApiError,
  isMailchimpNotFound,
  mailchimpCampaignCreateSettings,
  type MailchimpClient,
} from "./client";
import { resolveMailchimpCampaignRecreateForCopy } from "./campaign-recreate";
import { loadMailchimpAutomationClient } from "./credentials";
import {
  mailchimpCampaignCanRecreate,
  readMailchimpCopyUpdatedAt,
  rememberMailchimpCopy,
  shouldSkipMailchimpRemoteNewerCopy,
  shouldSkipUnchangedMailchimpPush,
} from "./existing-translation-policy";
import type { MailchimpCampaignRecreateFields } from "./types";
import {
  buildMailchimpPushEnvelope,
  hashMailchimpContent,
  hashMailchimpCopyText,
  type MailchimpRemoteCopyFields,
  serializeMailchimpEnvelope,
} from "./html-envelope";
import { selectedMailchimpResourceIds } from "./import-scope";
import { mailchimpCopyName, resolveMailchimpSourceLocale } from "./locale";
import { loadMailchimpCopyRemoteFields } from "./remote-html";

const logger = createLogger("push-mailchimp-content");

export type PushMailchimpContentResult = {
  pushedLocales: number;
  skippedLocales: number;
  failedLocales: number;
  itemsProcessed: number;
  warnings: string[];
};

export function readMailchimpPushSourcePaths(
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

type SyncState = typeof schema.mailchimpContentSyncStates.$inferSelect;

/** Remembers a copy as soon as it exists, so that the next push fills it if this one fails. */
async function rememberNewCopy(mapping: SyncState, locale: string, copyId: string): Promise<void> {
  mapping.localeCopyIds = { ...mapping.localeCopyIds, [locale]: copyId };
  await db
    .update(schema.mailchimpContentSyncStates)
    .set({ localeCopyIds: mapping.localeCopyIds, updatedAt: new Date() })
    .where(eq(schema.mailchimpContentSyncStates.id, mapping.id));
}

async function persistCopySuccess(
  mapping: SyncState,
  locale: string,
  copyId: string,
  copyName: string,
  contentHash: string,
  textHash: string,
): Promise<void> {
  rememberMailchimpCopy(mapping, locale, copyId, copyName, contentHash, textHash);
  await db
    .update(schema.mailchimpContentSyncStates)
    .set({
      localeCopyIds: mapping.localeCopyIds,
      localeCopyNames: mapping.localeCopyNames,
      lastPushContentHash: mapping.lastPushContentHash,
      importedTranslationHashes: mapping.importedTranslationHashes,
      lastPushedAt: mapping.lastPushedAt,
      status: "active",
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.mailchimpContentSyncStates.id, mapping.id));
}

function pushSkipLabel(
  mapping: { sourceName: string; sourcePath: string },
  locale: string,
): string {
  const name = mapping.sourceName?.trim() || mapping.sourcePath;
  return `${name} [${locale}]`;
}

async function resolveCampaignRecreateForPush(input: {
  client: MailchimpClient;
  mapping: SyncState;
}): Promise<MailchimpCampaignRecreateFields | null> {
  const stored = input.mapping.campaignRecreate;
  if (stored?.listId?.trim() && stored?.replyTo?.trim()) {
    return stored;
  }
  if (input.mapping.resourceKind !== "campaign") {
    return null;
  }
  try {
    const campaign = await input.client.getCampaign(input.mapping.sourceId);
    const resolved = await resolveMailchimpCampaignRecreateForCopy(input.client, campaign);
    if (resolved) {
      await db
        .update(schema.mailchimpContentSyncStates)
        .set({ campaignRecreate: resolved, updatedAt: new Date() })
        .where(eq(schema.mailchimpContentSyncStates.id, input.mapping.id));
    }
    return resolved;
  } catch (error) {
    logger.warn(
      { sourceId: input.mapping.sourceId, error: String(error) },
      "mailchimp campaign recreate resolve failed",
    );
    return stored?.listId && stored?.replyTo ? stored : null;
  }
}

async function markPushFailed(id: string, message: string): Promise<void> {
  await db
    .update(schema.mailchimpContentSyncStates)
    .set({
      status: "push_failed",
      lastError: { message },
      updatedAt: new Date(),
    })
    .where(eq(schema.mailchimpContentSyncStates.id, id));
}

/** The copy's text in Mailchimp. `copyId` is null when there is no copy, or somebody deleted it. */
async function loadCopy(
  client: MailchimpClient,
  mapping: SyncState,
  locale: string,
): Promise<{ copyId: string | null; remote: MailchimpRemoteCopyFields | null }> {
  const copyId = mapping.localeCopyIds?.[locale];
  if (!copyId) {
    return { copyId: null, remote: null };
  }
  try {
    const remote = await loadMailchimpCopyRemoteFields({
      client,
      resourceKind: mapping.resourceKind,
      copyId,
    });
    return { copyId, remote };
  } catch (error) {
    if (isMailchimpNotFound(error)) {
      return { copyId: null, remote: null };
    }
    throw error;
  }
}

/** Everything that a push writes, to tell whether anything changed since. */
function hashCopyFields(fields: MailchimpRemoteCopyFields): string {
  return hashMailchimpContent(
    [fields.subject, fields.previewText, fields.fromName, fields.html]
      .map((value) => value?.trim() ?? "")
      .join("\n"),
  );
}

async function pushLocale(input: {
  client: MailchimpClient;
  mapping: SyncState;
  locale: string;
  storedEnvelopeHtml: string;
  approved: Record<string, string>;
  overwriteWhenRemoteNewer: boolean;
  campaignRecreate: MailchimpCampaignRecreateFields | null;
  pushWarning: (message: string) => void;
  onRemoteNewer: () => void;
}): Promise<"pushed" | "skipped"> {
  const { client, mapping, locale, campaignRecreate: recreate } = input;
  const skip = (reason: string) => {
    input.pushWarning(`${pushSkipLabel(mapping, locale)}: ${reason}`);
    return "skipped" as const;
  };
  const isCampaign = mapping.resourceKind === "campaign";
  if (isCampaign && !mailchimpCampaignCanRecreate(recreate)) {
    return skip(
      "could not resolve audience list and reply-to for a new Mailchimp campaign. Add an audience with campaign defaults in Mailchimp, set list/reply-to on the source campaign, re-import, then push again.",
    );
  }

  const existing = await loadCopy(client, mapping, locale);
  const { remote } = existing;
  let { copyId } = existing;
  const lastHash = copyId ? mapping.lastPushContentHash?.[locale] : undefined;
  if (copyId && !isCampaign && !remote?.html && !lastHash) {
    return skip(
      "could not load the existing Mailchimp locale copy, so it was skipped to avoid overwriting it with source text.",
    );
  }
  const envelope = buildMailchimpPushEnvelope({
    storedEnvelopeHtml: input.storedEnvelopeHtml,
    // A copy without a body is one that an earlier push made and could not fill.
    remoteEnvelope: remote?.html
      ? serializeMailchimpEnvelope({ ...remote, html: remote.html })
      : null,
    approved: input.approved,
    sourceMergeTokens: mapping.htmlMergeTokens ?? [],
  });
  const copyName = mailchimpCopyName(mapping.sourceName, locale);
  const settings = mailchimpCampaignCreateSettings({
    listId: recreate?.listId ?? "",
    title: copyName,
    subjectLine: envelope.subject,
    previewText: envelope.previewText,
    fromName: envelope.fromName || (recreate?.fromName ?? ""),
    replyTo: recreate?.replyTo ?? "",
  });
  const fields: MailchimpRemoteCopyFields & { html: string } = isCampaign
    ? {
        subject: settings.subjectLine,
        previewText: settings.previewText,
        fromName: settings.fromName,
        html: envelope.htmlBody,
      }
    : { html: envelope.htmlBody };
  const contentHash = hashCopyFields(fields);
  if (shouldSkipUnchangedMailchimpPush(lastHash, contentHash)) {
    return skip("already pushed this content (no translation changes since the last push).");
  }
  if (copyId && remote?.html && !input.overwriteWhenRemoteNewer) {
    // Campaigns have no time of the last edit, but their text shows whether it is still ours.
    const isUntouched = isCampaign && hashCopyFields(remote) === lastHash;
    const isNewer =
      !isUntouched &&
      shouldSkipMailchimpRemoteNewerCopy({
        hasCopy: true,
        overwriteWhenRemoteNewer: false,
        lastPushedAt: mapping.lastPushedAt,
        copyUpdatedAt: await readMailchimpCopyUpdatedAt({
          client,
          resourceKind: mapping.resourceKind,
          copyId,
        }),
      });
    if (isNewer) {
      input.onRemoteNewer();
      return skip(
        "Mailchimp copy was edited after the last Hyperlocalise push. Turn on overwrite when remote is newer, or edit only in Hyperlocalise.",
      );
    }
  }

  if (isCampaign) {
    if (copyId) {
      await client.updateCampaignSettings(copyId, settings);
    } else {
      copyId = (await client.createCampaign(settings)).id;
      await rememberNewCopy(mapping, locale, copyId);
    }
    await client.setCampaignContent(copyId, fields.html);
  } else if (copyId) {
    await client.updateTemplate(copyId, { name: copyName, html: fields.html });
  } else {
    copyId = String((await client.createTemplate({ name: copyName, html: fields.html })).id);
  }

  const textHash = hashMailchimpCopyText(serializeMailchimpEnvelope(fields).html);
  await persistCopySuccess(mapping, locale, copyId, copyName, contentHash, textHash);
  return "pushed";
}

export async function runPushMailchimpContent(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: string[];
  /** Set when a sync runs the push. */
  sync?: SyncPush;
  workflowRunId?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<PushMailchimpContentResult> {
  const mailchimp = input.automation.toolConfig.mailchimp;
  if (!mailchimp?.enabled || !mailchimp.workosUserId) {
    throw new Error("mailchimp_not_configured");
  }
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    throw new Error("mailchimp_project_required");
  }

  const loaded = await loadMailchimpAutomationClient({
    localOrganizationId: input.organizationId,
    workosUserId: mailchimp.workosUserId,
    fetchImpl: input.fetchImpl,
  });
  if (isErr(loaded)) {
    throw new Error(loaded.error.message, { cause: loaded.error.code });
  }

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
    throw new Error("mailchimp_project_required");
  }

  const sourceLocale = resolveMailchimpSourceLocale(project.sourceLocale);
  const pushLocales = resolvePushLocales({
    automation: input.automation,
    projectTargetLocales: project.targetLocales ?? [],
    sourceLocale,
  });

  const pathFilter = input.sourcePaths?.length ? new Set(input.sourcePaths) : null;
  const mappings = await db
    .select()
    .from(schema.mailchimpContentSyncStates)
    .where(
      and(
        eq(schema.mailchimpContentSyncStates.organizationId, input.organizationId),
        eq(schema.mailchimpContentSyncStates.automationId, input.automation.id),
        eq(schema.mailchimpContentSyncStates.projectId, projectId),
        inArray(schema.mailchimpContentSyncStates.status, ["active", "push_failed"]),
      ),
    );

  // What was taken out of a sync isn't sent any more.
  const chosen = {
    campaign: selectedMailchimpResourceIds(mailchimp.campaignIds),
    template: selectedMailchimpResourceIds(mailchimp.templateIds),
  };
  const isChosen = ({ resourceKind, sourceId }: SyncState) =>
    !input.sync ||
    chosen.campaign.size + chosen.template.size === 0 ||
    chosen[resourceKind].has(sourceId);

  const translationService = new ProjectTranslationService();
  const overwriteWhenRemoteNewer = mailchimp.overwriteWhenRemoteNewer !== false;
  const result: PushMailchimpContentResult = {
    pushedLocales: 0,
    skippedLocales: 0,
    failedLocales: 0,
    itemsProcessed: 0,
    warnings: [],
  };
  const pushWarning = (message: string) => {
    if (result.warnings.length < 20 && !result.warnings.includes(message)) {
      result.warnings.push(message);
    }
  };

  for (const mapping of mappings) {
    if ((pathFilter && !pathFilter.has(mapping.sourcePath)) || !isChosen(mapping)) {
      continue;
    }
    result.itemsProcessed += 1;
    const storedEnvelopeHtml = await loadSourceHtml({
      organizationId: input.organizationId,
      projectId,
      sourcePath: mapping.sourcePath,
    });
    if (!storedEnvelopeHtml) {
      result.skippedLocales += pushLocales.length;
      pushWarning(
        `${mapping.sourceName || mapping.sourcePath}: skipped ${pushLocales.length} locale(s) (no imported source file in the project).`,
      );
      continue;
    }

    const campaignRecreate =
      mapping.resourceKind === "campaign"
        ? await resolveCampaignRecreateForPush({
            client: loaded.value.client,
            mapping,
          })
        : null;

    for (const locale of pushLocales) {
      const approved = await translationService.loadAsPrefilledEntries({
        organizationId: input.organizationId,
        projectId,
        sourcePath: mapping.sourcePath,
        targetLocale: locale,
        approvedTranslationsOnly: true,
        readyTranslationsOnly: true,
      });
      if (waitsForApproval(input.sync, approved, locale)) {
        result.skippedLocales += 1;
        continue;
      }
      if (approved.translatedKeyCount === 0 || approved.loadedKeyCount === 0) {
        result.skippedLocales += 1;
        pushWarning(
          `${pushSkipLabel(mapping, locale)}: no approved translations ready to push (translate in Jobs and approve strings first).`,
        );
        continue;
      }

      try {
        const outcome = await pushLocale({
          client: loaded.value.client,
          mapping,
          locale,
          storedEnvelopeHtml,
          approved: approved.prefilled,
          overwriteWhenRemoteNewer,
          campaignRecreate,
          pushWarning,
          onRemoteNewer: () => input.sync?.onSkipped("remote_newer", locale),
        });
        if (outcome === "pushed") {
          result.pushedLocales += 1;
        } else {
          result.skippedLocales += 1;
        }
      } catch (error) {
        const message = formatMailchimpApiError(error);
        logger.warn(
          { sourcePath: mapping.sourcePath, locale, error: message },
          "mailchimp push locale failed",
        );
        await markPushFailed(mapping.id, message);
        result.failedLocales += 1;
        pushWarning(`${pushSkipLabel(mapping, locale)}: ${message}`);
      }
    }
  }

  return result;
}
