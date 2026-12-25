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
import { and, desc, eq, inArray, max, ne, or, sql } from "drizzle-orm";

import {
  BITBUCKET_CONTENT_SYNC_UPLOAD_SURFACE,
  CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE,
  GITHUB_CONTENT_SYNC_UPLOAD_SURFACE,
  GITLAB_CONTENT_SYNC_UPLOAD_SURFACE,
  isServiceSyncProvider,
  normalizeContentSyncConfig,
  type ContentSyncConfig,
} from "@/lib/agents/content-sync/content-sync-types";
import { normalizeStoredContentSyncConfig } from "@/lib/agents/content-sync/content-sync-config";
import {
  DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
  mergeGithubRepositoryAutomationSettings,
  normalizeStoredGithubRepositoryAutomationSettings,
} from "@/lib/agents/github/github-repository-automation-settings";
import { hasWorkspaceAutomationGithubWorkflow } from "@/lib/agents/workspace-automation-github-mapping";
import {
  isContentSyncAutomation,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationToolConfig,
  type WorkspaceAutomationTriggerConfig,
} from "@/lib/agents/workspace-automation-types";
import { listWorkspaceAutomations } from "@/lib/agents/workspace-automations";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  lastSyncedTimes,
  listProjectContentSyncRuns,
  listProjectContentSyncs,
  contentSyncRunsOnPush,
  type ProjectContentSyncRow,
  type ProjectContentSyncRunRow,
} from "@/lib/projects/content-sync/project-content-sync";
import { isNamedAfterItems, nameOfItems } from "@/lib/projects/content-sync/service-sync";
import { syncCause, type SyncCause } from "@/lib/projects/content-sync/sync-cause";
import { getVisualWorkflowTriggerNode } from "@/lib/visual-workflows/dispatch/trigger-matching";
import { listAllActiveVisualWorkflows } from "@/lib/visual-workflows/visual-workflow-dispatcher";
import type { VisualWorkflowRecord } from "@/lib/visual-workflows/visual-workflow-types";

/** Enough for any project; the list has no pages. */
const AUTOMATION_LIMIT = 200;

export type ContentSourceService =
  | "github"
  | "gitlab"
  | "bitbucket"
  | "contentful"
  | "sanity"
  | "webflow"
  | "storyblok"
  | "intercom"
  | "zendesk"
  | "notion"
  | "google_drive"
  | "braze"
  | "iterable"
  | "customer_io"
  | "loops"
  | "hubspot"
  | "mailchimp";

/** Who or what put files in the project outside a sync. */
export type ContentFileOrigin =
  | ContentSourceService
  | "uploads"
  | "figma"
  | "canva"
  | "sanity_plugin"
  | "api"
  | "agent"
  | "translations"
  | "sample"
  | "other";

export type ContentSourceTrigger =
  | "manual"
  | "hourly"
  | "daily"
  | "weekly"
  | "push"
  | "publish"
  | "service_change"
  | "file_added"
  | "chat"
  | "other";

/** What happens to source text once it is in the project. */
export type NewContentHandling = "ai" | "job" | "workflow" | "wait";

export type ContentSourceStatus =
  | "never"
  | "running"
  | "synced"
  | "needs_look"
  | "failed"
  | "skipped"
  | "paused";

/** Something that was set up to bring content in, or to send translations back. */
export type ContentSource = {
  id: string;
  /** Where it was set up, which is also where people change it. */
  setUpIn: "sync" | "github_integration" | "automation" | "workflow";
  /** The id of the sync, GitHub repository, automation or workflow, to link to it. */
  targetId: string;
  service: ContentSourceService;
  /** The repository, or the name people gave the automation. */
  name: string;
  /** The repository of a workflow or automation that has a name of its own. */
  resource: string | null;
  branch: string | null;
  /** The folder in the service. */
  serviceFolder: string | null;
  projectFolder: string | null;
  fileCount: number | null;
  bringsIn: boolean;
  sendsBack: boolean;
  trigger: ContentSourceTrigger;
  /** It also runs on every push, next to its schedule. */
  alsoOnPush: boolean;
  nextRunAt: string | null;
  newContent: NewContentHandling;
  status: ContentSourceStatus;
  /** Why the last run stopped, where that is known. */
  cause: SyncCause | null;
  /** How many files the last run couldn't bring in, where that is known. */
  filesSkipped: number | null;
  /** When it last worked, which a failed run doesn't change. */
  lastSyncedAt: string | null;
};

/** Files that people and tools put in the project, or that a sync left there. */
export type ContentFileGroup = {
  origin: ContentFileOrigin;
  fileCount: number;
  /** How many people added them, where people do. */
  peopleCount: number;
  /** The names of the API keys that added them, for workspace managers. */
  apiKeyNames: string[];
  projectFolder: string | null;
  lastAddedAt: string | null;
};

export type ProjectContentSources = {
  sources: ContentSource[];
  files: ContentFileGroup[];
  /** What happens to files that no source above brings in. */
  newContent: NewContentHandling;
};

const ORIGIN_BY_SURFACE: Record<string, ContentFileOrigin> = {
  [GITHUB_CONTENT_SYNC_UPLOAD_SURFACE]: "github",
  github_automation: "github",
  [GITLAB_CONTENT_SYNC_UPLOAD_SURFACE]: "gitlab",
  [BITBUCKET_CONTENT_SYNC_UPLOAD_SURFACE]: "bitbucket",
  [CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE]: "contentful",
  sanity_automation: "sanity",
  webflow_automation: "webflow",
  storyblok_automation: "storyblok",
  intercom_automation: "intercom",
  zendesk_automation: "zendesk",
  notion_automation: "notion",
  google_drive: "google_drive",
  braze_automation: "braze",
  iterable_automation: "iterable",
  customer_io_automation: "customer_io",
  loops_automation: "loops",
  hubspot_automation: "hubspot",
  mailchimp_automation: "mailchimp",
  files_page: "uploads",
  files_page_translation_import: "uploads",
  markdown_editor: "uploads",
  iris: "uploads",
  figma_plugin: "figma",
  canva_integration: "canva",
  sanity_plugin: "sanity_plugin",
  public_api: "api",
  public_api_translation_import: "api",
  mcp: "agent",
  chat: "agent",
  web_chat: "agent",
  slack_agent: "agent",
  agent_post: "agent",
  inbox_reply: "agent",
  translation_as_source: "translations",
  sample_workspace: "sample",
};

const SERVICE_BY_TOOL = {
  contentful: "contentful",
  sanity: "sanity",
  webflow: "webflow",
  storyblok: "storyblok",
  intercom: "intercom",
  zendesk: "zendesk",
  notion: "notion",
  googleDrive: "google_drive",
  braze: "braze",
  brazeCampaigns: "braze",
  iterable: "iterable",
  customerIo: "customer_io",
  loops: "loops",
  hubspot: "hubspot",
  mailchimp: "mailchimp",
} as const satisfies Partial<Record<keyof WorkspaceAutomationToolConfig, ContentSourceService>>;

function connectedServices(toolConfig: WorkspaceAutomationToolConfig): ContentSourceService[] {
  const services = Object.entries(SERVICE_BY_TOOL).flatMap(([tool, service]) =>
    toolConfig[tool as keyof typeof SERVICE_BY_TOOL]?.enabled ? [service] : [],
  );
  return [...new Set(services)];
}

function trimFolder(folder: string | null | undefined): string | null {
  return folder?.trim().replace(/^\/+|\/+$/g, "") || null;
}

/** The folder two paths share, or null when they only share the top of the project. */
export function sharedFolder(first: string, last: string): string | null {
  const firstFolders = first.split("/").slice(0, -1);
  const lastFolders = last.split("/").slice(0, -1);
  const differs = firstFolders.findIndex((folder, index) => folder !== lastFolders[index]);
  const shared = differs === -1 ? firstFolders : firstFolders.slice(0, differs);
  return shared.join("/") || null;
}

type AddedFiles = {
  origin: ContentFileOrigin;
  /** The sync whose service and project folder the files are of. */
  syncId: string | null;
  fileCount: number;
  userIds: Set<string>;
  apiKeyNames: Set<string>;
  /** The first and the last path by letter: what they share, every path between them shares. */
  firstPath: string;
  lastPath: string;
  lastAddedAt: Date;
};

/** The project's files by who added their latest version. */
async function loadAddedFiles(
  projectId: string,
  syncs: { id: string; config: ContentSyncConfig }[],
): Promise<AddedFiles[]> {
  const files = schema.repositorySourceFiles;
  const versions = schema.repositorySourceFileVersions;
  const apiKeys = schema.organizationApiKeys;
  const latest = db
    .selectDistinctOn([versions.repositorySourceFileId], {
      sourcePath: files.sourcePath,
      surface: versions.uploadSurface,
      userId: versions.uploadedByUserId,
      apiKeyName: apiKeys.name,
      createdAt: versions.createdAt,
    })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .leftJoin(apiKeys, eq(apiKeys.id, versions.uploadedByApiKeyId))
    .where(
      and(
        eq(files.projectId, projectId),
        eq(files.branchName, DEFAULT_PROJECT_BRANCH_NAME),
        eq(files.isHidden, false),
      ),
    )
    .orderBy(versions.repositorySourceFileId, desc(versions.createdAt))
    .as("latest");
  // No two syncs share a project folder, so the folder says which sync a file is of.
  const folders = syncs.map(({ id, config }) => ({
    id,
    prefix: `${normalizeStoredContentSyncConfig(config).projectFolder}/`,
  }));
  const syncId =
    folders.length > 0
      ? sql<string | null>`case ${sql.join(
          folders.map(
            ({ id, prefix }) =>
              sql`when starts_with(${latest.sourcePath}, ${prefix}::text) then ${id}::text`,
          ),
          sql` `,
        )} end`
      : sql<string | null>`null::text`;
  const rows = await db
    .select({
      surface: latest.surface,
      syncId: syncId.as("sync_id"),
      fileCount: sql<number>`count(*)::int`,
      userIds: sql<
        string[]
      >`coalesce(array_agg(distinct ${latest.userId}::text) filter (where ${latest.userId} is not null), '{}')`,
      apiKeyNames: sql<
        string[]
      >`coalesce(array_agg(distinct ${latest.apiKeyName}) filter (where ${latest.apiKeyName} is not null), '{}')`,
      firstPath: sql<string>`min(${latest.sourcePath} collate "C")`,
      lastPath: sql<string>`max(${latest.sourcePath} collate "C")`,
      lastAddedAt: sql`max(${latest.createdAt})`.mapWith(versions.createdAt),
    })
    .from(latest)
    .groupBy(latest.surface, sql`sync_id`);

  const groups = new Map<string, AddedFiles>();
  for (const row of rows) {
    const origin = (row.surface && ORIGIN_BY_SURFACE[row.surface]) || "other";
    const inFolder = syncs.find(({ id }) => id === row.syncId);
    const ownSyncId = inFolder?.config.provider === origin ? inFolder.id : null;
    const key = ownSyncId ?? origin;
    const known = groups.get(key);
    groups.set(key, {
      origin,
      syncId: ownSyncId,
      fileCount: (known?.fileCount ?? 0) + row.fileCount,
      userIds: new Set([...(known?.userIds ?? []), ...row.userIds]),
      apiKeyNames: new Set([...(known?.apiKeyNames ?? []), ...row.apiKeyNames]),
      firstPath: known && known.firstPath < row.firstPath ? known.firstPath : row.firstPath,
      lastPath: known && known.lastPath > row.lastPath ? known.lastPath : row.lastPath,
      lastAddedAt:
        known && known.lastAddedAt > row.lastAddedAt ? known.lastAddedAt : row.lastAddedAt,
    });
  }
  return [...groups.values()];
}

function readCount(value: unknown, key: string): number {
  const count =
    value && typeof value === "object" ? Number((value as Record<string, unknown>)[key] ?? 0) : 0;
  return count > 0 ? count : 0;
}

/** Why a run that brought content in couldn't send translations back. */
function pushErrorOf(run: Pick<ProjectContentSyncRunRow, "summary">): { code?: unknown } | null {
  const pushed = run.summary?.pushed;
  const error =
    pushed && typeof pushed === "object" ? (pushed as { error?: unknown }).error : undefined;
  if (!error) {
    return null;
  }
  return typeof error === "object" ? error : {};
}

/** Whether a run that finished left something for a person to look at. */
export function runNeedsLook(run: Pick<ProjectContentSyncRunRow, "summary">): boolean {
  const pushed = run.summary?.pushed;
  return (
    readCount(run.summary?.pulled, "failed") > 0 ||
    pushErrorOf(run) !== null ||
    readCount(pushed, "conflicts") > 0 ||
    readCount(pushed, "failed") > 0
  );
}

type RunStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "skipped"
  | "needs_attention";

function sourceStatus(run: RunStatus | null | undefined): ContentSourceStatus {
  switch (run) {
    case "queued":
    case "running":
      return "running";
    case "succeeded":
      return "synced";
    case "needs_attention":
      return "needs_look";
    case "failed":
      return "failed";
    case "cancelled":
    case "skipped":
      return "skipped";
    default:
      return "never";
  }
}

async function projectSyncSources(input: {
  organizationId: string;
  syncs: { row: ProjectContentSyncRow; config: ContentSyncConfig }[];
  newContent: NewContentHandling;
}): Promise<ContentSource[]> {
  const lastSynced = await lastSyncedTimes({
    organizationId: input.organizationId,
    syncIds: input.syncs.map(({ row }) => row.id),
  });
  return Promise.all(
    input.syncs.map(async ({ row, config }) => {
      const [run] = await listProjectContentSyncRuns({
        organizationId: input.organizationId,
        syncId: row.id,
        limit: 1,
      });
      const pushErrorCode = run ? pushErrorOf(run)?.code : null;
      return {
        id: row.id,
        setUpIn: "sync",
        targetId: row.id,
        service: config.provider,
        name: config.resourceKey,
        resource: null,
        branch: config.branch || null,
        serviceFolder:
          isServiceSyncProvider(config.provider) &&
          !isNamedAfterItems(config.provider) &&
          config.items?.length
            ? nameOfItems(config.items, config.items[0]!.id)
            : trimFolder(config.providerFolder),
        projectFolder: trimFolder(config.projectFolder),
        fileCount: null,
        bringsIn: true,
        sendsBack: true,
        trigger:
          row.schedule === "manual" && contentSyncRunsOnPush(config)
            ? config.provider === "contentful"
              ? "publish"
              : "push"
            : row.schedule,
        alsoOnPush: row.schedule !== "manual" && contentSyncRunsOnPush(config),
        nextRunAt: row.nextRunAt?.toISOString() ?? null,
        newContent: input.newContent,
        status:
          run?.status === "succeeded" && runNeedsLook(run)
            ? "needs_look"
            : sourceStatus(run?.status),
        cause: syncCause(
          run?.errorCode ?? (typeof pushErrorCode === "string" ? pushErrorCode : null),
        ),
        filesSkipped: run ? readCount(run.summary?.pulled, "failed") : null,
        lastSyncedAt: lastSynced.get(row.id)?.toISOString() ?? null,
      } satisfies ContentSource;
    }),
  );
}

/** GitHub repositories whose own settings push source to this project or pull its translations. */
async function githubRepositorySources(input: {
  organizationId: string;
  projectId: string;
  newContent: NewContentHandling;
}): Promise<ContentSource[]> {
  const settingsTable = schema.githubRepositoryAutomationSettings;
  const repositories = schema.githubInstallationRepositories;
  const jobs = schema.githubRepositoryAutomationJobs;
  const rows = await db
    .select({ settings: settingsTable, repository: repositories })
    .from(settingsTable)
    .innerJoin(repositories, eq(repositories.id, settingsTable.githubInstallationRepositoryId))
    .where(
      and(
        eq(settingsTable.organizationId, input.organizationId),
        or(
          sql`${settingsTable.settings}->'workflows'->'pushSource'->>'projectId' = ${input.projectId}`,
          sql`${settingsTable.settings}->'workflows'->'pullTranslations'->>'projectId' = ${input.projectId}`,
        ),
      ),
    )
    .orderBy(repositories.fullName);
  const connected = rows.flatMap(({ settings: row, repository }) => {
    const settings = mergeGithubRepositoryAutomationSettings(
      DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
      normalizeStoredGithubRepositoryAutomationSettings(row.settings),
    );
    const { pushSource, pullTranslations } = settings.workflows;
    const bringsIn = pushSource.enabled && pushSource.projectId === input.projectId;
    const sendsBack = pullTranslations.enabled && pullTranslations.projectId === input.projectId;
    return bringsIn || sendsBack ? [{ row, repository, settings, bringsIn, sendsBack }] : [];
  });
  if (connected.length === 0) {
    return [];
  }

  // Pushes to other branches are stored as skipped, and say nothing about the last sync.
  const latestJobs = await db
    .selectDistinctOn([jobs.githubInstallationRepositoryId], {
      repositoryId: jobs.githubInstallationRepositoryId,
      status: jobs.status,
    })
    .from(jobs)
    .where(
      and(
        eq(jobs.organizationId, input.organizationId),
        inArray(
          jobs.githubInstallationRepositoryId,
          connected.map(({ repository }) => repository.id),
        ),
        ne(jobs.status, "skipped"),
      ),
    )
    .orderBy(jobs.githubInstallationRepositoryId, desc(jobs.createdAt));
  const lastWorked = await db
    .select({ id: jobs.githubInstallationRepositoryId, at: max(jobs.completedAt) })
    .from(jobs)
    .where(
      and(
        eq(jobs.organizationId, input.organizationId),
        inArray(
          jobs.githubInstallationRepositoryId,
          connected.map(({ repository }) => repository.id),
        ),
        eq(jobs.status, "succeeded"),
      ),
    )
    .groupBy(jobs.githubInstallationRepositoryId);

  return connected.map(({ row, repository, settings, bringsIn, sendsBack }) => {
    const job = latestJobs.find((candidate) => candidate.repositoryId === repository.id);
    const isOff = !repository.enabled || repository.archived || !settings.trigger;
    return {
      id: row.id,
      setUpIn: "github_integration",
      targetId: repository.githubRepositoryId,
      service: "github",
      name: repository.fullName,
      resource: null,
      branch:
        settings.trigger?.mode === "push"
          ? settings.trigger.branches.join(", ")
          : repository.defaultBranch,
      serviceFolder: null,
      projectFolder: null,
      fileCount: null,
      bringsIn,
      sendsBack,
      trigger:
        settings.trigger?.mode === "scheduled"
          ? settings.trigger.cadence
          : settings.trigger
            ? "push"
            : "manual",
      alsoOnPush: false,
      nextRunAt: isOff ? null : (row.nextRunAt?.toISOString() ?? null),
      newContent: input.newContent,
      status: isOff ? "paused" : sourceStatus(job?.status),
      cause: null,
      filesSkipped: null,
      lastSyncedAt:
        lastWorked.find((candidate) => candidate.id === repository.id)?.at?.toISOString() ?? null,
    } satisfies ContentSource;
  });
}

function automationTrigger(config: WorkspaceAutomationTriggerConfig): ContentSourceTrigger {
  switch (config.mode) {
    case "scheduled":
      return config.schedule?.cadence ?? "daily";
    case "github":
      return "push";
    case "contentful":
    case "google_drive":
      return "service_change";
    case "source_upload":
      return "file_added";
    case "web_chat":
      return "chat";
    case "manual":
      return "manual";
  }
}

function automationNewContent(automation: WorkspaceAutomationRecord): NewContentHandling | null {
  const { contentful, assignTranslateWithAgent, createNativeTmsJob } = automation.toolConfig;
  if (contentful?.enabled || assignTranslateWithAgent?.enabled) {
    return "ai";
  }
  return createNativeTmsJob?.enabled ? "job" : null;
}

/** When each automation last ran to the end. */
async function lastAutomationSuccesses(
  organizationId: string,
  automations: WorkspaceAutomationRecord[],
): Promise<Map<string, string>> {
  if (automations.length === 0) {
    return new Map();
  }
  const runs = schema.workspaceAutomationRuns;
  const rows = await db
    .select({ id: runs.automationId, at: max(runs.completedAt) })
    .from(runs)
    .where(
      and(
        eq(runs.organizationId, organizationId),
        inArray(
          runs.automationId,
          automations.map((automation) => automation.id),
        ),
        eq(runs.status, "succeeded"),
      ),
    )
    .groupBy(runs.automationId);
  return new Map(rows.flatMap(({ id, at }) => (at ? [[id, at.toISOString()] as const] : [])));
}

function automationSources(
  automation: WorkspaceAutomationRecord,
  projectNewContent: NewContentHandling,
  lastSyncedAt: string | null,
): ContentSource[] {
  const base = {
    setUpIn: "automation" as const,
    targetId: automation.id,
    name: automation.name,
    fileCount: null,
    trigger: automationTrigger(automation.triggerConfig),
    alsoOnPush: false,
    nextRunAt: automation.status === "active" ? automation.nextRunAt : null,
    newContent: automationNewContent(automation) ?? projectNewContent,
    status:
      automation.status === "active" ? sourceStatus(automation.lastRunStatus) : ("paused" as const),
    cause: null,
    filesSkipped: null,
    lastSyncedAt,
  };

  if (isContentSyncAutomation(automation)) {
    const config = automation.syncConfig;
    return config
      ? [
          {
            ...base,
            id: automation.id,
            service: config.provider,
            resource: config.resourceKey,
            branch: config.branch || null,
            serviceFolder: trimFolder(config.providerFolder),
            projectFolder: trimFolder(config.projectFolder),
            bringsIn: true,
            sendsBack: true,
          },
        ]
      : [];
  }

  const unknownPlace = { resource: null, branch: null, serviceFolder: null, projectFolder: null };
  const github = automation.toolConfig.github;
  const syncsGithub =
    hasWorkspaceAutomationGithubWorkflow(automation.toolConfig) &&
    Boolean(github?.pushSource || github?.pullTranslations);
  return [
    ...(syncsGithub
      ? [
          {
            ...base,
            ...unknownPlace,
            id: `${automation.id}:github`,
            service: "github" as const,
            branch: automation.triggerConfig.branches?.join(", ") ?? null,
            bringsIn: Boolean(github?.pushSource),
            sendsBack: Boolean(github?.pullTranslations),
          },
        ]
      : []),
    ...connectedServices(automation.toolConfig).map((service) => ({
      ...base,
      ...unknownPlace,
      id: `${automation.id}:${service}`,
      service,
      bringsIn: true,
      sendsBack: service !== "contentful" || Boolean(automation.toolConfig.contentful?.writeDrafts),
    })),
  ];
}

function workflowTrigger(workflow: VisualWorkflowRecord): ContentSourceTrigger {
  const config = getVisualWorkflowTriggerNode(workflow.definition)?.config;
  switch (config?.kind) {
    case "trigger.manual":
      return "manual";
    case "trigger.scheduled":
      return config.schedule.cadence;
    case "trigger.github":
      return "push";
    case "trigger.source_upload":
      return "file_added";
    default:
      return "other";
  }
}

/** The content sync steps of active visual workflows. */
async function workflowSources(input: {
  organizationId: string;
  projectId: string;
  newContent: NewContentHandling;
  workflows: VisualWorkflowRecord[];
}): Promise<ContentSource[]> {
  const steps = input.workflows.flatMap((workflow) =>
    workflow.definition.nodes.flatMap((node) =>
      node.config.kind === "action.content_sync" && node.config.projectId === input.projectId
        ? [{ workflow, node, config: node.config }]
        : [],
    ),
  );
  if (steps.length === 0) {
    return [];
  }
  const runs = schema.visualWorkflowRuns;
  const latestRuns = await db
    .selectDistinctOn([runs.visualWorkflowId], {
      workflowId: runs.visualWorkflowId,
      status: runs.status,
    })
    .from(runs)
    .where(
      and(
        eq(runs.organizationId, input.organizationId),
        eq(runs.mode, "live"),
        inArray(
          runs.visualWorkflowId,
          steps.map(({ workflow }) => workflow.id),
        ),
      ),
    )
    .orderBy(runs.visualWorkflowId, desc(runs.createdAt));
  const lastWorked = await db
    .select({ id: runs.visualWorkflowId, at: max(runs.completedAt) })
    .from(runs)
    .where(
      and(
        eq(runs.organizationId, input.organizationId),
        eq(runs.mode, "live"),
        inArray(
          runs.visualWorkflowId,
          steps.map(({ workflow }) => workflow.id),
        ),
        eq(runs.status, "succeeded"),
      ),
    )
    .groupBy(runs.visualWorkflowId);

  return steps.map(({ workflow, node, config }) => {
    const run = latestRuns.find((candidate) => candidate.workflowId === workflow.id);
    return {
      id: `${workflow.id}:${node.id}`,
      setUpIn: "workflow",
      targetId: workflow.id,
      service: config.provider,
      name: workflow.name,
      resource: config.resourceKey || null,
      branch: config.branch || null,
      serviceFolder: trimFolder(config.providerFolder),
      projectFolder: trimFolder(config.projectFolder),
      fileCount: null,
      bringsIn: true,
      sendsBack: true,
      trigger: workflowTrigger(workflow),
      alsoOnPush: false,
      nextRunAt: workflow.nextRunAt,
      newContent: input.newContent,
      status: sourceStatus(run?.status),
      cause: null,
      filesSkipped: null,
      lastSyncedAt:
        lastWorked.find((candidate) => candidate.id === workflow.id)?.at?.toISOString() ?? null,
    } satisfies ContentSource;
  });
}

/** What the project does with every new file, whoever adds it. */
function projectNewContent(input: {
  projectId: string;
  automations: WorkspaceAutomationRecord[];
  workflows: VisualWorkflowRecord[];
}): NewContentHandling {
  const onNewFile = input.automations
    .filter(
      (automation) =>
        automation.status === "active" && automation.triggerConfig.mode === "source_upload",
    )
    .map(automationNewContent);
  if (onNewFile.includes("ai")) {
    return "ai";
  }
  if (onNewFile.includes("job")) {
    return "job";
  }
  const hasWorkflow = input.workflows.some((workflow) => {
    const config = getVisualWorkflowTriggerNode(workflow.definition)?.config;
    return (
      config?.kind === "trigger.source_upload" &&
      (!config.projectId || config.projectId === input.projectId)
    );
  });
  return hasWorkflow ? "workflow" : "wait";
}

/**
 * Everything that brings content into a project or sends translations back, wherever it was set
 * up, and the files that people and tools added.
 */
export async function getProjectContentSources(input: {
  organizationId: string;
  projectId: string;
  /** Automations, the GitHub settings of repositories and the names of API keys are for workspace managers only. */
  includeManaged: boolean;
}): Promise<ProjectContentSources> {
  const syncs = (await listProjectContentSyncs(input)).flatMap((row) => {
    const config = normalizeContentSyncConfig(row.syncConfig);
    return config ? [{ row, config }] : [];
  });
  // The syncs of one connected service can share its folder, where the path of a file doesn't say
  // which of them brought it in.
  const sharingFolder = new Set(
    syncs
      .filter(({ row, config }) =>
        syncs.some(
          (other) => other.row.id !== row.id && other.config.projectFolder === config.projectFolder,
        ),
      )
      .map(({ row }) => row.id),
  );
  const [allAutomations, workflows, added] = await Promise.all([
    listWorkspaceAutomations({
      organizationId: input.organizationId,
      projectId: input.projectId,
      limit: AUTOMATION_LIMIT,
    }),
    listAllActiveVisualWorkflows(input.organizationId),
    loadAddedFiles(
      input.projectId,
      syncs
        .filter(({ row }) => !sharingFolder.has(row.id))
        .map(({ row, config }) => ({ id: row.id, config })),
    ),
  ]);
  const automations = allAutomations.filter((automation) => automation.status !== "archived");
  const newContent = projectNewContent({ projectId: input.projectId, automations, workflows });
  const place = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    newContent,
  };
  const [projectSyncs, repositories, workflowSteps, automationSuccesses] = await Promise.all([
    projectSyncSources({ organizationId: input.organizationId, syncs, newContent }),
    input.includeManaged ? githubRepositorySources(place) : [],
    input.includeManaged ? workflowSources({ ...place, workflows }) : [],
    lastAutomationSuccesses(input.organizationId, input.includeManaged ? automations : []),
  ]);
  const sources = [
    ...projectSyncs,
    ...repositories,
    ...(input.includeManaged
      ? automations.flatMap((automation) =>
          automationSources(automation, newContent, automationSuccesses.get(automation.id) ?? null),
        )
      : []),
    ...workflowSteps,
  ];

  // Files outside a sync's folder only say which service they came from, so two sources of one
  // service would share them.
  const importers = (service: ContentFileOrigin) =>
    sources.filter(
      (source) =>
        (source.setUpIn !== "sync" || sharingFolder.has(source.id)) &&
        source.service === service &&
        source.bringsIn,
    );
  return {
    sources: sources.map((source) => {
      if (sharingFolder.has(source.id)) {
        return source;
      }
      if (source.setUpIn === "sync") {
        const own = added.find((group) => group.syncId === source.id);
        return { ...source, fileCount: own?.fileCount ?? 0 };
      }
      const files = added.find((group) => !group.syncId && group.origin === source.service);
      if (!files || !source.bringsIn || importers(source.service).length > 1) {
        return source;
      }
      return {
        ...source,
        projectFolder: source.projectFolder ?? sharedFolder(files.firstPath, files.lastPath),
        fileCount: files.fileCount,
      };
    }),
    files: added
      .filter((group) => !group.syncId && importers(group.origin).length === 0)
      .toSorted((left, right) => right.fileCount - left.fileCount)
      .map((group) => ({
        origin: group.origin,
        fileCount: group.fileCount,
        peopleCount: group.userIds.size,
        apiKeyNames: input.includeManaged ? [...group.apiKeyNames].toSorted() : [],
        projectFolder: sharedFolder(group.firstPath, group.lastPath),
        lastAddedAt: group.lastAddedAt.toISOString(),
      })),
    newContent,
  };
}
