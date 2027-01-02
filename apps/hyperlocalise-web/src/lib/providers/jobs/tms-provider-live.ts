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
import { DEFAULT_PRETRANSLATION_POLICY } from "@/lib/projects/pretranslation-policy";
import { createLogger } from "@/lib/log";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";
import { DEFAULT_QA_SCORING_POLICY } from "@/packages/qa/setting-checks/qa-scoring";
import * as schema from "@/lib/database/schema";
import type {
  ProjectFileProgressRecord,
  ProjectHiddenFileRecord,
} from "@/api/routes/project/project.schema";
import {
  CrowdinApiClient,
  CrowdinApiError,
  type CrowdinProject,
} from "@/lib/providers/adapters/crowdin/crowdin-api";
import { findCrowdinHiddenFileIds } from "@/lib/providers/adapters/crowdin/crowdin-hidden-files";
import { crowdinTmsProvider } from "@/lib/providers/adapters/crowdin/crowdin-provider";
import { crowdinAuth } from "@/lib/providers/adapters/crowdin/crowdin-auth";
import {
  getPhraseUserConnection,
  resolvePhraseUserConnectionSecretMaterial,
} from "@/lib/providers/adapters/phrase/phrase-auth";
import { phraseTmsProvider } from "@/lib/providers/adapters/phrase/phrase-provider";
import { PhraseApiClient, PhraseApiError } from "@/lib/providers/adapters/phrase/phrase-api";
import { lokaliseAuth } from "@/lib/providers/adapters/lokalise/lokalise-auth";
import { lokaliseTmsProvider } from "@/lib/providers/adapters/lokalise/lokalise-provider";
import { LokaliseApiClient } from "@/lib/providers/adapters/lokalise/lokalise-api";
import {
  parseSmartlingCredentials,
  SmartlingApiClient,
  SmartlingApiError,
} from "@/lib/providers/adapters/smartling/smartling-api";
import { smartlingTmsProvider } from "@/lib/providers/adapters/smartling/smartling-provider";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";
import {
  API_TOKEN_AUTH_MODE,
  crowdinUsesPerUserAuth,
  OAUTH_AUTH_MODE,
  getActiveOrganizationExternalTmsProviderCredentialRow,
  resolveExternalTmsSecretMaterial,
  type ExternalTmsCredential,
  type ExternalTmsProviderKind,
  type ExternalTmsProviderCredentialSummary,
} from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import {
  tmsProviderFileKeyFetchers,
  tmsProviderProjectFetchers,
} from "@/lib/providers/adapters/tms-provider-registry";
import {
  encodeProviderProjectId,
  parseProviderProjectId,
  type EncodedProviderProjectId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import {
  mapProviderStatusToNormalized,
  type ExternalTmsFileKeyMetadata,
  type ExternalTmsProjectMetadata,
} from "@/lib/providers/jobs/tms-provider-types";
import { sanitizeExternalUrl } from "@/lib/security/safe-external-url";

const logger = createLogger("tms-provider-live");

const LIVE_PROJECT_LIST_CACHE_TTL_MS = 60_000;
const SAFE_CROWDIN_DATA_IMAGE_PATTERN =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i;
const PROVIDER_CONNECTION_SECRET_ERROR_CODES = new Set([
  "crowdin_oauth_refresh_failed",
  "crowdin_oauth_token_invalid",
  "crowdin_user_connection_required",
  "crowdin_user_connection_auth_mode_mismatch",
  "phrase_oauth_refresh_failed",
  "phrase_oauth_token_invalid",
  "phrase_oauth_token_response_invalid",
  "phrase_user_connection_not_found",
  "phrase_user_connection_required",
  "lokalise_oauth_refresh_failed",
  "lokalise_oauth_token_invalid",
  "lokalise_oauth_token_response_invalid",
  "lokalise_user_connection_not_found",
  "lokalise_user_connection_required",
]);

function sanitizeCrowdinProjectLogo(value: string | null | undefined): string | null {
  if (!value?.trim()) {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed.startsWith("data:image/")) {
    return SAFE_CROWDIN_DATA_IMAGE_PATTERN.test(trimmed) ? trimmed : null;
  }

  return sanitizeExternalUrl(trimmed);
}

function mapCrowdinLiveProjectToMetadata(project: CrowdinProject): ExternalTmsProjectMetadata {
  return {
    externalProjectId: String(project.id),
    name: project.name,
    description: project.description?.trim() || null,
    sourceLocale: project.sourceLanguageId,
    targetLocales: project.targetLanguageIds,
    externalProjectUrl: project.webUrl,
    isActive: !project.isSuspended,
    logoUrl: sanitizeCrowdinProjectLogo(project.logo),
    lastActivityAt: project.lastActivity?.trim() || null,
    metadata: {
      identifier: project.identifier,
    },
  };
}

type ExternalTmsProject = typeof schema.projects.$inferSelect;

export { TmsProviderLiveError };

export type TmsProviderConnection = {
  providerKind: ExternalTmsProviderKind;
  displayName: string;
  validationStatus: string;
  validationMessage: string | null;
};

export type TmsProviderLiveProject = {
  id: string;
  name: string;
  description: string | null;
  translationContext: string | null;
  createdAt: string;
  updatedAt: string;
  source: "external_tms";
  externalProviderKind: ExternalTmsProviderKind;
  externalProjectId: string;
  sourceLocale: string | null;
  targetLocales: string[];
  externalProjectUrl: string | null;
  isActive: boolean;
  logoUrl?: string | null;
  lastActivityAt?: string | null;
  metadata?: Record<string, unknown>;
};

export type TmsProviderLiveJob = {
  id: string;
  projectId: string;
  projectName: string | null;
  createdByUserId: string | null;
  kind: "translation" | "research" | "review" | "proofread" | "sync" | "asset_management";
  type: null;
  status: ReturnType<typeof mapProviderStatusToNormalized>;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  workflowRunId: string | null;
  lastError: string | null;
  inputPayload: unknown;
  outcomeKind: string | null;
  outcomePayload: unknown;
  reviewCriteria: string | null;
  reviewTargetLocale: string | null;
  syncConnectorKind: string | null;
  syncDirection: string | null;
  assetType: string | null;
  assetOperation: string | null;
  externalProviderKind: ExternalTmsProviderKind;
  externalTaskId: string | null;
  externalStatus: string;
  externalTitle: string;
  externalDueDate: string | null;
  externalTargetLocales: string[];
  externalAssignedUsers: string[];
  externalSyncState: null;
};

export type TmsProviderLiveJobDetail = TmsProviderLiveJob & {
  externalJobId: string;
  externalUrl: string | null;
  externalProviderPayload: Record<string, unknown>;
};

export type TmsProviderLiveJobComment = {
  id: string;
  externalCommentId: string;
  userId: string;
  taskId: string;
  text: string;
  timeSpentSeconds: number | null;
  createdAt: string;
  updatedAt: string;
};

export type TmsProviderLiveFile = {
  origin: "provider";
  sourcePath: string;
  sourceHash: string | null;
  commitSha: null;
  workflowRunId: null;
  uploadedAt: string;
  storedFileId: null;
  metadata: Record<string, unknown>;
  filename: string;
  byteSize: null;
  provider: {
    kind: ExternalTmsProviderKind;
    resourceType: "file" | "key";
    externalProjectId: string;
    externalResourceId: string;
    externalUrl: string | null;
    syncState: string;
    sourceLocale: string | null;
    targetLocales: string[];
    localeReadiness: Record<string, unknown>;
    revision: string | null;
    format: string | null;
    lastSyncedAt: string | null;
  };
  latestJob: null;
};

export type TmsProviderLiveGlossary = {
  id: string;
  providerKind: ExternalTmsProviderKind;
  name: string;
  description: string | null;
  sourceLocale: string;
  targetLocale: string;
  localeCoverage: string[];
  termCount: number | null;
  externalUrl: string | null;
  externalProjectId: string;
  projectName: string | null;
  createdAt: string | null;
};

export type TmsProviderLiveTranslationMemory = {
  id: string;
  name: string;
  description: string | null;
  sourceLocale: string;
  localeCoverage: string[];
  segmentCount: number | null;
  externalUrl: string | null;
  externalProjectId: string;
  projectName: string | null;
  capabilities?: import("@/lib/memory/memory-capabilities").MemoryCapabilities;
};

type ActiveTmsProviderContext = {
  organizationId: string;
  credential: ExternalTmsCredential;
  summary: ExternalTmsProviderCredentialSummary;
  secretMaterial: string;
  providerKind: ExternalTmsProviderKind;
};

async function buildActiveTmsProviderContext(
  organizationId: string,
  credential: ExternalTmsCredential,
  options?: {
    actorUserId?: string | null;
    externalResourceId?: string | null;
    resourceType?: "file" | "key";
  },
): Promise<ActiveTmsProviderContext> {
  const providerKind = credential.providerKind as ExternalTmsProviderKind;
  let secretMaterial: string;
  try {
    secretMaterial = await resolveActiveTmsProviderSecretMaterial({
      organizationId,
      credential,
      actorUserId: options?.actorUserId,
    });
  } catch (error) {
    if (error instanceof Error && PROVIDER_CONNECTION_SECRET_ERROR_CODES.has(error.message)) {
      if (error.message === "crowdin_user_connection_required") {
        throw new TmsProviderLiveError(
          "crowdin_user_connection_required",
          "Connect your Crowdin account before using Crowdin.",
        );
      }
      if (error.message === "crowdin_user_connection_auth_mode_mismatch") {
        throw new TmsProviderLiveError(
          "crowdin_user_connection_auth_mode_mismatch",
          "Reconnect your Crowdin account after the workspace authentication mode changed.",
        );
      }
      if (error.message === "phrase_user_connection_required") {
        throw new TmsProviderLiveError(
          "phrase_user_connection_required",
          "Connect your Phrase account before using Phrase.",
        );
      }
      if (error.message === "lokalise_user_connection_required") {
        throw new TmsProviderLiveError(
          "lokalise_user_connection_required",
          "Connect your Lokalise account before using Lokalise.",
        );
      }

      if (error.message.startsWith("phrase_")) {
        throw new TmsProviderLiveError(
          "phrase_user_auth_invalid",
          "Your Phrase connection is invalid. Reconnect Phrase and try again.",
        );
      }
      if (error.message.startsWith("lokalise_")) {
        throw new TmsProviderLiveError(
          "lokalise_user_auth_invalid",
          "Your Lokalise connection is invalid. Reconnect Lokalise and try again.",
        );
      }

      throw new TmsProviderLiveError(
        "crowdin_user_auth_invalid",
        "Your Crowdin connection is invalid. Reconnect Crowdin and try again.",
      );
    }

    throw error;
  }

  return {
    organizationId,
    credential,
    summary: {
      id: credential.id,
      providerKind,
      displayName: credential.displayName,
      authMode: credential.authMode ?? API_TOKEN_AUTH_MODE,
      region: credential.region,
      baseUrl: credential.baseUrl,
      oauthExpiresAt: credential.oauthExpiresAt?.toISOString() ?? null,
      validationStatus: credential.validationStatus,
      validationMessage: credential.validationMessage,
      lastValidatedAt: credential.lastValidatedAt?.toISOString() ?? null,
      maskedSecretSuffix: credential.maskedSecretSuffix,
      createdAt: credential.createdAt.toISOString(),
      updatedAt: credential.updatedAt.toISOString(),
    },
    secretMaterial,
    providerKind,
  };
}

async function resolveActiveTmsProviderSecretMaterial(input: {
  organizationId: string;
  credential: ExternalTmsCredential;
  actorUserId?: string | null;
}) {
  if (
    input.credential.providerKind === "crowdin" &&
    crowdinUsesPerUserAuth(input.credential.authMode)
  ) {
    logger.info(
      {
        organizationId: input.organizationId,
        providerCredentialId: input.credential.id,
        actorUserId: input.actorUserId ?? null,
        hasActorUserId: Boolean(input.actorUserId),
      },
      "resolving crowdin oauth user secret material",
    );
  }
  if (input.credential.providerKind === "phrase" && input.credential.authMode === OAUTH_AUTH_MODE) {
    logger.info(
      {
        organizationId: input.organizationId,
        providerCredentialId: input.credential.id,
        actorUserId: input.actorUserId ?? null,
        hasActorUserId: Boolean(input.actorUserId),
      },
      "resolving phrase oauth user secret material",
    );
  }
  if (
    input.credential.providerKind === "lokalise" &&
    input.credential.authMode === OAUTH_AUTH_MODE
  ) {
    logger.info(
      {
        organizationId: input.organizationId,
        providerCredentialId: input.credential.id,
        actorUserId: input.actorUserId ?? null,
        hasActorUserId: Boolean(input.actorUserId),
      },
      "resolving lokalise oauth user secret material",
    );
  }

  const usesCrowdinPerUserAuth =
    input.credential.providerKind === "crowdin" &&
    crowdinUsesPerUserAuth(input.credential.authMode);
  const usesPhraseUserOAuth =
    input.credential.providerKind === "phrase" && input.credential.authMode === OAUTH_AUTH_MODE;
  const usesLokaliseUserOAuth =
    input.credential.providerKind === "lokalise" && input.credential.authMode === OAUTH_AUTH_MODE;

  if (
    (!usesCrowdinPerUserAuth && !usesPhraseUserOAuth && !usesLokaliseUserOAuth) ||
    !input.actorUserId
  ) {
    return resolveExternalTmsSecretMaterial({ credential: input.credential });
  }

  if (usesPhraseUserOAuth) {
    const phraseUserConnection = await getPhraseUserConnection({
      organizationId: input.organizationId,
      userId: input.actorUserId,
    });
    if (!phraseUserConnection) {
      logger.warn(
        {
          organizationId: input.organizationId,
          providerCredentialId: input.credential.id,
          actorUserId: input.actorUserId,
        },
        "phrase user connection missing while resolving provider secret",
      );
      throw new Error("phrase_user_connection_required");
    }

    logger.info(
      {
        organizationId: input.organizationId,
        providerCredentialId: input.credential.id,
        actorUserId: input.actorUserId,
        connectionId: phraseUserConnection.id,
      },
      "phrase user connection found while resolving provider secret",
    );

    return resolvePhraseUserConnectionSecretMaterial({
      connection: phraseUserConnection,
      baseUrl: input.credential.baseUrl,
    });
  }

  if (usesLokaliseUserOAuth) {
    const lokaliseUserConnection = await lokaliseAuth.getUserConnection({
      organizationId: input.organizationId,
      userId: input.actorUserId,
    });
    if (!lokaliseUserConnection) {
      logger.warn(
        {
          organizationId: input.organizationId,
          providerCredentialId: input.credential.id,
          actorUserId: input.actorUserId,
        },
        "lokalise user connection missing while resolving provider secret",
      );
      throw new Error("lokalise_user_connection_required");
    }

    logger.info(
      {
        organizationId: input.organizationId,
        providerCredentialId: input.credential.id,
        actorUserId: input.actorUserId,
        connectionId: lokaliseUserConnection.id,
      },
      "lokalise user connection found while resolving provider secret",
    );

    return lokaliseAuth.resolveUserConnectionSecretMaterial({
      connection: lokaliseUserConnection,
    });
  }

  const crowdinUserConnection = await crowdinAuth.getUserConnection({
    organizationId: input.organizationId,
    userId: input.actorUserId,
  });
  if (!crowdinUserConnection) {
    logger.warn(
      {
        organizationId: input.organizationId,
        providerCredentialId: input.credential.id,
        actorUserId: input.actorUserId,
      },
      "crowdin user connection missing while resolving provider secret",
    );
    throw new Error("crowdin_user_connection_required");
  }

  logger.info(
    {
      organizationId: input.organizationId,
      providerCredentialId: input.credential.id,
      actorUserId: input.actorUserId,
      connectionId: crowdinUserConnection.id,
    },
    "crowdin user connection found while resolving provider secret",
  );

  return crowdinAuth.resolveUserConnectionSecretMaterial({
    connection: crowdinUserConnection,
    authMode: input.credential.authMode ?? OAUTH_AUTH_MODE,
  });
}

export async function tryLoadActiveTmsProviderContext(
  organizationId: string,
  options?: {
    actorUserId?: string | null;
    externalResourceId?: string | null;
    resourceType?: "file" | "key";
  },
): Promise<ActiveTmsProviderContext | null> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(organizationId);
  if (!credential) {
    return null;
  }

  return buildActiveTmsProviderContext(organizationId, credential, options);
}

async function loadActiveTmsProviderContext(
  organizationId: string,
  options?: { actorUserId?: string | null },
): Promise<ActiveTmsProviderContext> {
  const context = await tryLoadActiveTmsProviderContext(organizationId, options);
  if (!context) {
    throw new TmsProviderLiveError("no_active_tms_provider", "No external TMS is connected.");
  }

  return context;
}

function rethrowProviderFetcherError(error: unknown): never {
  if (error instanceof Error) {
    if (error.message === "crowdin_auth_invalid") {
      throw new TmsProviderLiveError("crowdin_auth_invalid", "Crowdin credentials are invalid.");
    }
    if (error.message === "smartling_auth_invalid") {
      throw new TmsProviderLiveError(
        "smartling_auth_invalid",
        "Smartling credentials are invalid.",
      );
    }
    throw error;
  }

  throw error;
}

function buildLiveProviderProject(input: {
  organizationId: string;
  credentialId: string;
  providerKind: ExternalTmsProviderKind;
  externalProjectId: string;
  name: string;
  sourceLocale: string;
  targetLocales: string[];
  externalProjectUrl?: string | null;
  isActive?: boolean;
}): ExternalTmsProject {
  const now = new Date();

  return {
    id: encodeProviderProjectId({
      providerKind: input.providerKind,
      externalProjectId: input.externalProjectId,
    }),
    organizationId: input.organizationId,
    teamId: null,
    createdByUserId: null,
    updatedByUserId: null,
    name: input.name,
    // Ephemeral live-provider rows are not persisted; placeholders satisfy the select type.
    identifier: "LIVE",
    issueNumberSeq: 0,
    description: "",
    translationContext: "",
    defaultJobTemplateId: null,
    dueAt: null,
    source: "external_tms",
    externalProviderKind: input.providerKind,
    externalProviderCredentialId: input.credentialId,
    externalProjectId: input.externalProjectId,
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
    localeCodeMapping: {},
    owningTeamLocales: [],
    // A connected TMS's project has no switch of its own; the workspace's applies.
    aiDisabled: false,
    externalProjectUrl: input.externalProjectUrl ?? null,
    isActive: input.isActive ?? true,
    lastSyncedAt: null,
    lastSyncErrorAt: null,
    lastSyncErrorMessage: null,
    providerMetadata: {},
    // Live provider projects aren't rows in the projects table, so there's no per-project
    // template config to read — same empty default as an unconfigured native project.
    issueTemplateConfig: {},
    automaticallyGroupIdenticalStrings: false,
    approvedTranslationsOnSourceChange: "stay_approved",
    deliveryRequirement: "any",
    livePreviewUrls: [],
    sourceTextEditable: false,
    sourceReviewRequired: false,
    pretranslationMemoryThreshold: DEFAULT_PRETRANSLATION_POLICY.memoryThreshold,
    pretranslationConfirmExactMatches: DEFAULT_PRETRANSLATION_POLICY.confirmExactMatches,
    pretranslationLockExactMatches: DEFAULT_PRETRANSLATION_POLICY.lockExactMatches,
    pretranslationAiFill: DEFAULT_PRETRANSLATION_POLICY.aiFill,
    pretranslationStrictTerminology: DEFAULT_PRETRANSLATION_POLICY.strictTerminology,
    pretranslationMemoryExamples: DEFAULT_PRETRANSLATION_POLICY.memoryExamples,
    contentEditorGroupingRevision: 0,
    qaScanCadence: "off",
    qaCheckPolicy: DEFAULT_QA_POLICY,
    qaScoringPolicy: DEFAULT_QA_SCORING_POLICY,
    qaScanLastRunAt: null,
    placeholderPatterns: [],
    icon: null,
    createdAt: now,
    updatedAt: now,
  };
}

function mapLiveProject(
  providerKind: ExternalTmsProviderKind,
  project: ExternalTmsProjectMetadata,
): TmsProviderLiveProject {
  const timestamp = new Date().toISOString();
  const sourceLocale = project.sourceLocale ?? "en";
  const targetLocales = project.targetLocales ?? [];
  const lastActivityAt = normalizeExternalTimestamp(project.lastActivityAt);
  const updatedAt = lastActivityAt ?? timestamp;

  return {
    id: encodeProviderProjectId({ providerKind, externalProjectId: project.externalProjectId }),
    name: project.name,
    description: project.description?.trim() || null,
    translationContext: null,
    createdAt: timestamp,
    updatedAt,
    source: "external_tms",
    externalProviderKind: providerKind,
    externalProjectId: project.externalProjectId,
    sourceLocale,
    targetLocales,
    externalProjectUrl: project.externalProjectUrl ?? null,
    isActive: project.isActive ?? true,
    logoUrl: project.logoUrl ?? null,
    lastActivityAt,
    metadata: project.metadata,
  };
}

function normalizeExternalTimestamp(value: Date | string | null | undefined): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string" && value.trim()) {
    return value;
  }

  return null;
}

function mapLiveFile(input: {
  providerKind: ExternalTmsProviderKind;
  externalProjectId: string;
  file: ExternalTmsFileKeyMetadata;
  project?: ExternalTmsProjectMetadata;
}): TmsProviderLiveFile {
  const timestamp = new Date().toISOString();
  const sourcePath = input.file.sourcePath;
  const filename = input.file.displayName?.trim() || sourcePath.split("/").filter(Boolean).at(-1);

  return {
    origin: "provider",
    sourcePath,
    sourceHash: input.file.sourceHash ?? null,
    commitSha: null,
    workflowRunId: null,
    uploadedAt: timestamp,
    storedFileId: null,
    metadata: input.file.providerPayload ?? {},
    filename: filename || sourcePath,
    byteSize: null,
    provider: {
      kind: input.providerKind,
      resourceType: input.file.resourceType,
      externalProjectId: input.externalProjectId,
      externalResourceId: input.file.externalResourceId,
      externalUrl: input.file.externalUrl ?? null,
      syncState: input.file.syncState ?? "synced",
      sourceLocale: input.file.sourceLocale ?? input.project?.sourceLocale ?? null,
      targetLocales: input.file.targetLocales ?? input.project?.targetLocales ?? [],
      localeReadiness: input.file.localeReadiness ?? {},
      revision: input.file.revision ?? null,
      format: input.file.format ?? null,
      lastSyncedAt: null,
    },
    latestJob: null,
  };
}

async function fetchLiveProjects(context: ActiveTmsProviderContext) {
  const fetcher = tmsProviderProjectFetchers[context.providerKind];
  if (!fetcher) {
    throw new TmsProviderLiveError(
      "provider_fetcher_unavailable",
      `Live project fetch is not available for ${context.providerKind}.`,
    );
  }

  try {
    return await fetcher({
      organizationId: context.organizationId,
      providerKind: context.providerKind,
      credential: context.credential,
      secretMaterial: context.secretMaterial,
    });
  } catch (error) {
    rethrowProviderFetcherError(error);
  }
}

type LiveProjectListCacheEntry = {
  expiresAt: number;
  projects: ExternalTmsProjectMetadata[];
};

const liveProjectListCache = new Map<string, LiveProjectListCacheEntry>();

function liveProjectListCacheKey(
  context: ActiveTmsProviderContext,
  options?: { actorUserId?: string | null },
) {
  return `${context.organizationId}:${context.credential.id}:${context.providerKind}:${options?.actorUserId ?? ""}`;
}

async function fetchLiveProjectsCached(
  context: ActiveTmsProviderContext,
  options?: { actorUserId?: string | null },
): Promise<ExternalTmsProjectMetadata[]> {
  const cacheKey = liveProjectListCacheKey(context, options);
  const cached = liveProjectListCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.projects;
  }

  const projects = await fetchLiveProjects(context);
  liveProjectListCache.set(cacheKey, {
    projects,
    expiresAt: Date.now() + LIVE_PROJECT_LIST_CACHE_TTL_MS,
  });
  return projects;
}

export async function getTmsProviderConnection(
  organizationId: string,
): Promise<TmsProviderConnection | null> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(organizationId);
  if (!credential) {
    return null;
  }

  return {
    providerKind: credential.providerKind as ExternalTmsProviderKind,
    displayName: credential.displayName,
    validationStatus: credential.validationStatus,
    validationMessage: credential.validationMessage,
  };
}

async function loadActiveLiveProjects(
  organizationId: string,
  options?: { actorUserId?: string | null },
): Promise<{ context: ActiveTmsProviderContext; activeProjects: ExternalTmsProjectMetadata[] }> {
  const context = await loadActiveTmsProviderContext(organizationId, {
    actorUserId: options?.actorUserId,
  });
  const projects = await fetchLiveProjectsCached(context, options);
  const activeProjects = projects.filter((project) => project.isActive !== false);
  return { context, activeProjects };
}

export async function listTmsProviderLiveProjects(
  organizationId: string,
  options?: { actorUserId?: string | null },
): Promise<TmsProviderLiveProject[]> {
  const { context, activeProjects } = await loadActiveLiveProjects(organizationId, options);
  return activeProjects.map((project) => mapLiveProject(context.providerKind, project));
}

async function resolveLiveProjectMetadata(
  context: ActiveTmsProviderContext,
  externalProjectId: string,
  options?: { includeBranches?: boolean },
): Promise<ExternalTmsProjectMetadata | null> {
  if (context.providerKind === "crowdin") {
    const crowdinProjectId = Number(externalProjectId);
    if (!Number.isFinite(crowdinProjectId) || crowdinProjectId <= 0) {
      return null;
    }

    if (options?.includeBranches) {
      try {
        return await crowdinTmsProvider.fetchProjectDetailMetadata({
          projectId: crowdinProjectId,
          token: context.secretMaterial,
          baseUrl: context.credential.baseUrl ?? undefined,
        });
      } catch (error) {
        if (error instanceof Error && error.message === "crowdin_auth_invalid") {
          throw new TmsProviderLiveError(
            "crowdin_auth_invalid",
            "Crowdin credentials are invalid.",
          );
        }
        throw error;
      }
    }

    const client = new CrowdinApiClient({
      token: context.secretMaterial,
      baseUrl: context.credential.baseUrl ?? undefined,
    });

    try {
      const project = await client.getProject(crowdinProjectId);
      return mapCrowdinLiveProjectToMetadata(project);
    } catch (error) {
      if (error instanceof CrowdinApiError && error.status === 404) {
        return null;
      }
      rethrowProviderFetcherError(error);
    }
  }

  const projects = await fetchLiveProjectsCached(context);
  const activeProject = projects.find(
    (project) => project.externalProjectId === externalProjectId && project.isActive !== false,
  );
  if (activeProject) {
    return activeProject;
  }

  return projects.find((project) => project.externalProjectId === externalProjectId) ?? null;
}

export async function getTmsProviderLiveProject(
  organizationId: string,
  externalProjectId: string,
  options?: { actorUserId?: string | null },
): Promise<TmsProviderLiveProject | null> {
  const context = await loadActiveTmsProviderContext(organizationId, {
    actorUserId: options?.actorUserId,
  });
  const projectMetadata = await resolveLiveProjectMetadata(context, externalProjectId, {
    includeBranches: true,
  });
  if (!projectMetadata) {
    return null;
  }

  return mapLiveProject(context.providerKind, projectMetadata);
}

export async function listTmsProviderLiveFilesForProject(
  organizationId: string,
  externalProjectId: string,
  options?: {
    /** Cap returned files. Pass `null` to keep the full provider list (All Files CAT). */
    limit?: number | null;
    branch?: string | null;
    context?: ActiveTmsProviderContext;
    projects?: ExternalTmsProjectMetadata[];
    actorUserId?: string | null;
  },
): Promise<TmsProviderLiveFile[]> {
  const context =
    options?.context ??
    (await loadActiveTmsProviderContext(organizationId, { actorUserId: options?.actorUserId }));

  const projectMetadata =
    options?.projects?.find((project) => project.externalProjectId === externalProjectId) ??
    (await resolveLiveProjectMetadata(context, externalProjectId));
  if (!projectMetadata) {
    return [];
  }

  const fetcher = tmsProviderFileKeyFetchers[context.providerKind];
  if (!fetcher) {
    throw new TmsProviderLiveError(
      "provider_fetcher_unavailable",
      `Live file fetch is not available for ${context.providerKind}.`,
    );
  }

  const liveProviderProject = buildLiveProviderProject({
    organizationId: context.organizationId,
    credentialId: context.credential.id,
    providerKind: context.providerKind,
    externalProjectId: projectMetadata.externalProjectId,
    name: projectMetadata.name,
    sourceLocale: projectMetadata.sourceLocale ?? "en",
    targetLocales: projectMetadata.targetLocales ?? [],
    externalProjectUrl: projectMetadata.externalProjectUrl,
    isActive: projectMetadata.isActive,
  });

  let files;
  try {
    files = await fetcher({
      organizationId: context.organizationId,
      projectId: liveProviderProject.id,
      providerKind: context.providerKind,
      externalProjectId,
      credential: context.credential,
      project: liveProviderProject,
      secretMaterial: context.secretMaterial,
      branch: options?.branch ?? null,
    });
  } catch (error) {
    rethrowProviderFetcherError(error);
  }

  const mapped = files.map((file) =>
    mapLiveFile({
      providerKind: context.providerKind,
      externalProjectId,
      file,
      project: projectMetadata,
    }),
  );
  if (options?.limit === null) {
    return mapped;
  }

  return mapped.slice(0, options?.limit ?? 500);
}

/**
 * Per-file translation and approval progress for one target locale, keyed by
 * provider file id. Crowdin only; other providers return no rows.
 */
export async function listTmsProviderLiveFileProgress(
  organizationId: string,
  externalProjectId: string,
  options: { locale: string; actorUserId?: string | null },
): Promise<ProjectFileProgressRecord[]> {
  const context = await loadActiveTmsProviderContext(organizationId, {
    actorUserId: options.actorUserId,
  });
  const projectId = Number(externalProjectId);
  if (context.providerKind !== "crowdin" || !Number.isInteger(projectId) || projectId <= 0) {
    return [];
  }

  const client = new CrowdinApiClient({
    token: context.secretMaterial,
    baseUrl: context.credential.baseUrl ?? undefined,
  });
  try {
    const rows = await client.listLanguageFileProgress(projectId, options.locale);
    return rows.map((row) => ({
      externalResourceId: String(row.fileId),
      translationProgress: row.translationProgress,
      approvalProgress: row.approvalProgress,
      phrases: row.phrases,
      words: row.words,
    }));
  } catch (error) {
    // Progress only decorates the file tree; never fail the editor over it.
    logger.warn("tms_provider_live_crowdin_file_progress_failed", {
      organizationId: context.organizationId,
      externalProjectId,
      status: error instanceof CrowdinApiError ? error.status : null,
    });
    return [];
  }
}

/**
 * Provider file ids whose strings are all hidden. Crowdin only; other providers
 * have no hidden strings and return no rows.
 */
export async function listTmsProviderLiveHiddenFiles(
  organizationId: string,
  externalProjectId: string,
  options?: { actorUserId?: string | null },
): Promise<ProjectHiddenFileRecord[]> {
  const context = await loadActiveTmsProviderContext(organizationId, {
    actorUserId: options?.actorUserId,
  });
  const projectId = Number(externalProjectId);
  if (context.providerKind !== "crowdin" || !Number.isInteger(projectId) || projectId <= 0) {
    return [];
  }

  const client = new CrowdinApiClient({
    token: context.secretMaterial,
    baseUrl: context.credential.baseUrl ?? undefined,
  });
  try {
    const hiddenFileIds = await findCrowdinHiddenFileIds(client, projectId);
    return [...hiddenFileIds].map((fileId) => ({ externalResourceId: String(fileId) }));
  } catch (error) {
    // Hidden flags only decorate the file tree; never fail the editor over them.
    logger.warn("tms_provider_live_crowdin_hidden_files_failed", {
      organizationId: context.organizationId,
      externalProjectId,
      status: error instanceof CrowdinApiError ? error.status : null,
    });
    return [];
  }
}

export async function getTmsProviderLiveProjectLocaleReadiness(
  organizationId: string,
  externalProjectId: string,
  options?: { languageId?: string; actorUserId?: string | null },
): Promise<Record<string, unknown> | null> {
  const context = await loadActiveTmsProviderContext(organizationId, {
    actorUserId: options?.actorUserId,
  });

  if (context.providerKind === "lokalise") {
    if (!externalProjectId.trim()) {
      return null;
    }

    const client = new LokaliseApiClient({
      token: context.secretMaterial,
      baseUrl: context.credential.baseUrl ?? undefined,
    });

    try {
      return await lokaliseTmsProvider.loadProjectLocaleReadiness({
        client,
        projectId: externalProjectId,
        languageId: options?.languageId,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "lokalise_auth_invalid") {
        throw new TmsProviderLiveError(
          "lokalise_auth_invalid",
          "Lokalise credentials are invalid.",
        );
      }
      throw error;
    }
  }

  if (context.providerKind === "smartling") {
    if (!externalProjectId.trim()) {
      return null;
    }

    const credentials = parseSmartlingCredentials(context.secretMaterial);
    const client = new SmartlingApiClient({
      credentials,
      authBaseUrl: context.credential.baseUrl ?? undefined,
    });

    try {
      return await smartlingTmsProvider.loadProjectLocaleReadiness({
        client,
        projectId: externalProjectId,
        languageId: options?.languageId,
      });
    } catch (error) {
      if (error instanceof SmartlingApiError && error.status === 401) {
        throw new TmsProviderLiveError(
          "smartling_auth_invalid",
          "Smartling credentials are invalid.",
        );
      }
      throw error;
    }
  }

  if (context.providerKind === "phrase") {
    if (!externalProjectId.trim()) {
      return null;
    }

    const client = new PhraseApiClient({
      token: context.secretMaterial,
      region: context.credential.region,
      baseUrl: context.credential.baseUrl,
    });

    try {
      return await phraseTmsProvider.loadProjectLocaleReadiness({
        client,
        projectId: externalProjectId,
        languageId: options?.languageId,
      });
    } catch (error) {
      if (error instanceof PhraseApiError && error.status === 401) {
        throw new TmsProviderLiveError("phrase_auth_invalid", "Phrase credentials are invalid.");
      }
      if (error instanceof Error && error.message === "phrase_auth_invalid") {
        throw new TmsProviderLiveError("phrase_auth_invalid", "Phrase credentials are invalid.");
      }
      throw error;
    }
  }

  if (context.providerKind !== "crowdin") {
    return null;
  }

  const projectId = Number(externalProjectId);
  if (!Number.isFinite(projectId) || projectId <= 0) {
    return null;
  }

  const client = new CrowdinApiClient({
    token: context.secretMaterial,
    baseUrl: context.credential.baseUrl ?? undefined,
  });

  const languageIds = options?.languageId?.trim() ? [options.languageId.trim()] : undefined;

  try {
    const progress = await client.listProjectLanguageProgress(projectId, { languageIds });
    return crowdinTmsProvider.mapLanguageProgressToLocaleReadiness(progress);
  } catch (error) {
    if (error instanceof CrowdinApiError && error.status === 401) {
      throw new TmsProviderLiveError("crowdin_auth_invalid", "Crowdin credentials are invalid.");
    }
    throw error;
  }
}

export function parseTmsProviderProjectRouteId(
  value: string,
): EncodedProviderProjectId | { externalProjectId: string } {
  const encoded = parseProviderProjectId(value);
  if (encoded) {
    return encoded;
  }

  return { externalProjectId: value };
}
