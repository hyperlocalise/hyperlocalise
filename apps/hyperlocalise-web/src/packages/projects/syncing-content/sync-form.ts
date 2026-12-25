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
  isSafeContentSyncFolder,
  normalizeContentSyncFolder,
} from "@/lib/agents/content-sync/content-sync-paths";
import {
  CONTENT_SYNC_LOCALE_PLACEHOLDER,
  defaultContentSyncProjectFolder,
} from "@/lib/agents/content-sync/content-sync-types";

import {
  initialSyncDraft,
  savedSyncDraft,
  SYNC_PROVIDERS,
  type SavedSync,
  type SyncConnections,
  type SyncDraft,
  type SyncProvider,
} from "./content-sync";

/** What the app loaded about the services that can be synced with. */
export type SyncConnectionsLoad = {
  data: SyncConnections | undefined;
  isLoaded: boolean;
  /** The data belongs to the GitLab connection chosen before, while the new one's loads. */
  isPrevious: boolean;
  isError: boolean;
};

type RequiredField = "repository" | "providerFolder" | "pathTemplate" | "projectFolder";

const UNSAFE_FOLDER_CHARACTERS = /[\\:*?"<>|]/;

/** Whether the server would refuse this folder; an empty folder is only "not filled in". */
function folderIsUnsafe(folder: string) {
  const trimmed = folder.trim();
  if (!trimmed) {
    return false;
  }
  return (
    UNSAFE_FOLDER_CHARACTERS.test(trimmed) ||
    trimmed.length > 512 ||
    !normalizeContentSyncFolder(trimmed) ||
    !isSafeContentSyncFolder(trimmed)
  );
}

function draftsEqual(a: SyncDraft, b: SyncDraft) {
  return (
    a.provider === b.provider &&
    a.connectionId === b.connectionId &&
    a.gitlabConnectionId === b.gitlabConnectionId &&
    a.syncOnPush === b.syncOnPush &&
    a.importExistingTranslations === b.importExistingTranslations &&
    a.approveExistingTranslations === b.approveExistingTranslations &&
    a.branch.trim() === b.branch.trim() &&
    a.pathTemplate.trim() === b.pathTemplate.trim() &&
    a.providerFolder.trim() === b.providerFolder.trim() &&
    a.projectFolder.trim() === b.projectFolder.trim() &&
    a.schedule === b.schedule
  );
}

/** Whether the project folder was typed, rather than the previous repository's default. */
function hasOwnProjectFolder(values: SyncDraft) {
  const folder = values.projectFolder.trim();
  return (
    folder.length > 0 &&
    !(
      values.resourceKey &&
      folder ===
        defaultContentSyncProjectFolder({
          provider: values.provider,
          resourceKey: values.resourceKey,
        })
    )
  );
}

/**
 * What the form of a sync shows and what its choices change, for a new sync and a saved one. Holds
 * nothing itself, because the app keeps the draft.
 */
export function syncForm({
  saved,
  draft,
  connections,
  canManage,
  onDraftChange,
}: {
  saved: SavedSync | null;
  /** What people changed and did not save, or null. */
  draft: SyncDraft | null;
  connections: SyncConnectionsLoad;
  canManage: boolean;
  onDraftChange: (draft: SyncDraft) => void;
}) {
  const savedDraft = savedSyncDraft(saved);
  const isListed = connections.isLoaded && !connections.isPrevious;
  // A service that isn't available can't be chosen, unless the sync already uses it.
  const isAvailable: Record<SyncProvider, boolean> = {
    github:
      !isListed ||
      Boolean(connections.data?.connections.some(({ provider }) => provider === "github")),
    gitlab: !isListed || Boolean(connections.data?.gitlab.connected),
    bitbucket: !isListed || Boolean(connections.data?.bitbucket.connected),
  };
  // A new sync starts with the first service that is set up.
  const base = savedDraft ?? {
    ...initialSyncDraft(null),
    provider: SYNC_PROVIDERS.find((provider) => isAvailable[provider]) ?? "github",
  };
  const values = draft ?? base;
  // The projects shown are only ever the chosen connection's; the connections list is the same
  // whichever connection answered.
  const fresh = connections.isPrevious ? undefined : connections.data;
  const gitlab = fresh?.gitlab ?? {
    connected: false,
    available: false,
    connectionId: null,
    tokenCanSend: null,
  };
  const bitbucket = fresh?.bitbucket ?? {
    connected: false,
    needsReconnect: false,
    available: false,
  };
  const gitlabConnections = connections.data?.gitlabConnections ?? [];
  // The connection the listed projects belong to. A draft without one uses the default.
  const gitlabConnectionId = values.gitlabConnectionId || gitlab.connectionId || "";
  // A sync whose connection was removed still names it, so the picker can say so.
  const isGitLabConnectionRemoved =
    values.provider === "gitlab" &&
    connections.isLoaded &&
    Boolean(values.gitlabConnectionId) &&
    !gitlabConnections.some(({ id }) => id === values.gitlabConnectionId);
  const repositories = (fresh?.connections ?? []).filter(
    ({ provider }) => provider === values.provider,
  );
  // A list can be missing because the service is down, which says nothing about the repository.
  const isProviderListed =
    values.provider === "gitlab"
      ? gitlab.available
      : values.provider === "bitbucket"
        ? bitbucket.available
        : true;
  const isPathTemplateInvalid =
    values.pathTemplate.trim().length > 0 &&
    !values.pathTemplate.includes(CONTENT_SYNC_LOCALE_PLACEHOLDER);
  const isProviderFolderUnsafe = folderIsUnsafe(values.providerFolder);
  const isProjectFolderUnsafe = folderIsUnsafe(values.projectFolder);
  const missing = new Set<RequiredField>();
  if (!values.connectionId) missing.add("repository");
  if (!values.providerFolder.trim()) missing.add("providerFolder");
  if (!values.pathTemplate.trim()) missing.add("pathTemplate");
  if (!values.projectFolder.trim()) missing.add("projectFolder");

  const update = (patch: Partial<SyncDraft>) => onDraftChange({ ...values, ...patch });

  return {
    values,
    saved,
    canManage,
    isDirty: draft !== null && !draftsEqual(draft, base),
    missing,
    isComplete:
      missing.size === 0 &&
      !isPathTemplateInvalid &&
      !isProviderFolderUnsafe &&
      !isProjectFolderUnsafe,
    isPathTemplateInvalid,
    isProviderFolderUnsafe,
    isProjectFolderUnsafe,
    isListed,
    connectionsFailed: connections.isError,
    gitlab,
    bitbucket,
    gitlabConnections,
    gitlabConnectionId,
    isGitLabConnectionRemoved,
    repositories,
    repository:
      repositories.find(({ connectionId }) => connectionId === values.connectionId) ?? null,
    /** The chosen repository is not among those the service lists. */
    isRepositoryMissing:
      canManage &&
      isListed &&
      isProviderListed &&
      !isGitLabConnectionRemoved &&
      Boolean(values.connectionId) &&
      !repositories.some(({ connectionId }) => connectionId === values.connectionId),
    /** Nothing is connected that a new sync could use. */
    hasNoService: !saved && SYNC_PROVIDERS.every((provider) => !isAvailable[provider]),
    unavailableProviders: SYNC_PROVIDERS.filter(
      (provider) =>
        !isAvailable[provider] && provider !== values.provider && provider !== savedDraft?.provider,
    ),
    update,
    chooseProvider: (provider: SyncProvider) => {
      if (provider === values.provider) {
        return;
      }
      update({
        provider,
        connectionId: "",
        resourceKey: "",
        gitlabConnectionId: "",
        syncOnPush: false,
        importExistingTranslations: false,
        approveExistingTranslations: false,
        projectFolder: hasOwnProjectFolder(values) ? values.projectFolder : "",
      });
    },
    /** Another connection lists other projects, so the chosen one no longer applies. */
    chooseGitLabConnection: (id: string) => {
      if (id === gitlabConnectionId) {
        return;
      }
      update({
        gitlabConnectionId: id,
        connectionId: "",
        resourceKey: "",
        projectFolder: hasOwnProjectFolder(values) ? values.projectFolder : "",
      });
    },
    chooseRepository: ({
      connectionId,
      resourceKey,
    }: {
      connectionId: string;
      resourceKey: string;
    }) => {
      update({
        connectionId,
        resourceKey,
        // Follow the repository while the folder is still the previous repository's default.
        projectFolder: hasOwnProjectFolder(values)
          ? values.projectFolder
          : defaultContentSyncProjectFolder({ provider: values.provider, resourceKey }),
      });
    },
  };
}

export type SyncForm = ReturnType<typeof syncForm>;
