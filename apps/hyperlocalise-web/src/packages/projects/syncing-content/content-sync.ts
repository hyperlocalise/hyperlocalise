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
  CONTENT_SYNC_LOCALE_PLACEHOLDER,
  SERVICE_SYNC_PROVIDERS,
  type ContentSyncConfig,
  type ContentSyncItem,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";

import type { SyncCause } from "@/packages/projects/tracking-syncs/content-source";

export type SyncSchedule = "manual" | "hourly" | "daily";

/** The services a project syncs with. */
export type SyncProvider = "github" | "gitlab" | "bitbucket" | "contentful" | ServiceSyncProvider;

export const SYNC_PROVIDERS = [
  "github",
  "gitlab",
  "bitbucket",
  "contentful",
  ...SERVICE_SYNC_PROVIDERS,
] as const satisfies readonly SyncProvider[];

export function isSyncProvider(value: unknown): value is SyncProvider {
  return SYNC_PROVIDERS.some((provider) => provider === value);
}

/** Values every message about a sync may use; a message ignores the ones it does not name. */
export const SYNC_MESSAGE_VALUES = {
  example: `${CONTENT_SYNC_LOCALE_PLACEHOLDER}.json`,
  placeholder: CONTENT_SYNC_LOCALE_PLACEHOLDER,
};

/** What holds the content of a service: a Help Center in Intercom, a dataset in Sanity. */
export type SyncContainer = NonNullable<ContentSyncConfig["container"]>;

/** A sync of a project, as it was saved. */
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
    commitMessage?: string;
    contentTypeIds?: string[];
    container?: SyncContainer;
    items?: ContentSyncItem[];
    includeDrafts?: boolean;
    publishTranslations?: boolean;
    includeSubpages?: boolean;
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
  pulled: {
    uploaded: number;
    skipped: number;
    failed: number;
    unmatched: number;
    remaining: number;
    /** Drafts, text in another language, and files that can't be translated. */
    leftOut: number;
    /** The service has more than one run could read. The next one goes on. */
    limited: boolean;
  } | null;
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
  /** Translations the service refused. The next run tries again. */
  sendFailed: number | null;
  /** Translations left alone because someone changed them in the service. */
  kept: number | null;
  /** Entries whose translations wait for the next run. */
  notReached: number | null;
  /** Languages of the project that the service has no place for. */
  missingLocales: string[];
  /** Source files a GitLab sync can't write back, or whose repository copy couldn't be read. */
  notSent: number | null;
  /** Why a GitLab run sent nothing: GitLab refused the write. */
  pushError: { code: string; message: string } | null;
  pullRequestUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  /** What the error stands for in a word or two, where that is known. */
  cause: SyncCause | null;
  startedAt: string;
};

/** A sync of a project and its latest runs, newest first. */
export type ContentSync = {
  sync: SavedSync | null;
  runs: SyncRun[];
  /** When content last came in, which may be before the oldest of `runs`. */
  lastSyncedAt: string | null;
};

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
  contentful: {
    connections: { id: string; name: string; spaceId: string; environmentId: string }[];
    /** The connection the content types belong to. */
    connectionId: string | null;
    /** Null when Contentful couldn't be read. */
    contentTypes: { id: string; name: string }[] | null;
  };
  services: Record<
    ServiceSyncProvider,
    {
      /** `unknown` when the service's connection couldn't be checked. */
      status: "connected" | "needs_reconnect" | "not_connected" | "unknown";
      /** Empty for a service that people connect with an account of their own. */
      connections: { id: string; name: string; detail: string }[];
    }
  >;
  /** Whose account the saved sync runs with. Null for a new sync and for a shared connection. */
  account: { name: string | null; isOwn: boolean } | null;
};

/** Something a connected service offers to bring in, such as a page. */
export type SyncContentItem = ContentSyncItem & {
  /** Where it is in the service, such as the category of a section. */
  place?: string;
  /** Tells two with the same name apart, such as a folder's path. */
  description?: string;
  /** What was typed to find it, where that isn't in its name, such as a link. */
  query?: string;
  /** An emoji. */
  emoji?: string | null;
};

/** What the chosen service offers. The app loads it for the service and the connection chosen. */
export type SyncContentLoad = {
  /** For a service that has containers: which ones, with the heading to list each under. */
  containers?: (SyncContainer & { name?: string; place?: string })[];
  items: SyncContentItem[];
  isLoading: boolean;
  isError: boolean;
  /** For a service that answers only a part at a time: loads what matches. */
  onSearchChange?: (search: string) => void;
};

/** What the form of a sync holds. */
export type SyncDraft = {
  provider: SyncProvider;
  connectionId: string;
  resourceKey: string;
  providerFolder: string;
  projectFolder: string;
  /** Empty reads the default branch. */
  branch: string;
  pathTemplate: string;
  /** Repositories only. Empty uses ours. */
  commitMessage: string;
  /** Contentful only: what to bring in. */
  contentTypeIds: string[];
  /** Services with containers only: the one chosen. */
  container: SyncContainer | null;
  /** Connected services only: what to bring in. */
  items: ContentSyncItem[];
  /** Only for the services that have these choices. */
  includeDrafts: boolean;
  publishTranslations: boolean;
  includeSubpages: boolean;
  /** GitLab only: the workspace connection to run with; empty means the default one. */
  gitlabConnectionId: string;
  /** Run whenever the branch is pushed to. */
  syncOnPush: boolean;
  importExistingTranslations: boolean;
  approveExistingTranslations: boolean;
  schedule: SyncSchedule;
};

const EMPTY_DRAFT: SyncDraft = {
  provider: "github",
  connectionId: "",
  resourceKey: "",
  providerFolder: "",
  projectFolder: "",
  branch: "",
  pathTemplate: "",
  commitMessage: "",
  contentTypeIds: [],
  container: null,
  items: [],
  includeDrafts: false,
  publishTranslations: false,
  includeSubpages: false,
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
        commitMessage: saved.syncConfig.commitMessage ?? "",
        contentTypeIds: saved.syncConfig.contentTypeIds ?? [],
        container: saved.syncConfig.container ?? null,
        items: saved.syncConfig.items ?? [],
        includeDrafts: saved.syncConfig.includeDrafts === true,
        publishTranslations: saved.syncConfig.publishTranslations === true,
        includeSubpages: saved.syncConfig.includeSubpages === true,
        gitlabConnectionId: saved.syncConfig.gitlabConnectionId ?? "",
        syncOnPush: saved.syncConfig.syncOnPush === true,
        importExistingTranslations: saved.syncConfig.importExistingTranslations === true,
        approveExistingTranslations: saved.syncConfig.existingTranslationStatus === "approved",
        schedule: saved.schedule,
      }
    : null;
}

/** The container a draft uses. Where there is only one, nobody has to choose it. */
export function chosenContainer(
  draft: Pick<SyncDraft, "container">,
  containers: SyncContentLoad["containers"] = [],
): SyncContainer | null {
  const [only] = containers;
  return (
    draft.container ?? (only && containers.length === 1 ? { id: only.id, title: only.title } : null)
  );
}

/** What the form shows before people change anything. */
export function initialSyncDraft(saved: SavedSync | null): SyncDraft {
  return savedSyncDraft(saved) ?? EMPTY_DRAFT;
}
