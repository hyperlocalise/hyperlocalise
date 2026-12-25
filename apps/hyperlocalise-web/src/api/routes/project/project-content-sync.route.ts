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
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { isProjectMutationAllowed } from "@/api/auth/capability-guards";
import { isWorkspaceOperatorRole } from "@/api/auth/roles";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import {
  badRequestResponse,
  conflictResponse,
  notFoundResponse,
  type JsonContext,
} from "@/api/response.schema";
import {
  getOwnedProjectRecord,
  projectForbiddenResponse,
  projectNotFoundResponse,
} from "@/api/routes/project/project.shared";
import { validateContentSyncConfig } from "@/lib/agents/content-sync/content-sync-config";
import {
  isServiceSyncProvider,
  normalizeContentSyncConfig,
  PROJECT_CONTENT_SYNC_PROVIDERS,
  type ContentSyncConfig,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";
import { enqueueActivityLogEvent } from "@/lib/activity-log/activity-log-writer";
import { getBitbucketRepository, listBitbucketRepositories } from "@/lib/bitbucket/client";
import { loadBitbucketAccess } from "@/lib/bitbucket/pipes";
import { ContentfulManagementClient } from "@/lib/contentful/client";
import { loadContentfulConnectionWithToken } from "@/lib/contentful/contentful-connection-access";
import { env } from "@/lib/env";
import { PROJECT_ARCHIVED_ERROR } from "@/lib/projects/archived-project";
import { reconcilePushWebhook } from "@/lib/projects/content-sync/push-webhook";
import type { BitbucketRepository } from "@/lib/bitbucket/types";
import { db, schema } from "@/lib/database/client";
import {
  canReadGitLabRepository,
  getGitLabProject,
  getGitLabTokenAbilities,
  listGitLabMembershipProjects,
} from "@/lib/gitlab/client";
import {
  GITLAB_CLONE_MIN_ACCESS_LEVEL,
  GITLAB_SEND_MIN_ACCESS_LEVEL,
} from "@/lib/gitlab/constants";
import type { GitLabProject } from "@/lib/gitlab/types";
import { listGitLabConnections, loadGitLabConnectionCredentials } from "@/lib/gitlab/connections";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  deleteProjectContentSync,
  findContentSyncClash,
  findOverlappingContentSyncAutomation,
  getProjectContentSync,
  githubAutomationCoversProject,
  listProjectContentSyncs,
  lastSyncedTimes,
  listProjectContentSyncRuns,
  otherContentSyncConfigs,
  saveProjectContentSync,
  startProjectContentSyncRun,
  type ContentSyncClash,
  type ProjectContentSyncRow,
  type ProjectContentSyncRunRow,
} from "@/lib/projects/content-sync/project-content-sync";
import { getProjectContentSources } from "@/lib/projects/content-sync/project-content-sources";
import { syncCause } from "@/lib/projects/content-sync/sync-cause";
import {
  listSyncServices,
  loadServiceSyncAccount,
  resolveServiceSync,
} from "@/lib/projects/content-sync/service-sync";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";
import { createProjectContentSyncQueue } from "@/workflows/adapters";

import {
  projectContentSyncParamsSchema,
  projectContentSyncQuerySchema,
  saveProjectContentSyncBodySchema,
} from "./project-content-sync.schema";

const RECENT_RUN_LIMIT = 10;
/** Enough to say which keys went, without sending a whole repository's report per run. */
const HIDDEN_KEY_FILE_LIMIT = 20;
const HIDDEN_KEY_LIMIT = 20;

const validateConnectionsQuery = validator("query", (value, c) => {
  const parsed = z
    .object({
      gitlabConnectionId: z.string().uuid().optional(),
      contentfulConnectionId: z.string().uuid().optional(),
      syncId: z.string().uuid().optional(),
    })
    .safeParse({
      syncId: value.syncId || undefined,
      gitlabConnectionId: value.gitlabConnectionId || undefined,
      contentfulConnectionId: value.contentfulConnectionId || undefined,
    });
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_content_sync_connections_query",
      "Invalid connection",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateParams = validator("param", (value, c) => {
  const parsed = projectContentSyncParamsSchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_project_params",
      "Invalid project",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateSyncQuery = validator("query", (value, c) => {
  const parsed = projectContentSyncQuerySchema.safeParse({ syncId: value.syncId || undefined });
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_content_sync_query",
      "Invalid sync",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateSaveBody = validator("json", (value, c) => {
  const parsed = saveProjectContentSyncBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_content_sync_payload",
      "Invalid sync settings",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

function serializeSync(sync: ProjectContentSyncRow) {
  const config = normalizeContentSyncConfig(sync.syncConfig);
  return {
    id: sync.id,
    syncConfig: config,
    schedule: sync.schedule,
    nextRunAt: sync.nextRunAt?.toISOString() ?? null,
    updatedAt: sync.updatedAt.toISOString(),
  };
}

function readSummaryCount(value: unknown, key: string): number {
  if (value && typeof value === "object" && key in value) {
    const count = (value as Record<string, unknown>)[key];
    return typeof count === "number" ? count : 0;
  }
  return 0;
}

/** Why a GitLab run sent nothing back, when GitLab refused the write. */
function readPushError(pushed: unknown): { code: string; message: string } | null {
  const error = pushed && typeof pushed === "object" && "error" in pushed ? pushed.error : null;
  if (!error || typeof error !== "object") {
    return null;
  }
  const { code, message } = error as { code?: unknown; message?: unknown };
  return typeof code === "string" && typeof message === "string" ? { code, message } : null;
}

/** The project's languages that the service has no place for. */
function readMissingLocales(pushed: unknown): string[] {
  return pushed &&
    typeof pushed === "object" &&
    "missingLocales" in pushed &&
    Array.isArray(pushed.missingLocales)
    ? pushed.missingLocales.filter((locale): locale is string => typeof locale === "string")
    : [];
}

function readFileReports(pulled: unknown): unknown[] {
  return pulled && typeof pulled === "object" && "files" in pulled && Array.isArray(pulled.files)
    ? (pulled.files as unknown[])
    : [];
}

/** Per file, the keys whose clash a GitLab run left standing: both sides changed them. */
function readClashes(pulled: unknown) {
  return readFileReports(pulled).flatMap((file) => {
    if (!file || typeof file !== "object") {
      return [];
    }
    const { path, clashes } = file as { path?: unknown; clashes?: unknown };
    if (typeof path !== "string" || !Array.isArray(clashes)) {
      return [];
    }
    const keys = clashes.filter((key): key is string => typeof key === "string");
    return keys.length > 0
      ? [{ path, keys: keys.slice(0, HIDDEN_KEY_LIMIT), keyCount: keys.length }]
      : [];
  });
}

/** Per file, the keys a GitLab run hid because the repository no longer has them. */
function readHiddenKeys(pulled: unknown) {
  return readFileReports(pulled).flatMap((file) => {
    if (!file || typeof file !== "object") {
      return [];
    }
    const { path, missingKeys, missingKeyCount } = file as {
      path?: unknown;
      missingKeys?: unknown;
      missingKeyCount?: unknown;
    };
    if (typeof path !== "string" || !Array.isArray(missingKeys)) {
      return [];
    }
    const keys = missingKeys.filter((key): key is string => typeof key === "string");
    // The stored list is capped; the count says how many there really were.
    const keyCount = typeof missingKeyCount === "number" ? missingKeyCount : keys.length;
    return keys.length > 0 ? [{ path, keys: keys.slice(0, HIDDEN_KEY_LIMIT), keyCount }] : [];
  });
}

type SyncProvider = "github" | "gitlab" | "bitbucket" | "contentful" | ServiceSyncProvider;

function isSyncProvider(value: unknown): value is SyncProvider {
  return (
    value === "github" ||
    value === "gitlab" ||
    value === "bitbucket" ||
    value === "contentful" ||
    isServiceSyncProvider(value)
  );
}

function syncProvider(sync: { syncConfig: Record<string, unknown> } | null): SyncProvider {
  const provider = sync?.syncConfig.provider;
  return isSyncProvider(provider) ? provider : "github";
}

/** The saved GitLab project, so the connections list can include it even past the listing's cap. */
function savedGitLabProject(sync: { syncConfig: Record<string, unknown> } | null) {
  const { provider, resourceKey, connectionId } = sync?.syncConfig ?? {};
  return provider === "gitlab" &&
    typeof resourceKey === "string" &&
    typeof connectionId === "string"
    ? { connectionId, resourceKey }
    : undefined;
}

/** The saved Bitbucket repository, so the list can include it even past the listing's cap. */
function savedBitbucketRepository(sync: { syncConfig: Record<string, unknown> } | null) {
  const { provider, resourceKey, connectionId } = sync?.syncConfig ?? {};
  return provider === "bitbucket" &&
    typeof resourceKey === "string" &&
    typeof connectionId === "string"
    ? { connectionId, resourceKey }
    : undefined;
}

function serializeRun(run: ProjectContentSyncRunRow, syncProvider: SyncProvider) {
  const pulled = run.summary?.pulled;
  const pushed = run.summary?.pushed;
  // Recorded with the run since the sync can move between services; older runs follow the sync.
  const provider = run.summary?.provider;
  const pullRequestUrl =
    pushed && typeof pushed === "object" && "pullRequestUrl" in pushed
      ? pushed.pullRequestUrl
      : null;
  const pushError = readPushError(pushed);
  return {
    id: run.id,
    provider: isSyncProvider(provider) ? provider : syncProvider,
    trigger: run.trigger,
    status: run.status,
    // A failed run may carry only the service it ran with.
    pulled: pulled
      ? {
          uploaded: readSummaryCount(pulled, "uploaded"),
          skipped: readSummaryCount(pulled, "skipped"),
          failed: readSummaryCount(pulled, "failed"),
          unmatched: readSummaryCount(pulled, "unmatched"),
          remaining: readSummaryCount(pulled, "remaining"),
          leftOut: readSummaryCount(pulled, "leftOut"),
          limited: typeof pulled === "object" && "limited" in pulled && pulled.limited === true,
        }
      : null,
    hiddenKeys: readHiddenKeys(pulled).slice(0, HIDDEN_KEY_FILE_LIMIT),
    clashes: readClashes(pulled).slice(0, HIDDEN_KEY_FILE_LIMIT),
    written: pushed ? readSummaryCount(pushed, "written") : null,
    sourceWritten: pushed ? readSummaryCount(pushed, "sourceWritten") : null,
    heldBack: pushed ? readSummaryCount(pushed, "heldBack") : null,
    listsHeldBack: pushed ? readSummaryCount(pushed, "listsHeldBack") : null,
    notSent: pushed
      ? readSummaryCount(pushed, "unsupported") + readSummaryCount(pushed, "unreadable")
      : null,
    sendFailed: pushed ? readSummaryCount(pushed, "failed") : null,
    conflicts: pushed ? readSummaryCount(pushed, "conflicts") : null,
    kept: pushed ? readSummaryCount(pushed, "kept") : null,
    notReached: pushed ? readSummaryCount(pushed, "remaining") : null,
    missingLocales: readMissingLocales(pushed),
    pushError,
    pullRequestUrl: typeof pullRequestUrl === "string" ? pullRequestUrl : null,
    errorCode: run.errorCode,
    // Stored messages are the provider's own user-facing text; thrown errors are stored generically.
    errorMessage: run.errorMessage,
    cause: syncCause(run.errorCode ?? pushError?.code),
    startedAt: run.startedAt.toISOString(),
    completedAt: run.completedAt?.toISOString() ?? null,
  };
}

async function requireNativeProject(auth: AuthVariables["auth"], projectId: string) {
  const project = await getOwnedProjectRecord(auth, projectId);
  if (!project) {
    return { kind: "missing" as const };
  }
  if (project.source !== "native") {
    return { kind: "unsupported" as const };
  }
  return { kind: "ok" as const, project };
}

function projectUnavailableResponse(c: JsonContext, kind: "missing" | "unsupported") {
  return kind === "missing"
    ? projectNotFoundResponse(c)
    : badRequestResponse(c, "content_sync_not_supported", "Sync is for native projects");
}

type SyncConnectionError = { code: string; message: string };

const CONNECTION_REQUIRED_ERROR: SyncConnectionError = {
  code: "content_sync_connection_required",
  message: "Choose a repository that is enabled in Integrations.",
};

const GITLAB_NOT_CONNECTED_ERROR: SyncConnectionError = {
  code: "content_sync_gitlab_not_connected",
  message: "Connect the workspace's GitLab server in Integrations first.",
};

const GITLAB_TOKEN_UNREADABLE_ERROR: SyncConnectionError = {
  code: "content_sync_gitlab_token_unreadable",
  message:
    "The workspace's saved GitLab token can't be read. Save the connection again in Integrations.",
};

const GITLAB_PROJECT_NOT_FOUND_ERROR: SyncConnectionError = {
  code: "content_sync_gitlab_project_not_found",
  message: "The workspace's GitLab token can't see this repository. Choose it again.",
};

const GITLAB_UNREACHABLE_ERROR: SyncConnectionError = {
  code: "content_sync_gitlab_unavailable",
  message: "The workspace's GitLab server couldn't be reached. Try again or check Integrations.",
};

const GITLAB_ACCESS_TOO_LOW_ERROR: SyncConnectionError = {
  code: "content_sync_gitlab_access_too_low",
  message:
    "The connection's token can't read this repository's files: its role there is below Reporter. Give it at least the Reporter role, and Developer to send merge requests.",
};

const GITLAB_CONNECTION_REMOVED_ERROR: SyncConnectionError = {
  code: "content_sync_gitlab_connection_removed",
  message: "The chosen GitLab connection no longer exists. Choose another connection.",
};

type SyncConnectionOption = {
  provider: SyncProvider;
  connectionId: string;
  resourceKey: string;
  /** The branch a GitHub repository was enabled with; a GitLab sync names its own. */
  branch: string | null;
  /**
   * GitLab: whether the role GitLab reports for the connection on the project lets it push a
   * branch and open a merge request (Developer or above); null when GitLab didn't say. The
   * reported role leaves out access through a shared group, so this is a lower bound. GitHub: null.
   */
  canSend?: boolean | null;
  /** GitLab: whether that role lets it read the files at all (Reporter or above); same caveats. */
  canRead?: boolean | null;
};

type GitLabSyncListing = {
  /** Whether the workspace has any GitLab connection. */
  connected: boolean;
  /** Whether the chosen connection's projects could be read. */
  available: boolean;
  /** The connection the projects belong to: the one asked for, else the default. */
  connectionId: string | null;
  /** Whether the connection's token has the api scope; null when GitLab couldn't say. */
  tokenCanSend: boolean | null;
  connections: SyncConnectionOption[];
};

function syncOptionFromProject(project: GitLabProject): SyncConnectionOption {
  return {
    provider: "gitlab",
    connectionId: String(project.id),
    resourceKey: project.pathWithNamespace,
    // What an empty branch field reads; shown as its placeholder.
    branch: project.defaultBranch,
    canSend:
      project.accessLevel === null ? null : project.accessLevel >= GITLAB_SEND_MIN_ACCESS_LEVEL,
    canRead:
      project.accessLevel === null ? null : project.accessLevel >= GITLAB_CLONE_MIN_ACCESS_LEVEL,
  };
}

/**
 * One GitLab connection's projects; `available` is false when GitLab can't be read. The listing
 * stops at the most recently active few hundred, so a saved project outside them is looked up
 * by its path and added, rather than being called missing.
 */
async function listGitLabSyncConnections(
  organizationId: string,
  gitlabConnectionId: string | null,
  saved?: { connectionId: string; resourceKey: string },
): Promise<GitLabSyncListing> {
  const access = await loadGitLabConnectionCredentials({
    organizationId,
    connectionId: gitlabConnectionId,
  });
  const unavailable = (connected: boolean): GitLabSyncListing => ({
    connected,
    available: false,
    connectionId: gitlabConnectionId,
    tokenCanSend: null,
    connections: [],
  });
  if (isErr(access)) {
    return unavailable(true);
  }
  if (!access.value) {
    // A removed connection still counts the workspace as connected when another exists.
    const connected = gitlabConnectionId
      ? (await listGitLabConnections({ organizationId })).length > 0
      : false;
    return unavailable(connected);
  }
  const connectionId = access.value.id;
  // What the token itself may do is asked alongside the projects; a server that can't describe
  // it leaves this unknown.
  const [abilities, projects] = await Promise.all([
    getGitLabTokenAbilities(access.value),
    listGitLabMembershipProjects(access.value),
  ]);
  const tokenCanSend = !isErr(abilities) && abilities.value ? abilities.value.canSend : null;
  if (isErr(projects)) {
    return { ...unavailable(true), connectionId };
  }
  const listed = projects.value;
  if (saved && !listed.some((project) => String(project.id) === saved.connectionId)) {
    const found = await getGitLabProject({ ...access.value, pathWithNamespace: saved.resourceKey });
    if (isErr(found)) {
      if (found.error.code !== "gitlab_not_found") {
        // A slow or failing lookup must not call the saved project missing.
        return { ...unavailable(true), connectionId };
      }
    } else if (String(found.value.id) === saved.connectionId && !found.value.archived) {
      // The same project, outside the most recently active ones the listing stops at.
      listed.push(found.value);
    }
  }
  return {
    connected: true,
    available: true,
    connectionId,
    tokenCanSend,
    connections: listed
      .map(syncOptionFromProject)
      .sort((left, right) => left.resourceKey.localeCompare(right.resourceKey)),
  };
}

const BITBUCKET_REPOSITORY_NOT_FOUND_ERROR: SyncConnectionError = {
  code: "content_sync_bitbucket_repository_not_found",
  message:
    "The Bitbucket account connected for this workspace can't see this repository. Choose it again.",
};

const BITBUCKET_UNREACHABLE_ERROR: SyncConnectionError = {
  code: "content_sync_bitbucket_unavailable",
  message: "Bitbucket couldn't be reached. Try again or check Integrations.",
};

type BitbucketSyncListing = {
  /** Whether the workspace has connected Bitbucket. */
  connected: boolean;
  /** Bitbucket must be connected again before anything can be listed or synced. */
  needsReconnect: boolean;
  /** Whether the repositories could be read. */
  available: boolean;
  connections: SyncConnectionOption[];
};

function syncOptionFromBitbucketRepository(repository: BitbucketRepository): SyncConnectionOption {
  return {
    provider: "bitbucket",
    connectionId: repository.uuid,
    resourceKey: repository.fullName,
    // What an empty branch field reads; shown as its placeholder.
    branch: repository.mainBranch,
    // Bitbucket doesn't say per repository what the connection may write; a refused write is
    // reported on the run.
    canSend: null,
    canRead: true,
  };
}

/**
 * The repositories the workspace's Bitbucket connection can read; `available` is false when
 * Bitbucket can't be read. A saved repository outside the most recently updated few hundred is
 * looked up and added.
 */
async function listBitbucketSyncConnections(
  organizationId: string,
  saved?: { connectionId: string; resourceKey: string },
): Promise<BitbucketSyncListing> {
  const access = await loadBitbucketAccess({ localOrganizationId: organizationId });
  if (isErr(access)) {
    return {
      // An outage says nothing about whether Bitbucket is connected, so it isn't called missing.
      connected: access.error.code !== "bitbucket_not_connected",
      needsReconnect: access.error.code === "bitbucket_needs_reconnect",
      available: false,
      connections: [],
    };
  }
  const unavailable: BitbucketSyncListing = {
    connected: true,
    needsReconnect: false,
    available: false,
    connections: [],
  };
  const repositories = await listBitbucketRepositories(access.value);
  if (isErr(repositories)) {
    return unavailable;
  }
  const listed = repositories.value;
  if (saved && !listed.some((repository) => repository.uuid === saved.connectionId)) {
    const found = await getBitbucketRepository({ ...access.value, fullName: saved.resourceKey });
    if (isErr(found)) {
      if (found.error.code !== "bitbucket_not_found") {
        // A slow or failing lookup must not call the saved repository missing.
        return unavailable;
      }
    } else if (found.value.uuid === saved.connectionId) {
      listed.push(found.value);
    }
  }
  return {
    connected: true,
    needsReconnect: false,
    available: true,
    connections: listed
      .map(syncOptionFromBitbucketRepository)
      .sort((left, right) => left.resourceKey.localeCompare(right.resourceKey)),
  };
}

const CONTENTFUL_CONNECTION_REMOVED_ERROR: SyncConnectionError = {
  code: "content_sync_contentful_connection_removed",
  message:
    "The chosen Contentful connection no longer exists or is turned off. Choose another connection.",
};

const CONTENTFUL_UNREACHABLE_ERROR: SyncConnectionError = {
  code: "content_sync_contentful_unavailable",
  message: "Contentful couldn't be reached. Try again or check the connection in Integrations.",
};

async function listContentfulSyncConnections(organizationId: string) {
  const connections = schema.contentfulConnections;
  return db
    .select({
      id: connections.id,
      name: connections.displayName,
      spaceId: connections.spaceId,
      environmentId: connections.environmentId,
    })
    .from(connections)
    .where(and(eq(connections.organizationId, organizationId), eq(connections.enabled, true)))
    .orderBy(asc(connections.displayName), asc(connections.id));
}

type ContentfulSpaceContentTypes = {
  connectionName: string;
  contentTypes: { id: string; name: string }[];
};

async function loadContentfulContentTypes(
  organizationId: string,
  connectionId: string,
): Promise<Result<ContentfulSpaceContentTypes, SyncConnectionError>> {
  const loaded = await loadContentfulConnectionWithToken({ organizationId, connectionId });
  if (!loaded?.connection.enabled) {
    return err(CONTENTFUL_CONNECTION_REMOVED_ERROR);
  }
  const contentTypes = await new ContentfulManagementClient({
    accessToken: loaded.token,
    spaceId: loaded.connection.spaceId,
    environmentId: loaded.connection.environmentId,
  }).listContentTypes();
  return isErr(contentTypes)
    ? err(CONTENTFUL_UNREACHABLE_ERROR)
    : ok({ connectionName: loaded.connection.displayName, contentTypes: contentTypes.value });
}

/** Checks the connection belongs to the workspace and fills in what the provider owns. */
async function resolveSyncConnection(input: {
  organizationId: string;
  syncConfig: ContentSyncConfig;
  /** The sync's settings until now, or null for a new sync. */
  previous: ContentSyncConfig | null;
  workosUserId: string;
}): Promise<Result<ContentSyncConfig, SyncConnectionError>> {
  const validated = validateContentSyncConfig(input.syncConfig, PROJECT_CONTENT_SYNC_PROVIDERS);
  if (isErr(validated)) {
    return validated;
  }
  const config = validated.value;
  const { provider } = config;
  if (isServiceSyncProvider(provider)) {
    return resolveServiceSync({ ...input, config: { ...config, provider } });
  }

  switch (config.provider) {
    case "github": {
      if (!z.string().uuid().safeParse(config.connectionId).success) {
        return err(CONNECTION_REQUIRED_ERROR);
      }
      const [repository] = await db
        .select({
          fullName: schema.githubInstallationRepositories.fullName,
          enabled: schema.githubInstallationRepositories.enabled,
          archived: schema.githubInstallationRepositories.archived,
        })
        .from(schema.githubInstallationRepositories)
        .where(
          and(
            eq(schema.githubInstallationRepositories.organizationId, input.organizationId),
            eq(schema.githubInstallationRepositories.id, config.connectionId),
          ),
        )
        .limit(1);
      if (!repository || !repository.enabled || repository.archived) {
        return err(CONNECTION_REQUIRED_ERROR);
      }
      return ok({ ...config, resourceKey: repository.fullName });
    }
    case "gitlab": {
      // Syncs run with one of the workspace's own GitLab connections, never a member's
      // GitLab.com sign-in: the one chosen, else the default, whose id is then kept.
      const access = await loadGitLabConnectionCredentials({
        organizationId: input.organizationId,
        connectionId: config.gitlabConnectionId,
      });
      if (isErr(access)) {
        return err(GITLAB_TOKEN_UNREADABLE_ERROR);
      }
      if (!access.value) {
        return err(
          config.gitlabConnectionId ? GITLAB_CONNECTION_REMOVED_ERROR : GITLAB_NOT_CONNECTED_ERROR,
        );
      }
      // The path is what runs look up; the id proves it still names the project that was chosen.
      const project = await getGitLabProject({
        ...access.value,
        pathWithNamespace: config.resourceKey,
      });
      if (isErr(project)) {
        return err(
          project.error.code === "gitlab_not_found"
            ? GITLAB_PROJECT_NOT_FOUND_ERROR
            : GITLAB_UNREACHABLE_ERROR,
        );
      }
      if (String(project.value.id) !== config.connectionId || project.value.archived) {
        return err(GITLAB_PROJECT_NOT_FOUND_ERROR);
      }
      // A Guest can see a private project but not its files, so the sync would fail on the first
      // one. Reading the tree is the one check that settles it, whatever role GitLab reports.
      const readable = await canReadGitLabRepository({
        ...access.value,
        projectId: project.value.id,
      });
      if (isErr(readable)) {
        return err(GITLAB_UNREACHABLE_ERROR);
      }
      if (!readable.value) {
        return err(GITLAB_ACCESS_TOO_LOW_ERROR);
      }
      return ok({
        ...config,
        resourceKey: project.value.pathWithNamespace,
        gitlabConnectionId: access.value.id,
      });
    }
    case "bitbucket": {
      // Syncs run with the workspace's one shared Bitbucket connection.
      const access = await loadBitbucketAccess({ localOrganizationId: input.organizationId });
      if (isErr(access)) {
        return err({
          code:
            access.error.code === "bitbucket_not_connected"
              ? "content_sync_bitbucket_not_connected"
              : access.error.code === "bitbucket_needs_reconnect"
                ? "content_sync_bitbucket_needs_reconnect"
                : "content_sync_bitbucket_unavailable",
          message: access.error.message,
        });
      }
      // The path is what runs use; the uuid proves it still names the repository chosen.
      const repository = await getBitbucketRepository({
        ...access.value,
        fullName: config.resourceKey,
      });
      if (isErr(repository)) {
        return err(
          repository.error.code === "bitbucket_not_found" ||
            repository.error.code === "bitbucket_forbidden"
            ? BITBUCKET_REPOSITORY_NOT_FOUND_ERROR
            : BITBUCKET_UNREACHABLE_ERROR,
        );
      }
      if (repository.value.uuid !== config.connectionId) {
        return err(BITBUCKET_REPOSITORY_NOT_FOUND_ERROR);
      }
      const { gitlabConnectionId: _gitlabConnectionId, ...bitbucket } = config;
      return ok({ ...bitbucket, resourceKey: repository.value.fullName });
    }
    case "contentful": {
      if (!z.string().uuid().safeParse(config.connectionId).success) {
        return err(CONTENTFUL_CONNECTION_REMOVED_ERROR);
      }
      const space = await loadContentfulContentTypes(input.organizationId, config.connectionId);
      if (isErr(space)) {
        return space;
      }
      const chosen = new Set(config.contentTypeIds);
      const contentTypeIds = space.value.contentTypes
        .map(({ id }) => id)
        .filter((id) => chosen.has(id));
      if (contentTypeIds.length < chosen.size) {
        return err({
          code: "content_sync_content_type_missing",
          message: "Contentful no longer has one of the content types. Choose them again.",
        });
      }
      return ok({
        provider: config.provider,
        connectionId: config.connectionId,
        resourceKey: space.value.connectionName,
        providerFolder: "",
        projectFolder: config.projectFolder,
        contentTypeIds,
        syncOnPush: config.syncOnPush,
        importExistingTranslations: config.importExistingTranslations,
        existingTranslationStatus: config.existingTranslationStatus,
      });
    }
    default:
      return err({
        code: "content_sync_provider_not_ready",
        message: `Content sync for ${config.provider} is not available yet.`,
      });
  }
}

/** The app's public origin, which a repository's push webhook delivers to. */
function publicOrigin(requestUrl: string) {
  return env.HYPERLOCALISE_PUBLIC_APP_URL
    ? new URL(env.HYPERLOCALISE_PUBLIC_APP_URL).origin
    : new URL(requestUrl).origin;
}

type SaveError =
  | SyncConnectionError
  | (ContentSyncClash & { message: string })
  | { code: "content_sync_automation_overlap"; message: string; automationId: string }
  | { code: "content_sync_not_found" | "content_sync_github_automation_overlap"; message: string };

/** Checks a sync's settings and adds it, or changes `existing`. */
async function saveSync(input: {
  project: { id: string; organizationId: string };
  body: z.infer<typeof saveProjectContentSyncBodySchema>;
  existing: ProjectContentSyncRow | null;
  user: { localUserId: string; workosUserId: string };
  origin: string;
}): Promise<Result<ProjectContentSyncRow, SaveError>> {
  const { existing, body } = input;
  const owner = { organizationId: input.project.organizationId, projectId: input.project.id };
  const previous = existing ? normalizeContentSyncConfig(existing.syncConfig) : null;
  const config = await resolveSyncConnection({
    organizationId: owner.organizationId,
    syncConfig: body.syncConfig,
    previous,
    workosUserId: input.user.workosUserId,
  });
  if (isErr(config)) {
    return config;
  }
  const overlapping = await findOverlappingContentSyncAutomation({
    ...owner,
    syncConfig: config.value,
  });
  if (overlapping) {
    return err({
      code: "content_sync_automation_overlap",
      message:
        "An active content sync automation already syncs this repository folder. Pause it first.",
      automationId: overlapping.id,
    });
  }
  // A sync that already reads this repository keeps working next to its Automation settings.
  if (
    config.value.provider === "github" &&
    previous?.connectionId !== config.value.connectionId &&
    (await githubAutomationCoversProject({
      ...owner,
      githubInstallationRepositoryId: config.value.connectionId,
    }))
  ) {
    return err({
      code: "content_sync_github_automation_overlap",
      message:
        "This repository already syncs with the project from its Automation settings in Integrations. Turn that off first.",
    });
  }
  // Checked again when it is saved; here it keeps a refused sync from adding a webhook.
  const clash = findContentSyncClash(
    config.value,
    otherContentSyncConfigs(await listProjectContentSyncs(owner), existing?.id),
  );
  if (clash) {
    return err({ ...clash, message: CLASH_MESSAGES[clash.code] });
  }

  // A sync that runs on push needs its webhook on the repository before it is saved.
  const withWebhook = await reconcilePushWebhook({
    ...owner,
    previous,
    next: config.value,
    origin: input.origin,
  });
  if (isErr(withWebhook)) {
    return withWebhook;
  }
  const saved = await saveProjectContentSync({
    ...owner,
    syncId: existing?.id,
    syncConfig: withWebhook.value ?? config.value,
    schedule: body.schedule,
    userId: input.user.localUserId,
  });
  if (!isErr(saved)) {
    return saved;
  }
  return saved.error.code === "content_sync_not_found"
    ? err({ code: saved.error.code, message: "Someone removed this sync" })
    : err({ ...saved.error, message: CLASH_MESSAGES[saved.error.code] });
}

const CLASH_MESSAGES: Record<ContentSyncClash["code"], string> = {
  content_sync_content_types_taken:
    "Another sync of this project already brings in one of these content types. Change that sync, or choose other content types.",
  content_sync_items_taken:
    "Another sync of this project already brings in some of this content. Change that sync, or choose other content.",
  content_sync_folder_taken:
    "Another sync of this project uses this project folder, one inside it or one around it. Choose a separate folder.",
  content_sync_repository_taken:
    "Another sync of this project already moves these files. Change that sync, or choose another folder or branch.",
};

function saveErrorResponse(c: JsonContext, error: SaveError) {
  switch (error.code) {
    case "content_sync_not_found":
      return notFoundResponse(c, error.code);
    case "content_sync_folder_taken":
    case "content_sync_repository_taken":
    case "content_sync_content_types_taken":
    case "content_sync_items_taken":
      return conflictResponse(c, error.code, error.message);
    case "content_sync_automation_overlap":
      return conflictResponse(
        c,
        error.code,
        error.message,
        "automationId" in error ? { automationId: error.automationId } : undefined,
      );
    default:
      return badRequestResponse(c, error.code, error.message);
  }
}

async function recordSyncSettingsChange(auth: AuthVariables["auth"], projectId: string) {
  await enqueueActivityLogEvent({
    actorCredentialId: null,
    actorKind: "user",
    actorUserId: auth.user.localUserId,
    eventType: "project_settings_changed",
    organizationId: auth.organization.localOrganizationId,
    payload: { changedFields: ["sync"], projectId },
    targetId: projectId,
    targetKind: "project",
  });
}

export function createProjectContentSyncRoutes(
  options: { projectContentSyncQueue?: ProjectContentSyncQueue } = {},
) {
  const queue = options.projectContentSyncQueue ?? createProjectContentSyncQueue();

  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .get("/", validateParams, validateSyncQuery, async (c) => {
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }

      const { syncId } = c.req.valid("query");
      const sync = await getProjectContentSync({
        organizationId: resolved.project.organizationId,
        projectId: resolved.project.id,
        syncId,
      });
      if (syncId && !sync) {
        return notFoundResponse(c, "content_sync_not_found");
      }
      const runs = sync
        ? await listProjectContentSyncRuns({
            organizationId: resolved.project.organizationId,
            syncId: sync.id,
            limit: RECENT_RUN_LIMIT,
          })
        : [];
      // The recent runs may all have failed.
      const lastSynced = await lastSyncedTimes({
        organizationId: resolved.project.organizationId,
        syncIds: sync ? [sync.id] : [],
      });

      return c.json(
        {
          contentSync: {
            sync: sync ? serializeSync(sync) : null,
            runs: runs.map((run) => serializeRun(run, syncProvider(sync))),
            lastSyncedAt: (sync && lastSynced.get(sync.id)?.toISOString()) ?? null,
          },
        },
        200,
      );
    })
    .get("/sources", validateParams, async (c) => {
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }

      const contentSources = await getProjectContentSources({
        organizationId: resolved.project.organizationId,
        projectId: resolved.project.id,
        includeManaged: isWorkspaceOperatorRole(c.var.auth.membership.role),
      });
      return c.json({ contentSources }, 200);
    })
    .get("/connections", validateParams, validateConnectionsQuery, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }

      const repositories = await db
        .select({
          id: schema.githubInstallationRepositories.id,
          fullName: schema.githubInstallationRepositories.fullName,
          defaultBranch: schema.githubInstallationRepositories.defaultBranch,
        })
        .from(schema.githubInstallationRepositories)
        .where(
          and(
            eq(
              schema.githubInstallationRepositories.organizationId,
              resolved.project.organizationId,
            ),
            eq(schema.githubInstallationRepositories.enabled, true),
            eq(schema.githubInstallationRepositories.archived, false),
          ),
        )
        .orderBy(asc(schema.githubInstallationRepositories.fullName));
      const { syncId } = c.req.valid("query");
      const saved = syncId
        ? await getProjectContentSync({
            organizationId: resolved.project.organizationId,
            projectId: resolved.project.id,
            syncId,
          })
        : null;
      // The projects of the connection asked for, else the saved sync's, else the default.
      const savedConnectionId =
        saved?.syncConfig.provider === "gitlab" &&
        typeof saved.syncConfig.gitlabConnectionId === "string"
          ? saved.syncConfig.gitlabConnectionId
          : null;
      const askedConnectionId = c.req.valid("query").gitlabConnectionId ?? savedConnectionId;
      const contentfulConnections = await listContentfulSyncConnections(
        resolved.project.organizationId,
      );
      // The content types of the connection asked for, else the saved sync's, else the first.
      const contentfulConnectionId =
        c.req.valid("query").contentfulConnectionId ??
        (saved?.syncConfig.provider === "contentful" &&
        typeof saved.syncConfig.connectionId === "string"
          ? saved.syncConfig.connectionId
          : (contentfulConnections[0]?.id ?? null));
      const { workosUserId } = c.var.auth.user;
      const [contentTypes, gitlab, gitlabConnections, bitbucket, services, account] =
        await Promise.all([
          contentfulConnectionId
            ? loadContentfulContentTypes(resolved.project.organizationId, contentfulConnectionId)
            : null,
          listGitLabSyncConnections(
            resolved.project.organizationId,
            askedConnectionId,
            // The saved project is only looked up on the connection it was saved with.
            askedConnectionId === savedConnectionId ? savedGitLabProject(saved) : undefined,
          ),
          listGitLabConnections({ organizationId: resolved.project.organizationId }),
          listBitbucketSyncConnections(
            resolved.project.organizationId,
            savedBitbucketRepository(saved),
          ),
          listSyncServices({ organizationId: resolved.project.organizationId, workosUserId }),
          loadServiceSyncAccount({
            config: saved ? normalizeContentSyncConfig(saved.syncConfig) : null,
            workosUserId,
          }),
        ]);

      const connections: SyncConnectionOption[] = [
        ...repositories.map((repository) => ({
          provider: "github" as const,
          connectionId: repository.id,
          resourceKey: repository.fullName,
          branch: repository.defaultBranch,
        })),
        ...gitlab.connections,
        ...bitbucket.connections,
      ];
      return c.json(
        {
          connections,
          gitlab: {
            connected: gitlab.connected,
            available: gitlab.available,
            connectionId: gitlab.connectionId,
            tokenCanSend: gitlab.tokenCanSend,
          },
          gitlabConnections: gitlabConnections.map((connection) => ({
            id: connection.id,
            name: connection.name,
            serverUrl: connection.serverUrl,
            isDefault: connection.isDefault,
          })),
          bitbucket: {
            connected: bitbucket.connected,
            needsReconnect: bitbucket.needsReconnect,
            available: bitbucket.available,
          },
          contentful: {
            connections: contentfulConnections,
            /** The connection the content types belong to. */
            connectionId: contentfulConnectionId,
            /** Null when Contentful couldn't be read. */
            contentTypes:
              contentTypes && !isErr(contentTypes) ? contentTypes.value.contentTypes : null,
          },
          services,
          /** Whose account the saved sync runs with; null for a shared connection. */
          account,
        },
        200,
      );
    })
    .post("/", validateParams, validateSaveBody, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }
      const saved = await saveSync({
        project: resolved.project,
        body: c.req.valid("json"),
        existing: null,
        user: c.var.auth.user,
        origin: publicOrigin(c.req.url),
      });
      if (isErr(saved)) {
        return saveErrorResponse(c, saved.error);
      }
      await recordSyncSettingsChange(c.var.auth, resolved.project.id);
      return c.json({ sync: serializeSync(saved.value) }, 201);
    })
    .put("/", validateParams, validateSyncQuery, validateSaveBody, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }
      const { syncId } = c.req.valid("query");
      const existing = await getProjectContentSync({
        organizationId: resolved.project.organizationId,
        projectId: resolved.project.id,
        syncId,
      });
      if (syncId && !existing) {
        return notFoundResponse(c, "content_sync_not_found");
      }
      const saved = await saveSync({
        project: resolved.project,
        body: c.req.valid("json"),
        existing,
        user: c.var.auth.user,
        origin: publicOrigin(c.req.url),
      });
      if (isErr(saved)) {
        return saveErrorResponse(c, saved.error);
      }
      await recordSyncSettingsChange(c.var.auth, resolved.project.id);
      return c.json({ sync: serializeSync(saved.value) }, 200);
    })
    .delete("/", validateParams, validateSyncQuery, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }

      const { syncId } = c.req.valid("query");
      const existing = await getProjectContentSync({
        organizationId: resolved.project.organizationId,
        projectId: resolved.project.id,
        syncId,
      });
      const deleted = await deleteProjectContentSync({
        organizationId: resolved.project.organizationId,
        projectId: resolved.project.id,
        syncId,
      });
      if (isErr(deleted)) {
        return deleted.error.code === "content_sync_in_progress"
          ? conflictResponse(c, deleted.error.code, "Wait for the running sync to finish")
          : notFoundResponse(c, deleted.error.code);
      }
      // The repository's push webhook goes with the sync; one that can't be removed is ignored.
      await reconcilePushWebhook({
        organizationId: resolved.project.organizationId,
        projectId: resolved.project.id,
        previous: existing ? normalizeContentSyncConfig(existing.syncConfig) : null,
        next: null,
        origin: publicOrigin(c.req.url),
      });
      await recordSyncSettingsChange(c.var.auth, resolved.project.id);
      return c.body(null, 204);
    })
    .post("/runs", validateParams, validateSyncQuery, async (c) => {
      if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
        return projectForbiddenResponse(c);
      }
      const resolved = await requireNativeProject(c.var.auth, c.req.valid("param").projectId);
      if (resolved.kind !== "ok") {
        return projectUnavailableResponse(c, resolved.kind);
      }

      const sync = await getProjectContentSync({
        organizationId: resolved.project.organizationId,
        projectId: resolved.project.id,
        syncId: c.req.valid("query").syncId,
      });
      if (!sync) {
        return notFoundResponse(c, "content_sync_not_found", "Save the sync settings first");
      }

      const result = await startProjectContentSyncRun({
        sync,
        trigger: "manual",
        userId: c.var.auth.user.localUserId,
        queue,
      });
      if (isErr(result)) {
        return conflictResponse(
          c,
          result.error.code,
          result.error.code === PROJECT_ARCHIVED_ERROR.code
            ? PROJECT_ARCHIVED_ERROR.message
            : "A sync is already running",
        );
      }
      return c.json({ run: serializeRun(result.value, syncProvider(sync)) }, 202);
    });
}
