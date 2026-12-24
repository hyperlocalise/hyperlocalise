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
import { and, eq, inArray, isNull } from "drizzle-orm";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import { getLatestRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { waitForSourceFileVersionIngest } from "@/lib/intercom/wait-for-source-file-ingest";
import { isErr } from "@/lib/primitives/result/results";
import {
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";
import { createTranslationJobEventQueue } from "@/lib/workflow/queues";

import {
  formatMailchimpApiError,
  type MailchimpCampaignSummary,
  type MailchimpClient,
} from "./client";
import type { MailchimpResourceKind } from "./constants";
import { loadMailchimpAutomationClient } from "./credentials";
import {
  DEFAULT_MAILCHIMP_EXISTING_TRANSLATION_POLICY,
  isMailchimpExistingTranslationPolicy,
  type MailchimpExistingTranslationPolicy,
} from "./existing-translation-policy";
import {
  buildMailchimpSourcePath,
  hashMailchimpContent,
  serializeMailchimpEnvelope,
} from "./html-envelope";
import {
  isMailchimpLocaleCopyName,
  mailchimpCopyName,
  resolveMailchimpSourceLocale,
} from "./locale";
import { resolveMailchimpCampaignRecreateForCopy } from "./campaign-recreate";
import { selectedMailchimpResourceIds, shouldImportMailchimpResource } from "./import-scope";
import { listMailchimpLibrary } from "./list-library";
import {
  MAILCHIMP_PREVIEW_CAMPAIGN_TITLE,
  resolveCampaignHtml,
  resolveTemplateHtml,
} from "./remote-html";
import { seedMailchimpLocaleCopies } from "./seed-mailchimp-locale-copies";
import {
  isMailchimpTemplateImportable,
  mailchimpTemplateSkipReason,
} from "./template-importability";
import type { MailchimpCampaignRecreateFields } from "./types";
import { MAILCHIMP_MERGE_TAG_PATTERN } from "./variables";

const logger = createLogger("import-mailchimp-content");

type ImportItemOutcome = {
  status: "imported" | "skipped" | "failed";
  jobId?: string;
  warning?: string;
};
const jobQueue = createTranslationJobEventQueue();

const COVERED_JOB_STATUSES = ["queued", "running", "waiting_for_review", "succeeded"] as const;

export type ImportMailchimpContentResult = {
  imported: number;
  skipped: number;
  failed: number;
  jobsCreated: number;
  jobIds: string[];
  warnings: string[];
};

function readJobSourceFileId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const sourceFileId = (payload as { sourceFileId?: unknown }).sourceFileId;
  return typeof sourceFileId === "string" && sourceFileId.trim().length > 0 ? sourceFileId : null;
}

function readJobTargetLocales(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }
  const targetLocales = (payload as { targetLocales?: unknown }).targetLocales;
  if (!Array.isArray(targetLocales)) {
    return [];
  }
  return targetLocales.filter(
    (locale): locale is string => typeof locale === "string" && locale.trim().length > 0,
  );
}

function resolveTargetLocales(input: {
  automation: WorkspaceAutomationRecord;
  projectTargetLocales: readonly string[];
  sourceLocale: string;
}): string[] {
  const createJob = input.automation.toolConfig.createNativeTmsJob;
  const configured =
    createJob?.useProjectTargetLocales === false && createJob?.targetLocales?.length
      ? createJob.targetLocales
      : [...input.projectTargetLocales];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const locale of configured) {
    const trimmed = locale.trim();
    if (!trimmed || trimmed.toLowerCase() === input.sourceLocale.toLowerCase()) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

async function loadCoveredJobs(input: { organizationId: string; projectId: string }) {
  const rows = await db
    .select({ inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.organizationId, input.organizationId),
        eq(schema.jobs.projectId, input.projectId),
        eq(schema.jobs.kind, "translation"),
        inArray(schema.jobs.status, [...COVERED_JOB_STATUSES]),
      ),
    );
  return rows.map((row) => ({
    sourceFileId: readJobSourceFileId(row.inputPayload),
    targetLocales: readJobTargetLocales(row.inputPayload),
  }));
}

async function upsertSourceFile(input: {
  organizationId: string;
  project: { id: string };
  sourcePath: string;
  html: string;
  hash: string;
  sourceLocale: string;
  workflowRunId?: string | null;
}): Promise<string | null> {
  const latest = await getLatestRepositorySourceFileVersion({
    organizationId: input.organizationId,
    projectId: input.project.id,
    sourcePath: input.sourcePath,
  });
  if (latest?.sourceHash === input.hash && latest.storedFileId) {
    if (latest.ingestState === "ingested") {
      return latest.storedFileId;
    }
    if (latest.ingestState != null && latest.ingestState !== "failed") {
      const ingest = await waitForSourceFileVersionIngest({
        organizationId: input.organizationId,
        sourceFileVersionId: latest.id,
      });
      if (ingest === "ingested") {
        return latest.storedFileId;
      }
    }
  }

  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.project.id),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project) {
    return null;
  }

  const uploaded = await uploadSourceFile({
    organizationId: input.organizationId,
    project,
    sourcePath: input.sourcePath,
    sourceHash: input.hash,
    sourceLocale: input.sourceLocale,
    uploadSurface: "mailchimp_automation",
    workflowRunId: input.workflowRunId,
    file: {
      filename: input.sourcePath.split("/").pop() ?? "content.html",
      contentType: "text/html",
      content: new TextEncoder().encode(input.html),
    },
  });
  if (!uploaded.ok || uploaded.value.destination !== "native") {
    return null;
  }
  const ingest = await waitForSourceFileVersionIngest({
    organizationId: input.organizationId,
    sourceFileVersionId: uploaded.value.file.sourceFileVersionId,
  });
  if (ingest !== "ingested") {
    return null;
  }
  return uploaded.value.file.id;
}

type SyncState = typeof schema.mailchimpContentSyncStates.$inferSelect;

async function loadSyncState(input: {
  organizationId: string;
  automationId: string;
  resourceKind: MailchimpResourceKind;
  sourceId: string;
}): Promise<SyncState | null> {
  const [row] = await db
    .select()
    .from(schema.mailchimpContentSyncStates)
    .where(
      and(
        eq(schema.mailchimpContentSyncStates.organizationId, input.organizationId),
        eq(schema.mailchimpContentSyncStates.automationId, input.automationId),
        eq(schema.mailchimpContentSyncStates.resourceKind, input.resourceKind),
        eq(schema.mailchimpContentSyncStates.sourceId, input.sourceId),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function rememberSyncState(
  values: Omit<
    typeof schema.mailchimpContentSyncStates.$inferInsert,
    "status" | "lastError" | "lastImportedAt"
  >,
): Promise<void> {
  const { organizationId, automationId, resourceKind, sourceId, ...changed } = values;
  const state = {
    ...changed,
    lastImportedAt: new Date(),
    status: "active" as const,
    lastError: null,
  };
  await db
    .insert(schema.mailchimpContentSyncStates)
    .values({ organizationId, automationId, resourceKind, sourceId, ...state })
    .onConflictDoUpdate({
      target: [
        schema.mailchimpContentSyncStates.organizationId,
        schema.mailchimpContentSyncStates.automationId,
        schema.mailchimpContentSyncStates.resourceKind,
        schema.mailchimpContentSyncStates.sourceId,
      ],
      set: { ...state, updatedAt: new Date() },
    });
}

/** Makes a translation that loses a merge tag a mistake, unless people chose the file's own rules. */
async function protectMergeTags(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
}): Promise<void> {
  const [project] = await db
    .select({ patterns: schema.projects.placeholderPatterns })
    .from(schema.projects)
    .where(eq(schema.projects.id, input.projectId))
    .limit(1);
  await db
    .update(schema.repositorySourceFiles)
    .set({
      placeholderPatterns: [
        ...new Set([...(project?.patterns ?? []), MAILCHIMP_MERGE_TAG_PATTERN]),
      ],
    })
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
        isNull(schema.repositorySourceFiles.placeholderPatterns),
      ),
    );
}

async function maybeCreateJob(input: {
  automation: WorkspaceAutomationRecord;
  organizationId: string;
  projectId: string;
  sourceFileId: string;
  sourceLocale: string;
  targetLocales: string[];
  openJobs: Array<{ sourceFileId: string | null; targetLocales: readonly string[] }>;
  resourceLabel: string;
}): Promise<{ jobId?: string; warning?: string }> {
  const createJob = input.automation.toolConfig.createNativeTmsJob;
  if (!createJob?.enabled) {
    return {
      warning: `No translation job created for ${input.resourceLabel}: Create native TMS job is disabled on this automation.`,
    };
  }
  if (input.targetLocales.length === 0) {
    return {
      warning: `No translation job created for ${input.resourceLabel}: the project has no target locales besides the source locale.`,
    };
  }
  const uncovered = input.targetLocales.filter(
    (locale) =>
      !input.openJobs.some(
        (job) =>
          job.sourceFileId === input.sourceFileId &&
          job.targetLocales.some((entry) => entry.toLowerCase() === locale.toLowerCase()),
      ),
  );
  if (uncovered.length === 0) {
    return {
      warning: `No translation job created for ${input.resourceLabel}: existing jobs already cover all target locales.`,
    };
  }
  const created = await createFileTranslationJob({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceFileId: input.sourceFileId,
    sourceLocale: input.sourceLocale,
    targetLocales: uncovered,
    fileFormat: "html",
    metadata: { uploadSurface: "mailchimp_automation" },
  });
  if (!created.ok) {
    logger.warn(
      {
        resourceLabel: input.resourceLabel,
        code: created.code,
        message: created.message,
      },
      "mailchimp translation job create failed",
    );
    return {
      warning: `No translation job created for ${input.resourceLabel}: ${created.message}`,
    };
  }
  if (input.automation.toolConfig.assignTranslateWithAgent?.enabled) {
    await enqueueExistingFileTranslationJob({
      organizationId: input.organizationId,
      jobId: created.jobId,
      jobQueue,
    });
  }
  input.openJobs.push({ sourceFileId: input.sourceFileId, targetLocales: uncovered });
  return { jobId: created.jobId };
}

type ImportContext = {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  projectId: string;
  client: MailchimpClient;
  sourceLocale: string;
  targetLocales: string[];
  workflowRunId?: string | null;
  openJobs: Array<{ sourceFileId: string | null; targetLocales: readonly string[] }>;
  policy: MailchimpExistingTranslationPolicy;
  /** The locale copies in Mailchimp by name, where a name leads to one source only. */
  copyIdByName: Record<MailchimpResourceKind, ReadonlyMap<string, string>>;
  campaigns: MailchimpCampaignSummary[];
};

/** Saves a campaign or template as a file, with the translations that Mailchimp has, and opens a job. */
async function importItem(
  context: ImportContext,
  item: {
    kind: MailchimpResourceKind;
    id: string;
    name: string;
    fields: { subject: string; previewText?: string; fromName?: string; html: string };
    campaignRecreate: MailchimpCampaignRecreateFields | null;
    warnings: string[];
  },
): Promise<ImportItemOutcome> {
  const { organizationId, projectId, automation, sourceLocale, targetLocales } = context;
  const envelope = serializeMailchimpEnvelope(item.fields);
  const contentHash = hashMailchimpContent(envelope.html);
  const identity = {
    organizationId,
    automationId: automation.id,
    resourceKind: item.kind,
    sourceId: item.id,
  };
  const previous = await loadSyncState(identity);
  const inSameProject = previous?.projectId === projectId;
  // An item keeps its file when it is renamed in Mailchimp, so its translations stay with it.
  const sourcePath = inSameProject ? previous.sourcePath : buildMailchimpSourcePath(item);

  const sourceFileId = await upsertSourceFile({
    organizationId,
    project: { id: projectId },
    sourcePath,
    html: envelope.html,
    hash: contentHash,
    sourceLocale,
    workflowRunId: context.workflowRunId,
  });
  if (!sourceFileId) {
    return {
      status: "failed",
      warning: `Could not save ${item.kind} "${item.name}" (${item.id}) as a file.`,
    };
  }
  await protectMergeTags({ organizationId, projectId, sourcePath });

  const seed = await seedMailchimpLocaleCopies({
    client: context.client,
    organizationId,
    projectId,
    sourcePath,
    sourceName: item.name,
    sourceEnvelopeHtml: envelope.html,
    resourceKind: item.kind,
    targetLocales,
    policy: context.policy,
    knownCopyIds: previous?.localeCopyIds ?? {},
    importedHashes: inSameProject ? previous.importedTranslationHashes : {},
    copyIdByName: context.copyIdByName[item.kind],
  });
  await rememberSyncState({
    ...identity,
    projectId,
    sourceName: item.name,
    sourcePath,
    sourceLocale,
    sourceContentHash: contentHash,
    sourceHtml: item.fields.html,
    htmlMergeTokens: envelope.htmlTokens,
    campaignRecreate: item.campaignRecreate,
    localeCopyIds: seed.localeCopyIds,
    localeCopyNames: Object.fromEntries(
      Object.keys(seed.localeCopyIds).map((locale) => [
        locale,
        mailchimpCopyName(item.name, locale),
      ]),
    ),
    importedTranslationHashes: seed.importedHashes,
  });

  const openLocales = targetLocales.filter((locale) => !seed.completeLocales.includes(locale));
  const job =
    openLocales.length === 0 && targetLocales.length > 0
      ? {}
      : await maybeCreateJob({
          automation,
          organizationId,
          projectId,
          sourceFileId,
          sourceLocale,
          targetLocales: openLocales,
          openJobs: context.openJobs,
          resourceLabel: `${item.kind} "${item.name}"`,
        });
  const warnings = [...item.warnings, ...seed.warnings, ...(job.warning ? [job.warning] : [])];
  return {
    status: "imported",
    jobId: job.jobId,
    warning: warnings.length > 0 ? warnings.join(" ") : undefined,
  };
}

async function importCampaign(
  context: ImportContext,
  campaignId: string,
): Promise<ImportItemOutcome> {
  const campaign = await context.client.getCampaign(campaignId);
  const { settings } = campaign;
  const name = settings.title?.trim() || settings.subject_line?.trim() || campaignId;
  if (isMailchimpLocaleCopyName(name)) {
    return {
      status: "skipped",
      warning: `Skipped campaign "${name}" (${campaignId}): name looks like a locale copy.`,
    };
  }
  const html = resolveCampaignHtml(await context.client.getCampaignContent(campaignId));
  if (!html) {
    return {
      status: "skipped",
      warning: `Skipped campaign "${name}" (${campaignId}): Mailchimp returned no HTML content.`,
    };
  }
  const campaignRecreate = await resolveMailchimpCampaignRecreateForCopy(context.client, campaign);
  return importItem(context, {
    kind: "campaign",
    id: campaignId,
    name,
    fields: {
      subject: settings.subject_line ?? "",
      previewText: settings.preview_text,
      fromName: settings.from_name,
      html,
    },
    campaignRecreate,
    warnings: campaignRecreate
      ? []
      : [
          `Campaign "${name}" (${campaignId}): push cannot create locale copies until Mailchimp has an audience with campaign defaults (from email), or the source campaign has a list and reply-to.`,
        ],
  });
}

async function importTemplate(
  context: ImportContext,
  templateId: string,
): Promise<ImportItemOutcome> {
  const template = await context.client.getTemplate(templateId);
  const name = template.name?.trim() || templateId;
  const skipReason = mailchimpTemplateSkipReason({
    id: template.id,
    name,
    type: template.type ?? "user",
    content_type: template.content_type,
    drag_and_drop: template.drag_and_drop,
    active: template.active,
  });
  if (skipReason) {
    return { status: "skipped", warning: `Skipped "${name}": ${skipReason}.` };
  }
  if (isMailchimpLocaleCopyName(name)) {
    return {
      status: "skipped",
      warning: `Skipped template "${name}" (${templateId}): name looks like a locale copy.`,
    };
  }
  const html = await resolveTemplateHtml(context.client, templateId, template, context.campaigns);
  if (!html) {
    return {
      status: "skipped",
      warning: `Skipped template "${name}" (${templateId}): Mailchimp does not expose this template's HTML. Import a campaign that uses it instead.`,
    };
  }
  return importItem(context, {
    kind: "template",
    id: templateId,
    name,
    // Its name is not part of the email, and copies are named after the source.
    fields: { subject: "", html },
    campaignRecreate: null,
    warnings: [],
  });
}

/** The ids of locale copies by name. Copies of sources with the same name cannot be told apart. */
function copyIdsByName(items: { id: string; name: string }[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const { name } of items) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return new Map(
    items
      .filter(({ name }) => {
        const sourceName = name.slice(0, name.lastIndexOf("[")).trim();
        return isMailchimpLocaleCopyName(name) && (counts.get(sourceName) ?? 0) <= 1;
      })
      .map(({ id, name }) => [name, id]),
  );
}

export async function runImportMailchimpContent(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  workflowRunId?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<ImportMailchimpContentResult> {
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
    throw new Error(loaded.error.message);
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
    throw new Error("mailchimp_project_required");
  }

  const sourceLocale = resolveMailchimpSourceLocale(project.sourceLocale);
  const targetLocales = resolveTargetLocales({
    automation: input.automation,
    projectTargetLocales: project.targetLocales ?? [],
    sourceLocale,
  });
  const openJobs = await loadCoveredJobs({ organizationId: input.organizationId, projectId });

  const result: ImportMailchimpContentResult = {
    imported: 0,
    skipped: 0,
    failed: 0,
    jobsCreated: 0,
    jobIds: [],
    warnings: [],
  };

  const selectedCampaigns = selectedMailchimpResourceIds(mailchimp.campaignIds);
  const selectedTemplates = selectedMailchimpResourceIds(mailchimp.templateIds);
  const policy = isMailchimpExistingTranslationPolicy(mailchimp.existingTranslationPolicy)
    ? mailchimp.existingTranslationPolicy
    : DEFAULT_MAILCHIMP_EXISTING_TRANSLATION_POLICY;
  const library = await listMailchimpLibrary(loaded.value.client);
  result.warnings.push(...library.warnings);

  const campaigns = await loaded.value.client.listRegularCampaigns();
  const templates = await loaded.value.client.listUserTemplates();

  const context: ImportContext = {
    organizationId: input.organizationId,
    automation: input.automation,
    projectId,
    client: loaded.value.client,
    sourceLocale,
    targetLocales,
    workflowRunId: input.workflowRunId,
    openJobs,
    policy,
    copyIdByName: {
      campaign: copyIdsByName(
        campaigns.map(({ id, settings }) => ({ id, name: settings.title?.trim() ?? "" })),
      ),
      template: copyIdsByName(
        templates.map(({ id, name }) => ({ id: String(id), name: name.trim() })),
      ),
    },
    campaigns,
  };
  const addOutcome = (outcome: ImportItemOutcome) => {
    result[outcome.status] += 1;
    if (outcome.warning) {
      result.warnings.push(outcome.warning);
    }
    if (outcome.jobId) {
      result.jobsCreated += 1;
      result.jobIds.push(outcome.jobId);
    }
  };
  const failedOutcome = (label: string, sourceId: string, error: unknown): ImportItemOutcome => {
    const message = formatMailchimpApiError(error);
    logger.warn({ sourceId, error: message }, "mailchimp import failed");
    return { status: "failed", warning: `${label}: ${message}` };
  };

  for (const item of campaigns) {
    if (
      !shouldImportMailchimpResource({
        resourceId: item.id,
        selectedIds: selectedCampaigns,
        selectedOtherIds: selectedTemplates,
      })
    ) {
      continue;
    }
    if (item.settings.title?.startsWith(MAILCHIMP_PREVIEW_CAMPAIGN_TITLE)) {
      continue;
    }
    addOutcome(
      await importCampaign(context, item.id).catch((error: unknown) =>
        failedOutcome(`Campaign "${item.settings.title?.trim() || item.id}"`, item.id, error),
      ),
    );
  }

  for (const item of templates) {
    const id = String(item.id);
    if (
      !shouldImportMailchimpResource({
        resourceId: id,
        selectedIds: selectedTemplates,
        selectedOtherIds: selectedCampaigns,
      })
    ) {
      continue;
    }
    if (!isMailchimpTemplateImportable(item)) {
      result.skipped += 1;
      const name = item.name?.trim() || id;
      const reason = mailchimpTemplateSkipReason(item);
      if (selectedTemplates.has(id) && reason) {
        result.warnings.push(`Skipped "${name}": ${reason}.`);
      }
      continue;
    }
    addOutcome(
      await importTemplate(context, id).catch((error: unknown) =>
        failedOutcome(`Template "${item.name?.trim() || id}"`, id, error),
      ),
    );
  }

  return result;
}
