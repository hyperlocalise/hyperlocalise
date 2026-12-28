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
import { getLatestRepositorySourceFileVersion } from "@/lib/file-storage/records";
import {
  readFileTranslationJobSourceFileId,
  readFileTranslationJobTargetLocales,
} from "@/lib/intercom/import-intercom-jobs";
import { waitForSourceFileVersionIngest } from "@/lib/intercom/wait-for-source-file-ingest";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";
import {
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import {
  importApprovedProjectTranslationsFromEntries,
  ProjectTranslationService,
} from "@/lib/projects/translations/project-translation-service";
import { createTranslationJobEventQueue } from "@/lib/workflow/queues";

import {
  CustomerIoApiError,
  getCustomerIoBroadcastActionTranslation,
  getCustomerIoCampaignActionTranslation,
  getCustomerIoNewsletterActionTranslation,
  getCustomerIoTransactionalActionTranslation,
  listCustomerIoBroadcastActions,
  listCustomerIoBroadcasts,
  listCustomerIoCampaignActions,
  listCustomerIoCampaigns,
  listCustomerIoNewsletterActions,
  listCustomerIoNewsletters,
  listCustomerIoTransactionalActions,
  listCustomerIoTransactionalMessages,
  type CustomerIoAction,
} from "./client";
import type { CustomerIoResourceKind } from "./constants";
import { loadCustomerIoAutomationClient, type CustomerIoAutomationClient } from "./credentials";
import {
  customerIoTranslationPresence,
  decideCustomerIoExistingTranslationAction,
  DEFAULT_CUSTOMER_IO_EXISTING_TRANSLATION_POLICY,
  isCustomerIoExistingTranslationPolicy,
} from "./existing-translation-policy";
import {
  intersectCustomerIoJobLocales,
  leftoverCustomerIoJobLocalesNotCoveredByOpenJobs,
} from "./job-locales";
import { mapProjectLocalesToCustomerIo } from "./locale";
import {
  buildCustomerIoBroadcastSourcePath,
  buildCustomerIoCampaignSourcePath,
  buildCustomerIoNewsletterSourcePath,
  buildCustomerIoTransactionalSourcePath,
  customerIoTranslationMapFromRemote,
  extractCustomerIoActionStrings,
  hashCustomerIoTranslationMap,
  isSameCustomerIoText,
  isCustomerIoLocalizableActionType,
  serializeCustomerIoTranslationMap,
  type CustomerIoTranslationMap,
} from "./translation-map";
import {
  buildCustomerIoEmailSourcePath,
  hashCustomerIoEmailEnvelope,
  isCustomerIoHtmlActionType,
  seedEntriesForCustomerIoEmailFields,
  serializeCustomerIoEmailEnvelope,
} from "./html-envelope";
import {
  getCustomerIoDesignStudioEmail,
  getCustomerIoDesignStudioTranslation,
  listCustomerIoDesignStudioEmails,
  matchCustomerIoDesignStudioLanguage,
  matchCustomerIoDesignStudioEmailsByName,
  type CustomerIoDesignStudioEmail,
  type CustomerIoDesignStudioEmailSummary,
} from "./design-studio-client";

const logger = createLogger("import-customer-io-campaigns");
const jobQueue = createTranslationJobEventQueue();
export const CUSTOMER_IO_IMPORT_CONCURRENCY = 3;

/** A job for a version of a file covers its languages, also once it is done. */
const COVERED_JOB_STATUSES = ["queued", "running", "waiting_for_review", "succeeded"] as const;

export function selectedCustomerIoResourceIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0))];
}

export function selectedCustomerIoActionIds(
  entries: Record<string, string[]>,
  resourceId: string,
): string[] | null {
  const ids = selectedCustomerIoResourceIds(entries[resourceId.trim()] ?? []);
  return ids.length > 0 ? ids : null;
}

export function shouldListAllCustomerIoResources(ids: readonly string[]): boolean {
  return selectedCustomerIoResourceIds(ids).length === 0;
}

export function isCustomerIoLocaleImportComplete(input: {
  sourceMap: CustomerIoTranslationMap;
  remoteMap: CustomerIoTranslationMap;
  importedCount: number;
}): boolean {
  if (input.importedCount <= 0) {
    return false;
  }
  const sourceKeys = Object.keys(input.sourceMap);
  if (sourceKeys.length === 0) {
    return false;
  }
  return sourceKeys.every((key) => (input.remoteMap[key] ?? "").trim().length > 0);
}

/**
 * Whether a locale needs no translation job after seeding remote entries.
 * HTML actions (email, in_app) never complete via seeding: only
 * subject/preheader seed as single-text fields, while the HTML body holds
 * many text nodes that cannot map to the whole-body remote string — the body
 * always goes through Jobs.
 */
export function isCustomerIoLocaleSeedComplete(input: {
  actionType: string;
  sourceMap: CustomerIoTranslationMap;
  remoteMap: CustomerIoTranslationMap;
  importedCount: number;
}): boolean {
  if (isCustomerIoHtmlActionType(input.actionType)) {
    return false;
  }
  return isCustomerIoLocaleImportComplete(input);
}

export type ImportCustomerIoCampaignsResult = {
  imported: number;
  skipped: number;
  failed: number;
  jobsCreated: number;
  broadcasts: string[];
  unmappedProjectTargets: string[];
  warnings: string[];
};

export type CustomerIoImportResource = {
  kind: CustomerIoResourceKind;
  id: string;
  name: string;
};

type CustomerIoLocaleMapping = ReturnType<typeof mapProjectLocalesToCustomerIo>;

function permissionErrorMessage(error: unknown): string {
  if (error instanceof CustomerIoApiError && error.code === "customer_io_forbidden") {
    return "This API key is missing Customer.io permission for this resource.";
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function shouldTreatRemoteTranslationAsEmpty(error: unknown): boolean {
  if (!(error instanceof CustomerIoApiError)) {
    return false;
  }
  // 404 = language variant does not exist yet. 400 = Customer.io rejected the
  // language tag (e.g. zh-CN when that locale is not enabled/known). In both
  // cases there is nothing to seed — leave the locale for Jobs instead of
  // failing the whole action before its source file is written.
  return error.status === 404 || error.status === 400;
}

export async function runImportCustomerIoCampaigns(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  workflowRunId?: string;
}): Promise<ImportCustomerIoCampaignsResult> {
  const config = input.automation.toolConfig.customerIo;
  if (!config?.enabled) {
    return {
      imported: 0,
      skipped: 0,
      failed: 0,
      jobsCreated: 0,
      broadcasts: [],
      unmappedProjectTargets: [],
      warnings: [],
    };
  }
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    return {
      imported: 0,
      skipped: 0,
      failed: 0,
      jobsCreated: 0,
      broadcasts: [],
      unmappedProjectTargets: [],
      warnings: [],
    };
  }

  const loaded = await loadCustomerIoAutomationClient({
    localOrganizationId: input.organizationId,
    workosUserId: config.workosUserId,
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
    return {
      imported: 0,
      skipped: 0,
      failed: 0,
      jobsCreated: 0,
      broadcasts: [],
      unmappedProjectTargets: [],
      warnings: [],
    };
  }

  const projectTargetLocales = Array.isArray(project.targetLocales)
    ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
    : [];
  const localeMapping = mapProjectLocalesToCustomerIo({
    projectSourceLocale: project.sourceLocale ?? "en",
    projectTargetLocales,
  });
  const sourceSuffix = localeMapping.sourceSuffix;
  if (!sourceSuffix) {
    return {
      imported: 0,
      skipped: 0,
      failed: 0,
      jobsCreated: 0,
      broadcasts: [],
      unmappedProjectTargets: [],
      warnings: [],
    };
  }

  const policy = isCustomerIoExistingTranslationPolicy(config.existingTranslationPolicy)
    ? config.existingTranslationPolicy
    : DEFAULT_CUSTOMER_IO_EXISTING_TRANSLATION_POLICY;

  const openJobs = await loadOpenCustomerIoFileTranslationJobs({
    organizationId: input.organizationId,
    projectId,
  });

  const actionSelections: Record<CustomerIoResourceKind, Record<string, string[]>> = {
    broadcast: config.broadcastActions ?? {},
    campaign: config.campaignActions ?? {},
    newsletter: config.newsletterActions ?? {},
    transactional: config.transactionalMessageActions ?? {},
  };

  const resources = await resolveCustomerIoImportResources(loaded.value, {
    broadcastIds: selectedCustomerIoResourceIds([
      ...config.broadcastIds,
      ...Object.keys(actionSelections.broadcast),
    ]),
    campaignIds: selectedCustomerIoResourceIds([
      ...config.campaignIds,
      ...Object.keys(actionSelections.campaign),
    ]),
    newsletterIds: selectedCustomerIoResourceIds([
      ...(config.newsletterIds ?? []),
      ...Object.keys(actionSelections.newsletter),
    ]),
    transactionalMessageIds: selectedCustomerIoResourceIds([
      ...(config.transactionalMessageIds ?? []),
      ...Object.keys(actionSelections.transactional),
    ]),
  });

  let imported = 0;
  let skipped = 0;
  let failed = 0;
  let jobsCreated = 0;
  const resourceNames: string[] = [];
  const warnings: string[] = [];

  const results = await mapWithConcurrency(
    resources,
    CUSTOMER_IO_IMPORT_CONCURRENCY,
    async (resource) => {
      try {
        const totals = await importCustomerIoResource({
          organizationId: input.organizationId,
          automation: input.automation,
          projectId,
          workflowRunId: input.workflowRunId,
          client: loaded.value,
          localeMapping,
          policy,
          openJobs,
          resource,
          sourceLocale: sourceSuffix,
          actionIds: selectedCustomerIoActionIds(actionSelections[resource.kind], resource.id),
        });
        return { ...totals, name: resource.name };
      } catch (error) {
        logger.warn({ error: permissionErrorMessage(error) }, "customer.io import failed");
        return {
          imported: 0,
          skipped: 0,
          failed: 1,
          jobsCreated: 0,
          broadcasts: [] as string[],
          unmappedProjectTargets: [] as string[],
          warnings: [
            `${resource.kind} ${resource.id}: import failed (${permissionErrorMessage(error)})`,
          ],
          name: null as string | null,
        };
      }
    },
  );

  for (const result of results) {
    imported += result.imported;
    skipped += result.skipped;
    failed += result.failed;
    jobsCreated += result.jobsCreated;
    if (result.name) {
      resourceNames.push(result.name);
    }
    for (const warning of result.warnings ?? []) {
      if (warnings.length < 20 && !warnings.includes(warning)) {
        warnings.push(warning);
      }
    }
  }

  return {
    imported,
    skipped,
    failed,
    jobsCreated,
    broadcasts: resourceNames,
    unmappedProjectTargets: localeMapping.unmappedProjectTargets,
    warnings,
  };
}

export async function resolveCustomerIoImportResources(
  client: CustomerIoAutomationClient,
  ids: {
    broadcastIds: string[];
    campaignIds: string[];
    newsletterIds?: string[];
    transactionalMessageIds?: string[];
  },
): Promise<CustomerIoImportResource[]> {
  // Picking one campaign means only that one. Without any pick, everything is imported.
  const picked = Object.values(ids).some((kind) => kind.length > 0);
  const listed = <T>(kind: readonly string[] | undefined, list: () => Promise<T[]>) =>
    picked && !kind?.length ? Promise.resolve([]) : list();
  const connection = { apiKey: client.apiKey, region: client.region };
  const [broadcasts, campaigns, newsletters, transactionalMessages] = await Promise.all([
    listed(ids.broadcastIds, () => listCustomerIoBroadcasts(connection)),
    listed(ids.campaignIds, () => listCustomerIoCampaigns(connection)),
    listed(ids.newsletterIds, () => listCustomerIoNewsletters(connection)),
    listed(ids.transactionalMessageIds, () => listCustomerIoTransactionalMessages(connection)),
  ]);
  const broadcastFilter = new Set(ids.broadcastIds);
  const campaignFilter = new Set(ids.campaignIds);
  const newsletterFilter = new Set(ids.newsletterIds ?? []);
  const transactionalFilter = new Set(ids.transactionalMessageIds ?? []);
  const resources: CustomerIoImportResource[] = [];
  for (const broadcast of broadcasts) {
    if (broadcastFilter.size > 0 && !broadcastFilter.has(broadcast.id)) {
      continue;
    }
    resources.push({ kind: "broadcast", id: broadcast.id, name: broadcast.name });
  }
  for (const campaign of campaigns) {
    if (campaignFilter.size > 0 && !campaignFilter.has(campaign.id)) {
      continue;
    }
    resources.push({ kind: "campaign", id: campaign.id, name: campaign.name });
  }
  for (const newsletter of newsletters) {
    if (newsletterFilter.size > 0 && !newsletterFilter.has(newsletter.id)) {
      continue;
    }
    resources.push({ kind: "newsletter", id: newsletter.id, name: newsletter.name });
  }
  for (const message of transactionalMessages) {
    if (transactionalFilter.size > 0 && !transactionalFilter.has(message.id)) {
      continue;
    }
    resources.push({ kind: "transactional", id: message.id, name: message.name });
  }
  return resources;
}

async function importCustomerIoResource(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  projectId: string;
  workflowRunId?: string;
  client: CustomerIoAutomationClient;
  localeMapping: CustomerIoLocaleMapping;
  policy: "seed_empty" | "refresh_imported" | "overwrite_all";
  openJobs: Array<{ sourceFileId: string | null; targetLocales: readonly string[] }>;
  resource: CustomerIoImportResource;
  sourceLocale: string;
  actionIds: string[] | null;
}): Promise<ImportCustomerIoCampaignsResult> {
  const actions =
    input.resource.kind === "broadcast"
      ? await listCustomerIoBroadcastActions({
          apiKey: input.client.apiKey,
          region: input.client.region,
          broadcastId: input.resource.id,
        })
      : input.resource.kind === "campaign"
        ? await listCustomerIoCampaignActions({
            apiKey: input.client.apiKey,
            region: input.client.region,
            campaignId: input.resource.id,
          })
        : input.resource.kind === "newsletter"
          ? await listCustomerIoNewsletterActions({
              apiKey: input.client.apiKey,
              region: input.client.region,
              newsletterId: input.resource.id,
            })
          : await listCustomerIoTransactionalActions({
              apiKey: input.client.apiKey,
              region: input.client.region,
              transactionalMessageId: input.resource.id,
            });

  const totals: ImportCustomerIoCampaignsResult = {
    imported: 0,
    skipped: 0,
    failed: 0,
    jobsCreated: 0,
    broadcasts: [],
    unmappedProjectTargets: [],
    warnings: [],
  };

  const pushWarning = (message: string) => {
    if (totals.warnings.length < 20 && !totals.warnings.includes(message)) {
      totals.warnings.push(message);
    }
  };

  // Design Studio-linked emails cannot be read for translation writes through
  // the App API, and their content is component markup rather than the
  // compiled HTML the App API returns — resolve them once per resource so
  // email actions ingest (and later push) through the Design Studio API.
  // A listing failure falls back to the App API path per action below.
  const needsDesignStudio = actions.some(
    (action) =>
      action.type.trim().toLowerCase() === "email" &&
      action.language.trim() === "" &&
      (!input.actionIds || input.actionIds.includes(action.id)),
  );
  let designStudioEmails: CustomerIoDesignStudioEmailSummary[] | null = null;
  if (needsDesignStudio) {
    try {
      designStudioEmails = await listCustomerIoDesignStudioEmails({
        apiKey: input.client.apiKey,
        region: input.client.region,
        isLinked: true,
      });
    } catch (error) {
      logger.warn(
        { error: permissionErrorMessage(error) },
        "customer.io design studio list failed",
      );
    }
  }

  for (const action of actions) {
    const label = `${input.resource.kind} ${input.resource.id} action ${action.id}`;
    if (!isCustomerIoLocalizableActionType(action.type)) {
      totals.skipped += 1;
      pushWarning(`${label}: skipped (type "${action.type}" is not localizable)`);
      continue;
    }
    if (input.actionIds && !input.actionIds.includes(action.id)) {
      totals.skipped += 1;
      pushWarning(`${label}: skipped (not in selected actions)`);
      continue;
    }
    // Default-language content only: translated variants import as approved entries.
    if (action.language.trim() !== "") {
      totals.skipped += 1;
      pushWarning(`${label}: skipped (language "${action.language}" is not the default variant)`);
      continue;
    }
    const result = await importCustomerIoAction({ ...input, action, designStudioEmails }).catch(
      (error: unknown) => {
        // The other messages of the campaign still import.
        logger.warn({ error: permissionErrorMessage(error) }, "customer.io action import failed");
        return {
          imported: 0,
          skipped: 0,
          failed: 1,
          jobsCreated: 0,
          warnings: [`${label}: import failed (${permissionErrorMessage(error)})`],
        };
      },
    );
    totals.imported += result.imported;
    totals.skipped += result.skipped;
    totals.failed += result.failed;
    totals.jobsCreated += result.jobsCreated;
    for (const warning of result.warnings) {
      pushWarning(warning);
    }
  }
  return totals;
}

/**
 * Translatable source strings for a Design Studio email: the component
 * markup is the body (Jobs translate its text nodes), subject and preheader
 * seed like ordinary email fields.
 */
export function customerIoDesignStudioSourceMap(
  email: CustomerIoDesignStudioEmail,
): CustomerIoTranslationMap {
  const map: CustomerIoTranslationMap = { body: email.content.html };
  if (email.content.subject) {
    map.subject = email.content.subject;
  }
  if (email.content.preheaderText) {
    map.preheader_text = email.content.preheaderText;
  }
  return map;
}

/** HTML envelope for a Design Studio-linked email action. */
export function buildCustomerIoDesignStudioEnvelope(email: CustomerIoDesignStudioEmail): string {
  const sourceMap = customerIoDesignStudioSourceMap(email);
  return serializeCustomerIoEmailEnvelope({
    subject: sourceMap.subject ?? "",
    preheader_text: sourceMap.preheader_text,
    body: sourceMap.body ?? "",
    designStudioEmailId: email.id,
  });
}

async function resolveCustomerIoDesignStudioSource(input: {
  client: CustomerIoAutomationClient;
  resource: CustomerIoImportResource;
  action: CustomerIoAction;
  emails: CustomerIoDesignStudioEmailSummary[];
}): Promise<{ emailId: string; email: CustomerIoDesignStudioEmail } | "ambiguous" | null> {
  const matches = matchCustomerIoDesignStudioEmailsByName(input);
  const emails: CustomerIoDesignStudioEmail[] = [];
  for (const { id } of matches) {
    const email = await getCustomerIoDesignStudioEmail({
      apiKey: input.client.apiKey,
      region: input.client.region,
      emailId: id,
    });
    if (email) {
      emails.push(email);
    }
  }
  // The list has no subjects, so emails with one name are told apart once they are read.
  const subject = input.action.subject?.trim();
  const fitting =
    emails.length > 1 ? emails.filter(({ content }) => content.subject.trim() === subject) : emails;
  if (fitting.length === 1) {
    return { emailId: fitting[0]!.id, email: fitting[0]! };
  }
  return emails.length > 1 ? "ambiguous" : null;
}

async function importCustomerIoAction(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  projectId: string;
  workflowRunId?: string;
  client: CustomerIoAutomationClient;
  localeMapping: CustomerIoLocaleMapping;
  policy: "seed_empty" | "refresh_imported" | "overwrite_all";
  openJobs: Array<{ sourceFileId: string | null; targetLocales: readonly string[] }>;
  resource: CustomerIoImportResource;
  action: CustomerIoAction;
  sourceLocale: string;
  designStudioEmails?: CustomerIoDesignStudioEmailSummary[] | null;
}): Promise<ImportCustomerIoCampaignsResult> {
  let sourceMap = extractCustomerIoActionStrings(input.action);
  // Design Studio-linked email: ingest the component markup (plus subject /
  // preheader) from the linked email instead of the compiled App API body,
  // and remember the email UUID for push.
  let designStudio: { emailId: string; email: CustomerIoDesignStudioEmail } | null = null;
  const warnings: string[] = [];
  if (input.action.type.trim().toLowerCase() === "email" && input.designStudioEmails) {
    const resolved = await resolveCustomerIoDesignStudioSource({
      client: input.client,
      resource: input.resource,
      action: input.action,
      emails: input.designStudioEmails,
    });
    if (resolved === "ambiguous") {
      warnings.push(
        `${input.resource.kind} ${input.resource.id} action ${input.action.id}: several Design Studio emails share its name and subject. Give them different names in Customer.io, then import again, or its translations can't be pushed`,
      );
    } else {
      designStudio = resolved;
    }
    if (designStudio) {
      sourceMap = customerIoDesignStudioSourceMap(designStudio.email);
    }
  }
  if (Object.keys(sourceMap).length === 0) {
    return {
      imported: 0,
      skipped: 1,
      failed: 0,
      jobsCreated: 0,
      broadcasts: [],
      unmappedProjectTargets: [],
      warnings: [
        `${input.resource.kind} ${input.resource.id} action ${input.action.id}: skipped (no translatable subject/body/title strings)`,
      ],
    };
  }

  // HTML actions (email, in_app) store as HTML envelopes (body as HTML,
  // other fields as field blocks); every other localizable type keeps the
  // JSON map.
  const isHtml = isCustomerIoHtmlActionType(input.action.type);
  const emailHtml = isHtml
    ? serializeCustomerIoEmailEnvelope({
        subject: sourceMap.subject ?? "",
        preheader_text: sourceMap.preheader_text,
        body: sourceMap.body ?? "",
        designStudioEmailId: designStudio?.emailId,
      })
    : null;

  const emailKind =
    input.resource.kind === "broadcast"
      ? ("broadcasts" as const)
      : input.resource.kind === "campaign"
        ? ("campaigns" as const)
        : input.resource.kind === "newsletter"
          ? ("newsletters" as const)
          : ("transactional" as const);
  const sourcePath =
    isHtml && emailHtml
      ? buildCustomerIoEmailSourcePath({
          kind: emailKind,
          resourceId: input.resource.id,
          actionId: input.action.id,
        })
      : input.resource.kind === "broadcast"
        ? buildCustomerIoBroadcastSourcePath({
            broadcastId: input.resource.id,
            actionId: input.action.id,
          })
        : input.resource.kind === "campaign"
          ? buildCustomerIoCampaignSourcePath({
              campaignId: input.resource.id,
              actionId: input.action.id,
            })
          : input.resource.kind === "newsletter"
            ? buildCustomerIoNewsletterSourcePath({
                newsletterId: input.resource.id,
                actionId: input.action.id,
              })
            : buildCustomerIoTransactionalSourcePath({
                transactionalMessageId: input.resource.id,
                actionId: input.action.id,
              });

  const hash =
    isHtml && emailHtml
      ? hashCustomerIoEmailEnvelope(emailHtml)
      : hashCustomerIoTranslationMap(sourceMap);
  const latest = await getLatestRepositorySourceFileVersion({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath,
  });
  const sourceUnchanged = latest?.sourceHash === hash;

  const remoteByLocale = new Map<string, CustomerIoTranslationMap>();
  const remoteUpdatedAt = new Map<string, string | null | undefined>();
  const addRemote = (
    projectLocale: string,
    remote: Omit<Parameters<typeof customerIoTranslationMapFromRemote>[0], "type"> & {
      updatedAt?: string | null;
    },
  ) => {
    const map = customerIoTranslationMapFromRemote({ type: input.action.type, ...remote });
    // A new language starts as a copy of the message. That is no translation yet.
    if (!isSameCustomerIoText(map, sourceMap)) {
      remoteByLocale.set(projectLocale, map);
      remoteUpdatedAt.set(projectLocale, remote.updatedAt);
    }
  };
  for (let index = 0; index < input.localeMapping.jobTargetLocales.length; index += 1) {
    const projectLocale = input.localeMapping.jobTargetLocales[index];
    const suffix = input.localeMapping.customerIoSuffixes[index];
    if (!projectLocale || !suffix) {
      continue;
    }
    try {
      if (designStudio) {
        // Design Studio translations live on the linked email, addressed by
        // the email's own language casing (`zh-cn`). A missing language has
        // nothing to seed — like the App API path, it stays for Jobs.
        const remoteTag = matchCustomerIoDesignStudioLanguage(
          designStudio.email.availableLanguages,
          suffix,
        );
        if (remoteTag) {
          try {
            const translation = await getCustomerIoDesignStudioTranslation({
              apiKey: input.client.apiKey,
              region: input.client.region,
              emailId: designStudio.emailId,
              language: remoteTag,
            });
            if (translation) {
              addRemote(projectLocale, {
                subject: translation.content.subject,
                preheaderText: translation.content.preheaderText,
                body: translation.content.html,
                updatedAt: translation.updatedAt,
              });
            }
          } catch (error) {
            if (!shouldTreatRemoteTranslationAsEmpty(error)) {
              throw error;
            }
          }
        }
        continue;
      }
      const remote =
        input.resource.kind === "broadcast"
          ? await getCustomerIoBroadcastActionTranslation({
              apiKey: input.client.apiKey,
              region: input.client.region,
              broadcastId: input.resource.id,
              actionId: input.action.id,
              language: suffix,
            })
          : input.resource.kind === "campaign"
            ? await getCustomerIoCampaignActionTranslation({
                apiKey: input.client.apiKey,
                region: input.client.region,
                campaignId: input.resource.id,
                actionId: input.action.id,
                language: suffix,
              })
            : input.resource.kind === "newsletter"
              ? await getCustomerIoNewsletterActionTranslation({
                  apiKey: input.client.apiKey,
                  region: input.client.region,
                  newsletterId: input.resource.id,
                  actionId: input.action.id,
                  language: suffix,
                })
              : await getCustomerIoTransactionalActionTranslation({
                  apiKey: input.client.apiKey,
                  region: input.client.region,
                  transactionalMessageId: input.resource.id,
                  actionId: input.action.id,
                  language: suffix,
                });
      if (remote) {
        addRemote(projectLocale, remote);
      }
    } catch (error) {
      if (!shouldTreatRemoteTranslationAsEmpty(error)) {
        throw error;
      }
    }
  }

  const translationService = new ProjectTranslationService();

  // Write (and ingest) the source before seeding locale entries:
  // `importApprovedProjectTranslationsFromEntries` matches entries against
  // existing source keys, so seeding first would no-op on first import and
  // queue locales for jobs even when Customer.io already has translations.
  const sourceFileId = await writeCustomerIoActionSource({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath,
    hash,
    sourceUnchanged,
    sourceLocale: input.sourceLocale,
    content: isHtml && emailHtml ? emailHtml : serializeCustomerIoTranslationMap(sourceMap),
    contentType: isHtml ? "text/html" : "application/json",
    filename: isHtml ? "message.html" : "message.json",
    workflowRunId: input.workflowRunId,
  });
  if (!sourceFileId) {
    return {
      imported: 0,
      skipped: 0,
      failed: 1,
      jobsCreated: 0,
      broadcasts: [],
      unmappedProjectTargets: [],
      warnings: [
        `${input.resource.kind} ${input.resource.id} action ${input.action.id}: file was not saved/ingested (${sourcePath})`,
      ],
    };
  }

  const finished = new Set<string>();
  for (const projectLocale of input.localeMapping.jobTargetLocales) {
    const presence = await loadCustomerIoLocalePresence({
      translationService,
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath,
      targetLocale: projectLocale,
      // `refresh_imported` compares the stored import against the incoming
      // remote map. JSON maps round-trip through entry keys, so the stored
      // entries hash like-for-like; HTML emails seed only subject/preheader
      // while the body lives in Jobs, so a stored subset hash can never
      // match — keep HTML on the previous skip behavior.
      includeStoredHash: !isHtml,
    });
    if (
      sourceUnchanged &&
      presence.sourceKeyCount > 0 &&
      presence.translatedKeyCount >= presence.sourceKeyCount
    ) {
      finished.add(projectLocale);
    }
    const remoteMap = remoteByLocale.get(projectLocale);
    if (!remoteMap || Object.keys(remoteMap).length === 0) {
      continue;
    }
    // Somebody corrected the translation here since. An import would undo that.
    if (isAfter(presence.approvedAt, remoteUpdatedAt.get(projectLocale))) {
      continue;
    }
    const incomingHash = hashCustomerIoTranslationMap(remoteMap);
    const action = decideCustomerIoExistingTranslationAction({
      policy: input.policy,
      incomingHash,
      presence: presence.presence,
    });
    if (action === "skip") {
      continue;
    }
    // HTML bodies hold many HTML text nodes that cannot map to a whole-body
    // remote string, so only single-text fields seed; the body always goes
    // through Jobs.
    const seedEntries =
      isHtml && emailHtml
        ? seedEntriesForCustomerIoEmailFields({ sourceHtml: emailHtml, sourceMap, remoteMap })
        : remoteMap;
    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath,
      targetLocale: projectLocale,
      entries: seedEntries,
    });
    if (
      isCustomerIoLocaleSeedComplete({
        actionType: input.action.type,
        sourceMap,
        remoteMap,
        importedCount: result.imported,
      })
    ) {
      finished.add(projectLocale);
    }
  }
  const leftover = input.localeMapping.jobTargetLocales.filter((locale) => !finished.has(locale));

  const jobId = await maybeCreateCustomerIoJob({
    organizationId: input.organizationId,
    automation: input.automation,
    projectId: input.projectId,
    sourceFileId,
    sourceLocale: input.sourceLocale,
    targetLocales: leftover,
    fileFormat: isHtml ? "html" : "json",
    openJobs: input.openJobs,
  });

  return {
    imported: 1,
    skipped: 0,
    failed: 0,
    jobsCreated: jobId ? 1 : 0,
    broadcasts: [],
    unmappedProjectTargets: [],
    warnings,
  };
}

async function writeCustomerIoActionSource(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  hash: string;
  sourceUnchanged?: boolean;
  sourceLocale: string;
  content: string;
  contentType: "application/json" | "text/html";
  filename: string;
  workflowRunId?: string;
}): Promise<string | null> {
  const latest = await getLatestRepositorySourceFileVersion({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
  });
  if (input.sourceUnchanged && latest?.ingestState === "ingested" && latest.storedFileId) {
    return latest.storedFileId;
  }
  if (input.sourceUnchanged && latest?.id) {
    const ingest = await waitForSourceFileVersionIngest({
      organizationId: input.organizationId,
      sourceFileVersionId: latest.id,
    });
    if (ingest === "ingested") {
      return latest.storedFileId;
    }
  }

  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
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
    uploadSurface: "customer_io_automation",
    workflowRunId: input.workflowRunId,
    file: {
      filename: input.filename,
      contentType: input.contentType,
      content: new TextEncoder().encode(input.content),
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

async function maybeCreateCustomerIoJob(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  projectId: string;
  sourceFileId: string;
  sourceLocale: string;
  targetLocales: string[];
  fileFormat: "json" | "html";
  openJobs: Array<{ sourceFileId: string | null; targetLocales: readonly string[] }>;
}): Promise<string | undefined> {
  const createJob = input.automation.toolConfig.createNativeTmsJob;
  const targetLocales = leftoverCustomerIoJobLocalesNotCoveredByOpenJobs({
    leftoverLocales: intersectCustomerIoJobLocales(
      input.targetLocales,
      createJob?.targetLocales,
      createJob?.useProjectTargetLocales,
    ),
    sourceFileId: input.sourceFileId,
    openJobs: input.openJobs,
  });
  if (!createJob?.enabled || targetLocales.length === 0) {
    return undefined;
  }
  const created = await createFileTranslationJob({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceFileId: input.sourceFileId,
    sourceLocale: input.sourceLocale,
    targetLocales,
    fileFormat: input.fileFormat,
    metadata: { uploadSurface: "customer_io_automation" },
  });
  if (!created.ok) {
    return undefined;
  }
  if (input.automation.toolConfig.assignTranslateWithAgent?.enabled) {
    await enqueueExistingFileTranslationJob({
      organizationId: input.organizationId,
      jobId: created.jobId,
      jobQueue,
    });
  }
  input.openJobs.push({ sourceFileId: input.sourceFileId, targetLocales });
  return created.jobId;
}

async function loadOpenCustomerIoFileTranslationJobs(input: {
  organizationId: string;
  projectId: string;
}): Promise<Array<{ sourceFileId: string | null; targetLocales: readonly string[] }>> {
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
    sourceFileId: readFileTranslationJobSourceFileId(row.inputPayload),
    targetLocales: readFileTranslationJobTargetLocales(row.inputPayload),
  }));
}

export function isAfter(date: Date | null, other: string | null | undefined): boolean {
  return Boolean(date && other && date > new Date(other));
}

export async function loadCustomerIoLocalePresence(input: {
  translationService: ProjectTranslationService;
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  /** Hash the stored entries so `refresh_imported` can detect remote changes. */
  includeStoredHash?: boolean;
}) {
  const sourceFile = await input.translationService.getRepositorySourceFileByPath({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
  });
  if (!sourceFile) {
    return {
      presence: customerIoTranslationPresence({
        translatedKeyCount: 0,
      }),
      translatedKeyCount: 0,
      sourceKeyCount: 0,
      hiddenKeys: new Set<string>(),
      approvedAt: null,
    };
  }
  const keys = await input.translationService.listKeysForFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    repositorySourceFileId: sourceFile.id,
    targetLocale: input.targetLocale,
  });
  const translations = await input.translationService.getTranslationsByKeyIds({
    organizationId: input.organizationId,
    projectId: input.projectId,
    translationKeyIds: keys.map((key) => key.id),
    targetLocale: input.targetLocale,
  });
  const translationByKeyId = new Map(
    translations.map((row) => [row.translationKeyId, row] as const),
  );
  const translated = translations.filter((row) => row.text?.trim());
  // Rebuild the previously imported map from the stored entries. Hidden keys
  // are not part of the seeded map.
  const storedMap: CustomerIoTranslationMap = {};
  for (const key of keys) {
    if (key.isHidden) {
      continue;
    }
    storedMap[key.key] = translationByKeyId.get(key.id)?.text ?? "";
  }
  return {
    presence: customerIoTranslationPresence({
      importedHash: input.includeStoredHash ? hashCustomerIoTranslationMap(storedMap) : undefined,
      translatedKeyCount: translated.length,
      provenances: translations.map((row) => row.provenance),
    }),
    translatedKeyCount: keys.filter((key) => !key.isHidden && storedMap[key.key]?.trim()).length,
    sourceKeyCount: keys.filter((key) => !key.isHidden).length,
    hiddenKeys: new Set(keys.filter((key) => key.isHidden).map((key) => key.key)),
    /** When a translation was last approved. */
    approvedAt: translated.reduce<Date | null>(
      (latest, { status, updatedAt }) =>
        status !== "approved" || (latest && latest > updatedAt) ? latest : updatedAt,
      null,
    ),
  };
}
