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
  isBrazeNotFoundError,
  listAllBrazeContentBlocks,
  listAllBrazeEmailTemplates,
  type BrazeTemplatesClient,
} from "./client";
import { loadBrazeAutomationClient } from "./credentials";
import { selectInScopeBrazeMappings } from "./discover-locale-copies";
import { type BrazeTemplateFields, type BrazeTemplateKind, hashBrazeFields } from "./html-envelope";
import { hasNumberedBrazeLiquid } from "./liquid";
import { mapProjectLocalesToBraze } from "./locale";
import { buildBrazeCopy, hashBrazeCopyTexts } from "./locale-copy";
import { brazeContentBlockCopyName, brazeEmailCopyName } from "./names";
import { createBrazeRunWarnings } from "./run-warnings";

const logger = createLogger("push-braze-templates");

export type PushBrazeTemplatesResult = {
  pushedLocales: number;
  skippedLocales: number;
  failedLocales: number;
  itemsProcessed: number;
  warnings: string[];
};

export function readBrazePushSourcePaths(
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

export function selectBrazePushMappings<T extends { sourcePath: string }>(
  mappings: T[],
  sourcePaths?: readonly string[],
): T[] {
  if (!sourcePaths) {
    return mappings;
  }
  const selected = new Set(sourcePaths.filter((path) => path.trim().length > 0));
  return mappings.filter((mapping) => selected.has(mapping.sourcePath));
}

export const BRAZE_REMOTE_NEWER_SLACK_MS = 5000;

export function shouldSkipUnchangedBrazePush(
  lastHash: string | undefined,
  contentHash: string,
): boolean {
  return lastHash === contentHash;
}

const LAST_PUSHED_AT_BY_LOCALE_KEY = "lastPushedAtByLocale";

function readLastPushedAtByLocale(
  extra: Record<string, unknown> | null | undefined,
): Record<string, string> {
  const raw = extra?.[LAST_PUSHED_AT_BY_LOCALE_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const next: Record<string, string> = {};
  for (const [suffix, value] of Object.entries(raw)) {
    if (typeof value === "string" && value.trim()) {
      next[suffix] = value;
    }
  }
  return next;
}

export function lastPushedAtForBrazeLocale(
  mapping: {
    extra?: Record<string, unknown> | null;
  },
  suffix: string,
): Date | null {
  const raw = readLastPushedAtByLocale(mapping.extra)[suffix];
  if (raw) {
    const date = new Date(raw);
    if (!Number.isNaN(date.getTime())) {
      return date;
    }
  }
  return null;
}

export function shouldSkipBrazeLocalePush(input: {
  lastHash: string | undefined;
  contentHash: string;
  overwriteWhenRemoteNewer: boolean;
  remoteUpdatedAt?: string;
  lastPushedAt: Date | null;
}): boolean {
  const unchanged = shouldSkipUnchangedBrazePush(input.lastHash, input.contentHash);
  const remoteNewer = isRemoteNewer(input.remoteUpdatedAt, input.lastPushedAt);
  if (unchanged) {
    return !input.overwriteWhenRemoteNewer || !remoteNewer;
  }
  return !input.overwriteWhenRemoteNewer && remoteNewer;
}

export function countMappedBrazeTargetLocales(localeMapping: {
  jobTargetLocales: readonly string[];
  brazeSuffixes: readonly string[];
}): number {
  let count = 0;
  for (let index = 0; index < localeMapping.jobTargetLocales.length; index += 1) {
    if (localeMapping.jobTargetLocales[index] && localeMapping.brazeSuffixes[index]) {
      count += 1;
    }
  }
  return count;
}

export function isRemoteNewer(
  remoteUpdatedAt: string | undefined,
  lastPushedAt: Date | null,
): boolean {
  if (!remoteUpdatedAt) {
    return false;
  }
  const remote = new Date(remoteUpdatedAt);
  if (Number.isNaN(remote.getTime())) {
    return false;
  }
  if (!lastPushedAt) {
    return true;
  }
  return remote.getTime() > lastPushedAt.getTime() + BRAZE_REMOTE_NEWER_SLACK_MS;
}

export function mergeBrazeLastPushedAtByLocale(
  extra: Record<string, unknown> | null | undefined,
  discovered: Record<string, string>,
): Record<string, string> {
  return { ...discovered, ...readLastPushedAtByLocale(extra) };
}

export async function runPushBrazeTemplates(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: string[];
  /** Set when a sync runs the push. */
  sync?: SyncPush;
}): Promise<PushBrazeTemplatesResult> {
  const braze = input.automation.toolConfig.braze;
  if (!braze?.enabled || !braze.workosUserId) {
    throw new Error("braze_not_configured");
  }
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    throw new Error("braze_project_required");
  }

  const loaded = await loadBrazeAutomationClient({
    localOrganizationId: input.organizationId,
    workosUserId: braze.workosUserId,
  });
  if (isErr(loaded)) {
    throw new Error(loaded.error.code);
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
    throw new Error("braze_native_project_required");
  }

  const projectTargetLocales = Array.isArray(project.targetLocales)
    ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
    : [];
  const localeMapping = mapProjectLocalesToBraze({
    projectSourceLocale: project.sourceLocale ?? "en",
    projectTargetLocales,
    configuredSourceLocale: braze.sourceLocale,
  });
  for (const locale of localeMapping.unmappedProjectTargets) {
    input.sync?.onSkipped("locale_unmapped", locale);
  }

  const mappings = selectBrazePushMappings(
    selectInScopeBrazeMappings(
      await db
        .select()
        .from(schema.brazeTemplateSyncStates)
        .where(
          and(
            eq(schema.brazeTemplateSyncStates.organizationId, input.organizationId),
            eq(schema.brazeTemplateSyncStates.automationId, input.automation.id),
            inArray(schema.brazeTemplateSyncStates.status, ["active", "push_failed"]),
          ),
        ),
      {
        templateIds: braze.templateIds,
        contentBlockIds: braze.contentBlockIds,
        onlyChosen: Boolean(input.sync),
      },
    ),
    input.sourcePaths,
  );

  const result: PushBrazeTemplatesResult = {
    pushedLocales: 0,
    skippedLocales: 0,
    failedLocales: 0,
    itemsProcessed: mappings.length,
    warnings: [],
  };
  const warn = createBrazeRunWarnings(result.warnings);
  const library = createBrazeCopyLibrary(loaded.value.client);
  const overwriteWhenRemoteNewer = braze.overwriteWhenRemoteNewer !== false;
  const translationService = new ProjectTranslationService();

  for (const mapping of mappings) {
    const sourceHtml = await loadSourceHtml({
      organizationId: input.organizationId,
      projectId,
      sourcePath: mapping.sourcePath,
    });
    const label = mapping.sourceName || mapping.sourcePath;
    if (!sourceHtml || hasNumberedBrazeLiquid(sourceHtml)) {
      result.failedLocales += countMappedBrazeTargetLocales(localeMapping);
      warn(
        sourceHtml
          ? `${label}: this file is from an older version of the import. Run the import again, then push.`
          : `${label}: no imported source file.`,
      );
      continue;
    }

    for (let index = 0; index < localeMapping.jobTargetLocales.length; index += 1) {
      const projectLocale = localeMapping.jobTargetLocales[index];
      const suffix = localeMapping.brazeSuffixes[index];
      if (!projectLocale || !suffix) {
        continue;
      }
      try {
        const approved = await translationService.loadAsPrefilledEntries({
          organizationId: input.organizationId,
          projectId,
          sourcePath: mapping.sourcePath,
          targetLocale: projectLocale,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        if (
          waitsForApproval(input.sync, approved, projectLocale) ||
          approved.translatedKeyCount === 0 ||
          approved.loadedKeyCount === 0
        ) {
          result.skippedLocales += 1;
          continue;
        }

        const isPushed = await pushBrazeCopy({
          client: loaded.value.client,
          library,
          mapping,
          suffix,
          sourceEnvelope: sourceHtml,
          approved: approved.prefilled,
          overwriteWhenRemoteNewer,
          warn: (message) => warn(`${label} [${suffix}]: ${message}`),
          onRemoteNewer: () => input.sync?.onSkipped("remote_newer", projectLocale),
        });
        if (isPushed) {
          result.pushedLocales += 1;
        } else {
          result.skippedLocales += 1;
        }
      } catch (error) {
        logger.warn(
          {
            sourceId: mapping.sourceId,
            error: error instanceof Error ? error.message : String(error),
          },
          "braze push locale failed",
        );
        result.failedLocales += 1;
        warn(`${label} [${suffix}]: ${error instanceof Error ? error.message : "push failed"}`);
        await db
          .update(schema.brazeTemplateSyncStates)
          .set({
            status: "push_failed",
            lastError: { message: error instanceof Error ? error.message : "push_failed" },
            updatedAt: new Date(),
          })
          .where(eq(schema.brazeTemplateSyncStates.id, mapping.id));
      }
    }
  }

  return result;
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

type BrazeSyncState = typeof schema.brazeTemplateSyncStates.$inferSelect;
type RemoteCopy = { fields: BrazeTemplateFields; updatedAt?: string };

/** Finds copies by name. It lists the account once in a run, and only when a copy is not known. */
function createBrazeCopyLibrary(client: BrazeTemplatesClient) {
  const listed: Partial<Record<BrazeTemplateKind, Promise<Map<string, string>>>> = {};
  const list = async (kind: BrazeTemplateKind) => {
    const items =
      kind === "email_template"
        ? (await listAllBrazeEmailTemplates(client)).map((item) => ({
            id: item.email_template_id,
            name: item.template_name,
          }))
        : (await listAllBrazeContentBlocks(client)).map((item) => ({
            id: item.content_block_id,
            name: item.name,
          }));
    return new Map(items.map(({ id, name }) => [name, id]));
  };
  return async (kind: BrazeTemplateKind, name: string): Promise<string | null> => {
    const ids = await (listed[kind] ??= list(kind));
    return ids.get(name) ?? null;
  };
}

/** The copy as Braze has it, or null when somebody deleted it there. */
async function readRemoteCopy(
  client: BrazeTemplatesClient,
  kind: BrazeTemplateKind,
  copyId: string,
): Promise<RemoteCopy | null> {
  try {
    if (kind === "content_block") {
      const block = await client.getContentBlock(copyId);
      return { fields: { content: block.content ?? "" }, updatedAt: block.last_edited };
    }
    const email = await client.getEmailTemplate(copyId);
    return {
      fields: {
        subject: email.subject ?? "",
        preheader: email.preheader ?? "",
        body: email.body ?? "",
        plaintext_body: email.plaintext_body ?? "",
      },
      updatedAt: email.updated_at,
    };
  } catch (error) {
    if (isBrazeNotFoundError(error)) {
      return null;
    }
    throw error;
  }
}

async function saveCopy(input: {
  client: BrazeTemplatesClient;
  mapping: BrazeSyncState;
  copyId: string | null;
  copyName: string;
  fields: BrazeTemplateFields;
}): Promise<string> {
  const { client, mapping, copyId, copyName, fields } = input;
  if (mapping.resourceKind === "content_block") {
    const content = fields.content ?? "";
    if (copyId) {
      await client.updateContentBlock({ content_block_id: copyId, content });
      return copyId;
    }
    const block = await client.createContentBlock({ name: copyName, content, state: "draft" });
    return block.content_block_id;
  }
  const texts = {
    subject: fields.subject ?? "",
    preheader: fields.preheader || undefined,
    body: fields.body ?? "",
    plaintext_body: fields.plaintext_body || undefined,
  };
  if (copyId) {
    await client.updateEmailTemplate({ email_template_id: copyId, ...texts });
    return copyId;
  }
  const extra = (mapping.extra ?? {}) as { shouldInlineCss?: boolean | null; tags?: string[] };
  const created = await client.createEmailTemplate({
    template_name: copyName,
    ...texts,
    tags: extra.tags,
    should_inline_css: extra.shouldInlineCss ?? undefined,
  });
  return created.email_template_id;
}

/** Brings one language's copy up to date. Returns whether it was saved. */
async function pushBrazeCopy(input: {
  client: BrazeTemplatesClient;
  library: ReturnType<typeof createBrazeCopyLibrary>;
  mapping: BrazeSyncState;
  suffix: string;
  sourceEnvelope: string;
  approved: Record<string, string>;
  overwriteWhenRemoteNewer: boolean;
  warn: (message: string) => void;
  onRemoteNewer: () => void;
}): Promise<boolean> {
  const { client, mapping, suffix } = input;
  const kind = mapping.resourceKind;
  const copyName =
    kind === "email_template"
      ? brazeEmailCopyName(mapping.sourceName, suffix)
      : brazeContentBlockCopyName(mapping.sourceName, suffix);
  const knownId = mapping.localeCopyIds?.[suffix] ?? null;
  let copyId: string | null = knownId;
  let remote = copyId ? await readRemoteCopy(client, kind, copyId) : null;
  if (!remote) {
    // It is new, or somebody deleted it in Braze.
    copyId = await input.library(kind, copyName);
    remote = copyId && copyId !== knownId ? await readRemoteCopy(client, kind, copyId) : null;
  }
  if (!remote) {
    copyId = null;
  }

  const lastHash = copyId === knownId ? mapping.lastPushContentHash?.[suffix] : undefined;
  const isEmpty = !Object.values(remote?.fields ?? {}).some((text) => text.trim());
  const { fields, keptFields } = buildBrazeCopy({
    kind,
    sourceEnvelope: input.sourceEnvelope,
    approved: input.approved,
    copy: isEmpty ? null : (remote?.fields ?? null),
    mayRebuild: lastHash != null,
  });
  const contentHash = hashBrazeFields(kind, fields);
  const remember = (id: string, updatedAt?: string) =>
    rememberCopy({
      mapping,
      suffix,
      copyId: id,
      copyName,
      contentHash,
      textsHash: hashBrazeCopyTexts(kind, fields),
      updatedAt,
    });
  if (keptFields.length > 0) {
    const names = keptFields.map((name) => name.replaceAll("_", " ")).join(" and ");
    input.warn(
      lastHash == null
        ? `the ${names} of the copy in Braze has other paragraphs than the source, so it was left as it is. Delete the copy to have a push make a new one.`
        : `the ${names} has other paragraphs now, and is updated once all its text is approved.`,
    );
  }

  if (copyId && remote && hashBrazeFields(kind, remote.fields) === contentHash) {
    await remember(copyId, remote.updatedAt);
    return false;
  }
  if (
    remote &&
    !isEmpty &&
    shouldSkipBrazeLocalePush({
      lastHash,
      contentHash,
      overwriteWhenRemoteNewer: input.overwriteWhenRemoteNewer,
      remoteUpdatedAt: remote.updatedAt,
      lastPushedAt: copyId === knownId ? lastPushedAtForBrazeLocale(mapping, suffix) : null,
    })
  ) {
    if (lastHash !== contentHash) {
      input.onRemoteNewer();
      input.warn("left as it is, because the copy was changed in Braze after the last push.");
    }
    return false;
  }
  const savedId = await saveCopy({ client, mapping, copyId, copyName, fields });
  await remember(savedId);
  // Braze's own time of our save tells a later change by a teammate from it.
  const saved = await readRemoteCopy(client, kind, savedId).catch(() => null);
  if (saved?.updatedAt) {
    await remember(savedId, saved.updatedAt);
  }
  return true;
}

/** Remembers a copy as soon as it exists, so that the next push updates it. */
async function rememberCopy(input: {
  mapping: BrazeSyncState;
  suffix: string;
  copyId: string;
  copyName: string;
  contentHash: string;
  textsHash: string;
  /** Braze's time of the copy. Without it, our own clock's. */
  updatedAt?: string;
}) {
  const { mapping, suffix } = input;
  const now = new Date();
  const updatedAt = new Date(input.updatedAt ?? "");
  const changes = {
    localeCopyIds: { ...mapping.localeCopyIds, [suffix]: input.copyId },
    localeCopyNames: { ...mapping.localeCopyNames, [suffix]: input.copyName },
    lastPushContentHash: { ...mapping.lastPushContentHash, [suffix]: input.contentHash },
    importedTranslationHashes: { ...mapping.importedTranslationHashes, [suffix]: input.textsHash },
    lastPushedAt: now,
    extra: {
      ...mapping.extra,
      [LAST_PUSHED_AT_BY_LOCALE_KEY]: {
        ...readLastPushedAtByLocale(mapping.extra),
        [suffix]: (Number.isNaN(updatedAt.getTime()) ? now : updatedAt).toISOString(),
      },
    },
  };
  Object.assign(mapping, changes);
  await db
    .update(schema.brazeTemplateSyncStates)
    .set({ ...changes, status: "active", lastError: null, updatedAt: now })
    .where(eq(schema.brazeTemplateSyncStates.id, mapping.id));
}
