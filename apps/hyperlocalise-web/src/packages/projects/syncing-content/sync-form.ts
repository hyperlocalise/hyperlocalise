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
  CONTENT_SYNC_MAX_ITEMS,
  defaultContentSyncProjectFolder,
  isSameSyncItem,
  isServiceSyncProvider,
  SERVICE_SYNC_PROVIDERS,
  SERVICE_SYNC_SETUP,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";

import {
  chosenContainer,
  initialSyncDraft,
  savedSyncDraft,
  SYNC_PROVIDERS,
  type SavedSync,
  type SyncConnections,
  type SyncContainer,
  type SyncContentLoad,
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

type RequiredField =
  | "repository"
  | "providerFolder"
  | "pathTemplate"
  | "projectFolder"
  | "contentTypes"
  | "container"
  | "items";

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

const sameText = (a: string, b: string) => a.trim() === b.trim();

/** The options of a sync, one for each row of its form, and whether two drafts have it the same. */
const SAME_OPTION = {
  provider: (a, b) => a.provider === b.provider,
  gitlabConnection: (a, b) => a.gitlabConnectionId === b.gitlabConnectionId,
  repository: (a, b) => a.connectionId === b.connectionId,
  branch: (a, b) => sameText(a.branch, b.branch),
  commitMessage: (a, b) => sameText(a.commitMessage, b.commitMessage),
  container: (a, b) => a.container?.id === b.container?.id,
  items: (a, b) =>
    a.items.length === b.items.length &&
    a.items.every((item) => b.items.some((other) => isSameSyncItem(other, item))),
  contentTypes: (a, b) =>
    a.contentTypeIds.length === b.contentTypeIds.length &&
    a.contentTypeIds.every((id) => b.contentTypeIds.includes(id)),
  includeDrafts: (a, b) => a.includeDrafts === b.includeDrafts,
  publishTranslations: (a, b) => a.publishTranslations === b.publishTranslations,
  includeSubpages: (a, b) => a.includeSubpages === b.includeSubpages,
  providerFolder: (a, b) => sameText(a.providerFolder, b.providerFolder),
  pathTemplate: (a, b) => sameText(a.pathTemplate, b.pathTemplate),
  projectFolder: (a, b) => sameText(a.projectFolder, b.projectFolder),
  existingTranslations: (a, b) =>
    a.importExistingTranslations === b.importExistingTranslations &&
    a.approveExistingTranslations === b.approveExistingTranslations,
  schedule: (a, b) => a.schedule === b.schedule,
  syncOnPush: (a, b) => a.syncOnPush === b.syncOnPush,
} satisfies Record<string, (a: SyncDraft, b: SyncDraft) => boolean>;

export type SyncOption = keyof typeof SAME_OPTION;

const SYNC_OPTIONS = Object.keys(SAME_OPTION) as SyncOption[];

/** What another service can't keep from the one before. */
const EMPTIED_WITH_SERVICE = {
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
} satisfies Partial<SyncDraft>;

/** The connection of a service that people connect with an account of their own. */
const OWN_ACCOUNT = "own";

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
  content,
  canManage,
  startWith = SYNC_PROVIDERS,
  onDraftChange,
}: {
  saved: SavedSync | null;
  /** What people changed and did not save, or null. */
  draft: SyncDraft | null;
  connections: SyncConnectionsLoad;
  content: SyncContentLoad;
  canManage: boolean;
  /** A new sync starts with the first of these that is set up. */
  startWith?: readonly SyncProvider[];
  onDraftChange: (draft: SyncDraft) => void;
}) {
  const savedDraft = savedSyncDraft(saved);
  const isListed = connections.isLoaded && !connections.isPrevious;
  // A service that isn't available can't be chosen, unless the sync already uses it.
  const { services } = connections.data ?? {};
  const isAvailable = {
    github:
      !isListed ||
      Boolean(connections.data?.connections.some(({ provider }) => provider === "github")),
    gitlab: !isListed || Boolean(connections.data?.gitlab.connected),
    bitbucket: !isListed || Boolean(connections.data?.bitbucket.connected),
    contentful: !isListed || Boolean(connections.data?.contentful.connections.length),
    ...(Object.fromEntries(
      SERVICE_SYNC_PROVIDERS.map((service) => [
        service,
        !isListed || (services ? services[service].status !== "not_connected" : false),
      ]),
    ) as Record<ServiceSyncProvider, boolean>),
  } satisfies Record<SyncProvider, boolean>;
  const contentfulConnections = connections.data?.contentful.connections ?? [];
  /**
   * What a service starts with: Contentful and the services connected for the workspace with their
   * first connection, a service that people connect themselves with their own account, a repository
   * with none.
   */
  const startOf = (provider: SyncProvider) => {
    if (isServiceSyncProvider(provider)) {
      const [first] = services?.[provider].connections ?? [];
      return {
        provider,
        connectionId:
          SERVICE_SYNC_SETUP[provider].account === "workspace" ? (first?.id ?? "") : OWN_ACCOUNT,
        // The server names the sync after what is chosen, and decides where its files go.
        resourceKey: first?.name ?? provider,
        projectFolder: provider,
      };
    }
    const [connection] = provider === "contentful" ? contentfulConnections : [];
    return {
      provider,
      connectionId: connection?.id ?? "",
      resourceKey: connection?.name ?? "",
      projectFolder: connection
        ? defaultContentSyncProjectFolder({ provider, resourceKey: connection.name })
        : "",
    };
  };
  const base = savedDraft ?? {
    ...initialSyncDraft(null),
    ...startOf(startWith.find((provider) => isAvailable[provider]) ?? "github"),
  };
  const current = draft ?? base;
  const values = isServiceSyncProvider(current.provider)
    ? { ...current, container: chosenContainer(current, content.containers) }
    : current;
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
  const isContentful = values.provider === "contentful";
  const service = isServiceSyncProvider(values.provider) ? values.provider : null;
  const setup = service ? SERVICE_SYNC_SETUP[service] : null;
  const serviceConnections = service ? (services?.[service].connections ?? []) : [];
  // The content types shown are only ever the chosen connection's. Undefined while they load.
  const contentTypes =
    connections.data?.contentful.connectionId === values.connectionId
      ? connections.data.contentful.contentTypes
      : undefined;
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
  const hasTooManyItems = values.items.length > CONTENT_SYNC_MAX_ITEMS;
  const missing = new Set<RequiredField>();
  if (!values.connectionId) missing.add("repository");
  if (service) {
    if (setup?.hasContainer && !values.container) missing.add("container");
    if (setup?.needsItems && values.items.length === 0) missing.add("items");
  } else if (isContentful) {
    if (values.contentTypeIds.length === 0) missing.add("contentTypes");
  } else {
    if (!values.providerFolder.trim()) missing.add("providerFolder");
    if (!values.pathTemplate.trim()) missing.add("pathTemplate");
  }
  if (!values.projectFolder.trim()) missing.add("projectFolder");

  // Another service brings its own start, which is one change and not one for each option.
  const hasOtherService = values.provider !== base.provider;
  const unchanged: SyncDraft = hasOtherService
    ? { ...base, ...startOf(values.provider), ...EMPTIED_WITH_SERVICE, provider: base.provider }
    : base;
  const changed = new Set<SyncOption>(
    draft === null
      ? []
      : SYNC_OPTIONS.filter(
          (option) =>
            !SAME_OPTION[option](draft, unchanged) &&
            !(
              option === "projectFolder" &&
              hasOtherService &&
              sameText(draft.projectFolder, base.projectFolder)
            ),
        ),
  );

  const update = (patch: Partial<SyncDraft>) => onDraftChange({ ...values, ...patch });

  return {
    values,
    isAvailable,
    saved,
    canManage,
    /** The options that differ from what is saved, or from what a new sync starts with. */
    changed,
    isDirty: changed.size > 0,
    missing,
    isComplete:
      missing.size === 0 &&
      !hasTooManyItems &&
      !isPathTemplateInvalid &&
      !isProviderFolderUnsafe &&
      !isProjectFolderUnsafe,
    hasTooManyItems,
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
    isContentful,
    /** The connected service chosen, or null for a repository or Contentful. */
    service,
    serviceConnections,
    serviceStatus: service && isListed ? (services?.[service].status ?? null) : null,
    account: connections.data?.account ?? null,
    content,
    contentfulConnections,
    contentTypes,
    repositories,
    repository:
      repositories.find(({ connectionId }) => connectionId === values.connectionId) ?? null,
    /** The chosen repository or Contentful connection is not among those the service lists. */
    isRepositoryMissing:
      canManage &&
      isListed &&
      isProviderListed &&
      !isGitLabConnectionRemoved &&
      Boolean(values.connectionId) &&
      !(service
        ? serviceConnections.length === 0
          ? setup?.account === "own"
          : serviceConnections.some(({ id }) => id === values.connectionId)
        : isContentful
          ? contentfulConnections.some(({ id }) => id === values.connectionId)
          : repositories.some(({ connectionId }) => connectionId === values.connectionId)),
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
      const start = startOf(provider);
      update({
        ...start,
        ...EMPTIED_WITH_SERVICE,
        // A connected service has a folder of its own.
        projectFolder:
          !service && !isServiceSyncProvider(provider) && hasOwnProjectFolder(values)
            ? values.projectFolder
            : start.projectFolder,
      });
    },
    /** Another container has other content. */
    chooseContainer: ({ id, title }: SyncContainer) =>
      update({ container: { id, title }, items: id === values.container?.id ? values.items : [] }),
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
    /** Chooses a repository, or a connection, whose content is its own. */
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
        contentTypeIds: connectionId === values.connectionId ? values.contentTypeIds : [],
        items: connectionId === values.connectionId ? values.items : [],
        // Follow the repository while the folder is still the previous repository's default.
        projectFolder:
          service || hasOwnProjectFolder(values)
            ? values.projectFolder
            : defaultContentSyncProjectFolder({ provider: values.provider, resourceKey }),
      });
    },
  };
}

export type SyncForm = ReturnType<typeof syncForm>;
