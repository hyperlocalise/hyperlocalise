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
import {
  isServiceSyncProvider,
  normalizeContentSyncConfig,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";

import type { ProjectContentSyncRow, ProjectContentSyncRunRow } from "./project-content-sync";
import { syncCause } from "./sync-cause";

/** Enough to say which keys went, without sending a whole repository's report per run. */
const HIDDEN_KEY_FILE_LIMIT = 20;
const HIDDEN_KEY_LIMIT = 20;

export function serializeSync(sync: ProjectContentSyncRow) {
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

export type SyncProvider = "github" | "gitlab" | "bitbucket" | "contentful" | ServiceSyncProvider;

function isSyncProvider(value: unknown): value is SyncProvider {
  return (
    value === "github" ||
    value === "gitlab" ||
    value === "bitbucket" ||
    value === "contentful" ||
    isServiceSyncProvider(value)
  );
}

export function syncProvider(sync: { syncConfig: Record<string, unknown> } | null): SyncProvider {
  const provider = sync?.syncConfig.provider;
  return isSyncProvider(provider) ? provider : "github";
}

/** The saved GitLab project, so the connections list can include it even past the listing's cap. */
export function savedGitLabProject(sync: { syncConfig: Record<string, unknown> } | null) {
  const { provider, resourceKey, connectionId } = sync?.syncConfig ?? {};
  return provider === "gitlab" &&
    typeof resourceKey === "string" &&
    typeof connectionId === "string"
    ? { connectionId, resourceKey }
    : undefined;
}

/** The saved Bitbucket repository, so the list can include it even past the listing's cap. */
export function savedBitbucketRepository(sync: { syncConfig: Record<string, unknown> } | null) {
  const { provider, resourceKey, connectionId } = sync?.syncConfig ?? {};
  return provider === "bitbucket" &&
    typeof resourceKey === "string" &&
    typeof connectionId === "string"
    ? { connectionId, resourceKey }
    : undefined;
}

export function serializeRun(run: ProjectContentSyncRunRow, syncProvider: SyncProvider) {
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

export type SerializedSync = ReturnType<typeof serializeSync>;
export type SerializedSyncRun = ReturnType<typeof serializeRun>;
