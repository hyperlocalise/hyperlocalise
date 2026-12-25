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
import { CONTENT_SYNC_LOCALE_PLACEHOLDER } from "@/lib/agents/content-sync/content-sync-types";

export type SyncSchedule = "manual" | "hourly" | "daily";

/** The services a project syncs with. */
export type SyncProvider = "github" | "gitlab" | "bitbucket";

export function isSyncProvider(value: unknown): value is SyncProvider {
  return value === "github" || value === "gitlab" || value === "bitbucket";
}

/** Values every message about a sync may use; a message ignores the ones it does not name. */
export const SYNC_MESSAGE_VALUES = {
  example: `${CONTENT_SYNC_LOCALE_PLACEHOLDER}.json`,
  placeholder: CONTENT_SYNC_LOCALE_PLACEHOLDER,
};

/** The sync a project has, as it was saved. */
export type SavedSync = {
  schedule: SyncSchedule;
  nextRunAt: string | null;
  syncConfig: {
    provider: string;
    connectionId: string;
    resourceKey: string;
    providerFolder: string;
    projectFolder: string;
    branch?: string;
    pathTemplate?: string;
    gitlabConnectionId?: string;
    syncOnPush?: boolean;
    importExistingTranslations?: boolean;
    existingTranslationStatus?: string;
  } | null;
};

/** One run of a sync. */
export type SyncRun = {
  id: string;
  /** The service the run used, which may differ from the sync's current one. */
  provider: SyncProvider;
  trigger: "manual" | "scheduled" | "push";
  status: "running" | "succeeded" | "failed";
  pulled: { uploaded: number; skipped: number; failed: number; unmatched: number } | null;
  hiddenKeys: { path: string; keys: string[]; keyCount: number }[];
  /** Keys both the repository and the project changed; the project's text was kept. */
  clashes: { path: string; keys: string[]; keyCount: number }[];
  written: number | null;
  /** Source files sent back with source text edited in the project. */
  sourceWritten: number | null;
  /** Language files (pages) that wait until every segment is approved. */
  heldBack: number | null;
  /** Lists inside sent files that wait until every item is approved. */
  listsHeldBack: number | null;
  /** Language files two source files would both write; neither is sent. */
  conflicts: number | null;
  /** Source files a GitLab sync can't write back, or whose repository copy couldn't be read. */
  notSent: number | null;
  /** Why a GitLab run sent nothing: GitLab refused the write. */
  pushError: { code: string; message: string } | null;
  pullRequestUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string;
};

/** A project's sync and its latest runs, newest first. */
export type ContentSync = { sync: SavedSync | null; runs: SyncRun[] };

/** What the connected services offer to sync with. */
export type SyncConnections = {
  connections: {
    provider: string;
    connectionId: string;
    resourceKey: string;
    branch?: string | null;
    /** False when the connection can't even read the repository. */
    canRead?: boolean | null;
    canSend?: boolean | null;
  }[];
  gitlab: {
    connected: boolean;
    available: boolean;
    /** The connection the listed projects belong to. */
    connectionId: string | null;
    tokenCanSend: boolean | null;
  };
  gitlabConnections: { id: string; name: string; serverUrl: string; isDefault: boolean }[];
  bitbucket: { connected: boolean; needsReconnect: boolean; available: boolean };
};

/** What the form of a sync holds. */
export type SyncDraft = {
  provider: SyncProvider;
  connectionId: string;
  resourceKey: string;
  providerFolder: string;
  projectFolder: string;
  /** GitLab and Bitbucket only; empty reads the default branch. */
  branch: string;
  /** GitLab and Bitbucket only. */
  pathTemplate: string;
  /** GitLab only: the workspace connection to run with; empty means the default one. */
  gitlabConnectionId: string;
  /** Bitbucket only: run whenever the branch is pushed to. */
  syncOnPush: boolean;
  importExistingTranslations: boolean;
  approveExistingTranslations: boolean;
  schedule: SyncSchedule;
};

// A new sync is a GitLab one: GitHub syncs are set up in Integrations for now.
const EMPTY_DRAFT: SyncDraft = {
  provider: "gitlab",
  connectionId: "",
  resourceKey: "",
  providerFolder: "",
  projectFolder: "",
  branch: "",
  pathTemplate: "",
  gitlabConnectionId: "",
  syncOnPush: false,
  importExistingTranslations: false,
  approveExistingTranslations: false,
  schedule: "manual",
};

/** The saved sync as the form shows it, or null when there is none. */
export function savedSyncDraft(saved: SavedSync | null): SyncDraft | null {
  return saved?.syncConfig
    ? {
        provider: isSyncProvider(saved.syncConfig.provider) ? saved.syncConfig.provider : "github",
        connectionId: saved.syncConfig.connectionId,
        resourceKey: saved.syncConfig.resourceKey,
        providerFolder: saved.syncConfig.providerFolder,
        projectFolder: saved.syncConfig.projectFolder,
        branch: saved.syncConfig.branch ?? "",
        pathTemplate: saved.syncConfig.pathTemplate ?? "",
        gitlabConnectionId: saved.syncConfig.gitlabConnectionId ?? "",
        syncOnPush: saved.syncConfig.syncOnPush === true,
        importExistingTranslations: saved.syncConfig.importExistingTranslations === true,
        approveExistingTranslations: saved.syncConfig.existingTranslationStatus === "approved",
        schedule: saved.schedule,
      }
    : null;
}

/** What the form shows before people change anything. */
export function initialSyncDraft(saved: SavedSync | null): SyncDraft {
  return savedSyncDraft(saved) ?? EMPTY_DRAFT;
}
