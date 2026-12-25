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
import { z } from "zod";

import { validateContentSyncConfig } from "@/lib/agents/content-sync/content-sync-config";
import {
  isServiceSyncProvider,
  normalizeContentSyncConfig,
  PROJECT_CONTENT_SYNC_PROVIDERS,
  type ContentSyncConfig,
} from "@/lib/agents/content-sync/content-sync-types";
import { getBitbucketRepository, listBitbucketRepositories } from "@/lib/bitbucket/client";
import { loadBitbucketAccess } from "@/lib/bitbucket/pipes";
import type { BitbucketRepository } from "@/lib/bitbucket/types";
import { ContentfulManagementClient } from "@/lib/contentful/client";
import { loadContentfulConnectionWithToken } from "@/lib/contentful/contentful-connection-access";
import { db, schema } from "@/lib/database/client";
import {
  canReadGitLabRepository,
  getGitLabProject,
  getGitLabTokenAbilities,
  listGitLabMembershipProjects,
} from "@/lib/gitlab/client";
import { listGitLabConnections, loadGitLabConnectionCredentials } from "@/lib/gitlab/connections";
import {
  GITLAB_CLONE_MIN_ACCESS_LEVEL,
  GITLAB_SEND_MIN_ACCESS_LEVEL,
} from "@/lib/gitlab/constants";
import type { GitLabProject } from "@/lib/gitlab/types";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import { getProjectContentSync } from "./project-content-sync";
import { listSyncServices, loadServiceSyncAccount, resolveServiceSync } from "./service-sync";
import { savedBitbucketRepository, savedGitLabProject, type SyncProvider } from "./sync-record";

export type SyncConnectionError = { code: string; message: string };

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
export async function resolveSyncConnection(input: {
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

/** Everything the sync form offers: repositories, GitLab connections, Contentful and services. */
export async function loadSyncConnections(input: {
  organizationId: string;
  projectId: string;
  workosUserId: string;
  /** The saved sync the form changes; left out for a new one. */
  syncId?: string;
  gitlabConnectionId?: string;
  contentfulConnectionId?: string;
}) {
  const repositories = await db
    .select({
      id: schema.githubInstallationRepositories.id,
      fullName: schema.githubInstallationRepositories.fullName,
      defaultBranch: schema.githubInstallationRepositories.defaultBranch,
    })
    .from(schema.githubInstallationRepositories)
    .where(
      and(
        eq(schema.githubInstallationRepositories.organizationId, input.organizationId),
        eq(schema.githubInstallationRepositories.enabled, true),
        eq(schema.githubInstallationRepositories.archived, false),
      ),
    )
    .orderBy(asc(schema.githubInstallationRepositories.fullName));
  const saved = input.syncId
    ? await getProjectContentSync({
        organizationId: input.organizationId,
        projectId: input.projectId,
        syncId: input.syncId,
      })
    : null;
  // The projects of the connection asked for, else the saved sync's, else the default.
  const savedConnectionId =
    saved?.syncConfig.provider === "gitlab" &&
    typeof saved.syncConfig.gitlabConnectionId === "string"
      ? saved.syncConfig.gitlabConnectionId
      : null;
  const askedConnectionId = input.gitlabConnectionId ?? savedConnectionId;
  const contentfulConnections = await listContentfulSyncConnections(input.organizationId);
  // The content types of the connection asked for, else the saved sync's, else the first.
  const contentfulConnectionId =
    input.contentfulConnectionId ??
    (saved?.syncConfig.provider === "contentful" &&
    typeof saved.syncConfig.connectionId === "string"
      ? saved.syncConfig.connectionId
      : (contentfulConnections[0]?.id ?? null));
  const { workosUserId } = input;
  const [contentTypes, gitlab, gitlabConnections, bitbucket, services, account] = await Promise.all(
    [
      contentfulConnectionId
        ? loadContentfulContentTypes(input.organizationId, contentfulConnectionId)
        : null,
      listGitLabSyncConnections(
        input.organizationId,
        askedConnectionId,
        // The saved project is only looked up on the connection it was saved with.
        askedConnectionId === savedConnectionId ? savedGitLabProject(saved) : undefined,
      ),
      listGitLabConnections({ organizationId: input.organizationId }),
      listBitbucketSyncConnections(input.organizationId, savedBitbucketRepository(saved)),
      listSyncServices({ organizationId: input.organizationId, workosUserId }),
      loadServiceSyncAccount({
        config: saved ? normalizeContentSyncConfig(saved.syncConfig) : null,
        workosUserId,
      }),
    ],
  );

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
  return {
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
      contentTypes: contentTypes && !isErr(contentTypes) ? contentTypes.value.contentTypes : null,
    },
    services,
    /** Whose account the saved sync runs with; null for a shared connection. */
    account,
  };
}
