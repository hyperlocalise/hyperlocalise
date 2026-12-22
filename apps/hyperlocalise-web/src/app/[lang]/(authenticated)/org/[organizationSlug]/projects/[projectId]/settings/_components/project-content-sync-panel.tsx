"use client";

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
import { ArrowsClockwiseIcon, FloppyDiskIcon, TrashIcon } from "@phosphor-icons/react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, Fragment, useEffect, useRef, useState } from "react";
import { FormattedMessage, type IntlShape, type MessageDescriptor, useIntl } from "react-intl";
import { toast } from "sonner";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text, TypographyP } from "@/components/ui/typography";
import {
  isSafeContentSyncFolder,
  normalizeContentSyncFolder,
} from "@/lib/agents/content-sync/content-sync-paths";
import {
  CONTENT_SYNC_LOCALE_PLACEHOLDER,
  defaultContentSyncProjectFolder,
} from "@/lib/agents/content-sync/content-sync-types";
import { apiClient } from "@/lib/api-client-instance";
import { sanitizeExternalUrl } from "@/lib/security/safe-external-url";
import { List, ListItem } from "@/components/ui/list";

import { projectContentSyncPanelMessages as messages } from "./project-content-sync-panel.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

const RUNNING_POLL_MS = 5000;
// Picks up runs the schedule starts while the page is open.
const SCHEDULED_POLL_MS = 60_000;

type SyncSchedule = "manual" | "hourly" | "daily";

type SyncProvider = "github" | "gitlab" | "bitbucket";

// Brand names, not translated.
const PROVIDERS: { value: SyncProvider; label: string }[] = [
  { value: "github", label: "GitHub" },
  { value: "gitlab", label: "GitLab" },
  { value: "bitbucket", label: "Bitbucket" },
];

/** What the service picker says about a service that can't be chosen. */
const UNAVAILABLE_PROVIDER_TEXT = {
  github: { label: messages.providerNotAvailable, hint: messages.githubInIntegrations },
  gitlab: { label: messages.providerNotSetUp, hint: messages.noGitLabConnection },
  bitbucket: { label: messages.providerNotSetUp, hint: messages.noBitbucketConnection },
} satisfies Record<SyncProvider, unknown>;

const PATH_TEMPLATE_EXAMPLE = `${CONTENT_SYNC_LOCALE_PLACEHOLDER}.json`;

/** Values every panel message may use; a message ignores the ones it does not name. */
const MESSAGE_VALUES = {
  example: PATH_TEMPLATE_EXAMPLE,
  placeholder: CONTENT_SYNC_LOCALE_PLACEHOLDER,
};

type SyncDraft = {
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

const scheduleMessages = {
  manual: messages.scheduleManual,
  hourly: messages.scheduleHourly,
  daily: messages.scheduleDaily,
} as const satisfies Record<SyncSchedule, typeof messages.scheduleManual>;

const SCHEDULES: SyncSchedule[] = ["manual", "hourly", "daily"];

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

type PanelMessage = typeof messages.saveError;

/** Messages for the error codes a save or Sync now can answer with. */
const requestErrorMessages: Record<string, PanelMessage> = {
  invalid_content_sync_payload: messages.errorFolderUnsafe,
  content_sync_config_required: messages.errorFieldsRequired,
  content_sync_provider_folder_required: messages.errorFieldsRequired,
  content_sync_folder_invalid: messages.errorFolderUnsafe,
  content_sync_connection_required: messages.errorRepositoryNotEnabled,
  content_sync_github_in_integrations: messages.githubInIntegrations,
  content_sync_automation_overlap: messages.errorAutomationOverlap,
  content_sync_in_progress: messages.syncInProgress,
  content_sync_not_found: messages.errorSyncRemoved,
  content_sync_path_template_required: messages.errorPathTemplateRequired,
  content_sync_path_template_invalid: messages.errorPathTemplateInvalid,
  content_sync_gitlab_not_connected: messages.errorGitLabNotConnected,
  content_sync_gitlab_token_unreadable: messages.errorGitLabTokenUnreadable,
  content_sync_gitlab_project_not_found: messages.errorGitLabProjectNotFound,
  content_sync_gitlab_unavailable: messages.errorGitLabUnavailable,
  content_sync_gitlab_connection_removed: messages.errorGitLabConnectionRemoved,
  content_sync_gitlab_access_too_low: messages.errorGitLabAccessTooLow,
  content_sync_bitbucket_not_connected: messages.errorBitbucketNotConnected,
  content_sync_bitbucket_needs_reconnect: messages.bitbucketNeedsReconnect,
  content_sync_bitbucket_repository_not_found: messages.errorBitbucketRepositoryNotFound,
  content_sync_bitbucket_unavailable: messages.errorBitbucketUnavailable,
  content_sync_bitbucket_webhook_failed: messages.errorBitbucketWebhookFailed,
};

/** Messages for the error codes a finished run records; others show the stored text. */
const runErrorMessages: Record<string, PanelMessage> = {
  content_sync_path_template_required: messages.errorPathTemplateRequired,
  content_sync_folder_invalid: messages.runFolderMissing,
  content_sync_stale: messages.runStale,
  content_sync_failed: messages.runUnexpected,
  content_sync_enqueue_failed: messages.runUnexpected,
};

/** GitLab runs store their own reason for a connection problem, so only GitHub's is replaced. */
const githubRunErrorMessages: Record<string, PanelMessage> = {
  content_sync_connection_required: messages.errorRepositoryNotEnabled,
  // A GitLab run names the file and what to do; GitHub's message is generic.
  content_sync_pull_failed: messages.runPullFailed,
};

async function readApiError(response: Response, fallback: string, intl: IntlShape) {
  const body: unknown = await response.json().catch(() => null);
  if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
    const known = requestErrorMessages[body.error];
    if (known) {
      return intl.formatMessage(known, MESSAGE_VALUES);
    }
  }
  return fallback;
}

function contentSyncRoute() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["content-sync"];
}

function projectContentSyncQueryKey(organizationSlug: string, projectId: string) {
  return ["project-content-sync", organizationSlug, projectId];
}

function serverHost(serverUrl: string) {
  try {
    return new URL(serverUrl).host;
  } catch {
    return serverUrl;
  }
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

function defaultProjectFolderFor(provider: SyncProvider, resourceKey: string) {
  return defaultContentSyncProjectFolder({ provider, resourceKey });
}

function isSyncProvider(value: unknown): value is SyncProvider {
  return value === "github" || value === "gitlab" || value === "bitbucket";
}

export function ProjectContentSyncPanel({
  organizationSlug,
  projectId,
  canManage,
  active = true,
  onDirtyChange,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
  /** Whether the section is on screen; a hidden panel keeps its edits but stops polling. */
  active?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = projectContentSyncQueryKey(organizationSlug, projectId);
  const param = { organizationSlug, projectId };
  const [edits, setEdits] = useState<SyncDraft | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const syncQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await contentSyncRoute().$get({ param });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.loadError));
      }
      return (await response.json()).contentSync;
    },
    refetchInterval: (query) => {
      if (!active) {
        return false;
      }
      const data = query.state.data;
      if (data?.runs[0]?.status === "running") {
        return RUNNING_POLL_MS;
      }
      return data?.sync && data.sync.schedule !== "manual" ? SCHEDULED_POLL_MS : false;
    },
    refetchOnWindowFocus: active,
  });

  // The repositories are asked for once the section has been shown: every project Settings
  // visit mounts this panel hidden, and listing GitLab projects costs the customer's server.
  const [shown, setShown] = useState(active);
  if (active && !shown) {
    setShown(true);
  }
  const saved = syncQuery.data?.sync ?? null;
  const savedDraft: SyncDraft | null = saved?.syncConfig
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
  const baseDraft = savedDraft ?? EMPTY_DRAFT;
  const values: SyncDraft = edits ?? baseDraft;
  const dirty = edits !== null && !draftsEqual(edits, baseDraft);
  const isGitLab = values.provider === "gitlab";
  const isBitbucket = values.provider === "bitbucket";
  // The GitLab projects listed are the chosen connection's; empty asks for the saved sync's,
  // else the default's. Bitbucket has one connection for the whole workspace.
  const chosenGitLabConnectionId = values.gitlabConnectionId || null;
  const connectionsQuery = useQuery({
    queryKey: [...queryKey, "connections", chosenGitLabConnectionId],
    enabled: canManage && shown,
    queryFn: async () => {
      const response = await contentSyncRoute().connections.$get({
        param,
        query: chosenGitLabConnectionId ? { gitlabConnectionId: chosenGitLabConnectionId } : {},
      });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.loadConnectionsError));
      }
      return await response.json();
    },
    // Picks up a repository enabled in Integrations in another tab.
    refetchOnWindowFocus: active,
    // While another connection's projects load, the previous answer keeps the pickers in place.
    placeholderData: keepPreviousData,
  });
  // The projects shown are only ever the chosen connection's; the connections list is the same
  // whichever connection answered.
  const freshConnections = connectionsQuery.isPlaceholderData ? undefined : connectionsQuery.data;
  const connectionsListed = connectionsQuery.isSuccess && !connectionsQuery.isPlaceholderData;
  const connections = freshConnections?.connections ?? [];
  const gitlab = freshConnections?.gitlab ?? {
    connected: false,
    available: false,
    connectionId: null,
    tokenCanSend: null,
  };
  const gitlabConnections = connectionsQuery.data?.gitlabConnections ?? [];
  // The connection the listed projects belong to, shown as the picker's value.
  const effectiveGitLabConnectionId = chosenGitLabConnectionId ?? gitlab.connectionId ?? "";
  const gitlabConnectionItems = gitlabConnections.map((connection) => {
    const host = serverHost(connection.serverUrl);
    const label =
      host === "gitlab.com" || host === connection.name
        ? connection.name
        : `${connection.name} (${host})`;
    return {
      value: connection.id,
      label: connection.isDefault
        ? intl.formatMessage(messages.gitlabConnectionDefault, { name: label })
        : label,
    };
  });
  // A sync whose connection was removed still names it, so the picker can say so.
  const gitlabConnectionRemoved =
    isGitLab &&
    connectionsQuery.isSuccess &&
    Boolean(values.gitlabConnectionId) &&
    !gitlabConnections.some((connection) => connection.id === values.gitlabConnectionId);
  if (gitlabConnectionRemoved && values.gitlabConnectionId) {
    gitlabConnectionItems.unshift({
      value: values.gitlabConnectionId,
      label: intl.formatMessage(messages.gitlabConnectionRemoved),
    });
  }
  const showGitLabConnectionPicker =
    isGitLab && canManage && (gitlabConnections.length > 1 || gitlabConnectionRemoved);
  const bitbucket = freshConnections?.bitbucket ?? {
    connected: false,
    needsReconnect: false,
    available: false,
  };
  const connectionRemoved = gitlabConnectionRemoved;
  const providerConnections = connections.filter(
    (connection) => connection.provider === values.provider,
  );
  // A list can be missing because the service is down, which says nothing about the repository.
  const providerListed = isGitLab ? gitlab.available : isBitbucket ? bitbucket.available : true;
  const pathTemplateInvalid =
    values.pathTemplate.trim().length > 0 &&
    !values.pathTemplate.includes(CONTENT_SYNC_LOCALE_PLACEHOLDER);
  const providerFolderUnsafe = folderIsUnsafe(values.providerFolder);
  const projectFolderUnsafe = folderIsUnsafe(values.projectFolder);
  const complete =
    Boolean(values.connectionId) &&
    values.providerFolder.trim().length > 0 &&
    values.projectFolder.trim().length > 0 &&
    !providerFolderUnsafe &&
    !projectFolderUnsafe &&
    values.pathTemplate.trim().length > 0 &&
    !pathTemplateInvalid;
  const runs = syncQuery.data?.runs ?? [];
  const running = runs[0]?.status === "running";

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const refetchSync = syncQuery.refetch;
  const refetchConnections = connectionsQuery.refetch;
  const wasActive = useRef(active);
  // Opening the section shows current runs and repositories, not what was loaded while it was hidden.
  useEffect(() => {
    const opened = active && !wasActive.current;
    wasActive.current = active;
    if (!opened) {
      return;
    }
    void refetchSync();
    if (canManage) {
      void refetchConnections();
    }
  }, [active, canManage, refetchConnections, refetchSync]);

  const saveMutation = useMutation({
    mutationFn: async (draft: SyncDraft) => {
      const response = await contentSyncRoute().$put({
        param,
        json: {
          schedule: draft.schedule,
          syncConfig: {
            provider: draft.provider,
            connectionId: draft.connectionId,
            resourceKey: draft.resourceKey,
            providerFolder: draft.providerFolder.trim(),
            projectFolder: draft.projectFolder.trim(),
            ...(draft.branch.trim() ? { branch: draft.branch.trim() } : {}),
            pathTemplate: draft.pathTemplate.trim(),
            ...(draft.importExistingTranslations
              ? {
                  importExistingTranslations: true,
                  existingTranslationStatus: draft.approveExistingTranslations
                    ? "approved"
                    : "needs_review",
                }
              : {}),
            ...(draft.provider === "bitbucket" && draft.syncOnPush ? { syncOnPush: true } : {}),
            ...(draft.provider === "gitlab" && draft.gitlabConnectionId
              ? { gitlabConnectionId: draft.gitlabConnectionId }
              : {}),
          },
        },
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, intl.formatMessage(messages.saveError), intl));
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      setEdits(null);
      toast.success(intl.formatMessage(messages.saved));
    },
    onError: (error) => toast.error(error.message),
  });

  const syncNowMutation = useMutation({
    mutationFn: async () => {
      const response = await contentSyncRoute().runs.$post({ param });
      if (!response.ok) {
        throw new Error(
          await readApiError(response, intl.formatMessage(messages.syncStartError), intl),
        );
      }
    },
    onSuccess: () => toast.success(intl.formatMessage(messages.syncStarted)),
    onError: (error) => toast.error(error.message),
    // The repositories haven't changed, so the GitLab project list isn't asked for again.
    onSettled: () => queryClient.invalidateQueries({ queryKey, exact: true }),
  });

  const removeMutation = useMutation({
    mutationFn: async () => {
      const response = await contentSyncRoute().$delete({ param });
      if (response.status === 409) {
        throw new Error(intl.formatMessage(messages.removeInProgress));
      }
      if (!response.ok && response.status !== 404) {
        throw new Error(
          await readApiError(response, intl.formatMessage(messages.removeError), intl),
        );
      }
    },
    onSuccess: async () => {
      setConfirmRemove(false);
      setEdits(null);
      await queryClient.invalidateQueries({ queryKey, exact: true });
      toast.success(intl.formatMessage(messages.removed));
    },
    onError: (error) => toast.error(error.message),
  });

  function update(patch: Partial<SyncDraft>) {
    setEdits({ ...values, ...patch });
  }

  function chooseRepository(connectionId: string) {
    // The saved repository can be picked again after switching away, even if it is no longer enabled.
    const connection =
      providerConnections.find((entry) => entry.connectionId === connectionId) ??
      (savedDraft?.provider === values.provider && savedDraft.connectionId === connectionId
        ? { connectionId, resourceKey: savedDraft.resourceKey }
        : undefined);
    if (!connection) {
      return;
    }
    // Follow the repository while the folder is still the previous repository's default.
    update({
      connectionId: connection.connectionId,
      resourceKey: connection.resourceKey,
      projectFolder: keepsProjectFolder()
        ? values.projectFolder
        : defaultProjectFolderFor(values.provider, connection.resourceKey),
    });
  }

  /** Whether the project folder was typed, rather than the previous repository's default. */
  function keepsProjectFolder() {
    const folder = values.projectFolder.trim();
    return (
      folder.length > 0 &&
      !(
        values.resourceKey &&
        folder === defaultProjectFolderFor(values.provider, values.resourceKey)
      )
    );
  }

  function chooseProvider(provider: SyncProvider) {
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
      projectFolder: keepsProjectFolder() ? values.projectFolder : "",
    });
  }

  /** Another connection lists other projects, so the chosen one no longer applies. */
  function chooseGitLabConnection(gitlabConnectionId: string) {
    if (gitlabConnectionId === effectiveGitLabConnectionId) {
      return;
    }
    update({
      gitlabConnectionId,
      connectionId: "",
      resourceKey: "",
      projectFolder: keepsProjectFolder() ? values.projectFolder : "",
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !dirty || !complete || saveMutation.isPending) {
      return;
    }
    saveMutation.mutate(values);
  }

  if (syncQuery.isLoading) {
    return (
      <Box
        tagName="section"
        borderRadius="medium"
        border="standard"
        background="muted"
        padding="2u"
      >
        <Spinner />
      </Box>
    );
  }

  if (syncQuery.isError && !syncQuery.data) {
    return (
      <Box
        tagName="section"
        borderRadius="medium"
        border="standard"
        background="muted"
        padding="2u"
      >
        <TypographyP tone="critical" size="small">
          {syncQuery.error.message}
        </TypographyP>
      </Box>
    );
  }

  const busy = saveMutation.isPending || removeMutation.isPending;
  const repositoryNotEnabled =
    canManage &&
    connectionsListed &&
    providerListed &&
    !connectionRemoved &&
    Boolean(values.connectionId) &&
    !providerConnections.some((connection) => connection.connectionId === values.connectionId);
  const fieldsDisabled = !canManage || busy;
  const selectedConnection =
    providerConnections.find((connection) => connection.connectionId === values.connectionId) ??
    null;
  const repositoryItems = providerConnections.map((connection) => ({
    value: connection.connectionId,
    // A project the connection can only read, or not even that, is marked, so the choice is
    // made knowingly.
    label:
      connection.canRead === false
        ? intl.formatMessage(messages.repositoryNoAccess, { name: connection.resourceKey })
        : connection.canSend === false
          ? intl.formatMessage(messages.repositoryPullOnly, { name: connection.resourceKey })
          : connection.resourceKey,
  }));
  // What limits the chosen repository: the connection's role there, and its token's scope.
  const sendLimits =
    !isGitLab || !connectionsListed
      ? []
      : [
          selectedConnection?.canRead === false
            ? messages.errorGitLabAccessTooLow
            : selectedConnection?.canSend === false
              ? messages.gitlabRoleCannotSend
              : null,
          gitlab.tokenCanSend === false ? messages.gitlabTokenCannotSend : null,
        ].filter((limit) => limit !== null);
  // A saved repository that is no longer enabled still shows by name.
  if (values.connectionId && !repositoryItems.some((item) => item.value === values.connectionId)) {
    repositoryItems.unshift({ value: values.connectionId, label: values.resourceKey });
  }
  const syncNowHint = running ? messages.syncRunning : dirty ? messages.saveBeforeSync : null;
  const syncNowDescribedBy = syncNowHint
    ? "project-sync-now-hint"
    : repositoryNotEnabled
      ? "project-sync-repository-error"
      : undefined;
  const showNoRepositories =
    canManage && connectionsListed && !gitlab.connected && !bitbucket.connected && !saved;
  // A service that isn't available can't be chosen, unless the sync already uses it. GitHub
  // repositories sync from their Automation settings in Integrations for now, which a GitHub sync
  // here would duplicate.
  const providerAvailable: Record<SyncProvider, boolean> = {
    github: false,
    gitlab: !connectionsListed || gitlab.connected,
    bitbucket: !connectionsListed || bitbucket.connected,
  };
  const unavailableProviders = PROVIDERS.filter(
    (provider) =>
      !providerAvailable[provider.value] &&
      provider.value !== values.provider &&
      provider.value !== savedDraft?.provider,
  ).map((provider) => provider.value);
  // Why the repository list is empty for the chosen service, when it is.
  const emptyRepositoriesHint =
    !canManage || !connectionsListed || providerConnections.length > 0 || connectionRemoved
      ? null
      : isBitbucket
        ? !bitbucket.connected
          ? messages.noBitbucketConnection
          : bitbucket.needsReconnect
            ? messages.bitbucketNeedsReconnect
            : !bitbucket.available
              ? messages.bitbucketUnavailable
              : messages.noBitbucketRepositories
        : !isGitLab
          ? messages.noGitHubRepositories
          : !gitlab.connected
            ? messages.noGitLabConnection
            : !gitlab.available
              ? messages.gitlabUnavailable
              : messages.noGitLabRepositories;

  return (
    <Box display="grid" spacing="2.5u">
      <Box
        tagName="section"
        display="grid"
        spacing="2u"
        borderRadius="medium"
        border="standard"
        background="muted"
        padding="2u"
      >
        <form onSubmit={handleSubmit} className="grid gap-4">
          <ProjectSettingsSectionHeading
            icon={ArrowsClockwiseIcon}
            tone="beam"
            title={<FormattedMessage {...messages.title} />}
            description={<FormattedMessage {...messages.description} />}
            actions={
              saved && canManage ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    running ||
                    dirty ||
                    repositoryNotEnabled ||
                    connectionRemoved ||
                    syncNowMutation.isPending ||
                    busy
                  }
                  aria-describedby={syncNowDescribedBy}
                  onClick={() => syncNowMutation.mutate()}
                >
                  {running || syncNowMutation.isPending ? (
                    <Spinner />
                  ) : (
                    <ArrowsClockwiseIcon className="size-4" />
                  )}
                  <FormattedMessage {...messages.syncNow} />
                </Button>
              ) : null
            }
          />

          {!canManage ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...(saved ? messages.readOnly : messages.notSetUp)} />
            </TypographyP>
          ) : null}
          {saved && canManage && syncNowHint ? (
            <TypographyP id="project-sync-now-hint" size="small" tone="subtle">
              <FormattedMessage {...syncNowHint} />
            </TypographyP>
          ) : null}

          {!canManage && !saved ? null : showNoRepositories ? (
            <Box
              display="flex"
              flexWrap="wrap"
              alignY="center"
              alignX="spaceBetween"
              spacing="1.5u"
              borderRadius="standard"
              border="standard"
              background="canvas"
              padding="1.5u"
            >
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.noRepositories} />
              </TypographyP>
              <Button
                type="button"
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<OrgNavLink href={`/org/${organizationSlug}/integrations`} />}
              >
                <FormattedMessage {...messages.openIntegrations} />
              </Button>
            </Box>
          ) : (
            <>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="project-sync-provider">
                  <FormattedMessage {...messages.providerLabel} />
                </FieldLabel>
                <Select
                  value={values.provider}
                  items={PROVIDERS}
                  disabled={fieldsDisabled}
                  onValueChange={(value) => {
                    if (isSyncProvider(value)) {
                      chooseProvider(value);
                    }
                  }}
                >
                  <SelectTrigger id="project-sync-provider" width="full" className="md:w-[360px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVIDERS.map((provider) => (
                      <SelectItem
                        key={provider.value}
                        value={provider.value}
                        label={provider.label}
                        disabled={unavailableProviders.includes(provider.value)}
                      >
                        {provider.label}
                        {unavailableProviders.includes(provider.value) ? (
                          <>
                            {" "}
                            <Text tagName="span" tone="subtle" size="inherit">
                              <FormattedMessage
                                {...UNAVAILABLE_PROVIDER_TEXT[provider.value].label}
                              />
                            </Text>
                          </>
                        ) : null}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  <FormattedMessage
                    {...(isGitLab
                      ? messages.gitlabBehaviour
                      : isBitbucket
                        ? messages.bitbucketBehaviour
                        : messages.githubBehaviour)}
                  />
                </FieldDescription>
                {unavailableProviders.length > 0 ? (
                  <FieldDescription>
                    {unavailableProviders.map((provider) => (
                      <Fragment key={provider}>
                        <FormattedMessage {...UNAVAILABLE_PROVIDER_TEXT[provider].hint} />{" "}
                      </Fragment>
                    ))}
                    <OrgNavLink
                      href={`/org/${organizationSlug}/integrations`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      <FormattedMessage {...messages.openIntegrations} />
                    </OrgNavLink>
                  </FieldDescription>
                ) : null}
              </Field>
              {showGitLabConnectionPicker ? (
                <Field className="gap-1.5">
                  <FieldLabel htmlFor="project-sync-gitlab-connection">
                    <FormattedMessage {...messages.gitlabConnectionLabel} />
                  </FieldLabel>
                  <Select
                    value={effectiveGitLabConnectionId || null}
                    items={gitlabConnectionItems}
                    disabled={fieldsDisabled}
                    onValueChange={(value) => {
                      if (typeof value === "string") {
                        chooseGitLabConnection(value);
                      }
                    }}
                  >
                    <SelectTrigger
                      id="project-sync-gitlab-connection"
                      width="full"
                      className="md:w-[360px]"
                      aria-invalid={gitlabConnectionRemoved || undefined}
                      aria-describedby={
                        gitlabConnectionRemoved ? "project-sync-gitlab-connection-error" : undefined
                      }
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {gitlabConnectionItems.map((item) => (
                        <SelectItem key={item.value} value={item.value} label={item.label}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {gitlabConnectionRemoved ? (
                    <FieldError id="project-sync-gitlab-connection-error">
                      <FormattedMessage
                        {...(gitlabConnections.length === 0
                          ? messages.errorGitLabConnectionRemovedNone
                          : messages.errorGitLabConnectionRemoved)}
                      />
                    </FieldError>
                  ) : (
                    <FieldDescription>
                      <FormattedMessage {...messages.gitlabConnectionHelp} />
                    </FieldDescription>
                  )}
                </Field>
              ) : null}
              <Field className="gap-1.5">
                <FieldLabel htmlFor="project-sync-repository">
                  <FormattedMessage {...messages.repositoryLabel} />
                </FieldLabel>
                <Select
                  value={values.connectionId || null}
                  items={repositoryItems}
                  disabled={fieldsDisabled}
                  onValueChange={(value) => {
                    if (typeof value === "string") {
                      chooseRepository(value);
                    }
                  }}
                >
                  <SelectTrigger
                    id="project-sync-repository"
                    width="full"
                    className="md:w-[360px]"
                    aria-invalid={repositoryNotEnabled || undefined}
                    aria-describedby={
                      repositoryNotEnabled || connectionsQuery.isError
                        ? "project-sync-repository-error"
                        : undefined
                    }
                  >
                    <SelectValue placeholder={intl.formatMessage(messages.repositoryPlaceholder)} />
                  </SelectTrigger>
                  <SelectContent>
                    {repositoryItems.map((item) => (
                      <SelectItem key={item.value} value={item.value} label={item.label}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {repositoryNotEnabled ? (
                  <FieldError id="project-sync-repository-error">
                    <FormattedMessage
                      {...(isGitLab
                        ? messages.errorGitLabProjectNotFound
                        : isBitbucket
                          ? messages.errorBitbucketRepositoryNotFound
                          : messages.errorRepositoryNotEnabled)}
                    />
                  </FieldError>
                ) : null}
                {sendLimits.length > 0 ? (
                  <FieldDescription>
                    {sendLimits.map((limit) => (
                      <Fragment key={limit.id}>
                        <FormattedMessage {...limit} />{" "}
                      </Fragment>
                    ))}
                  </FieldDescription>
                ) : null}
                {emptyRepositoriesHint ? (
                  <FieldDescription>
                    <FormattedMessage {...emptyRepositoriesHint} />{" "}
                    <OrgNavLink
                      href={`/org/${organizationSlug}/integrations`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      <FormattedMessage {...messages.openIntegrations} />
                    </OrgNavLink>
                  </FieldDescription>
                ) : null}
                {connectionsQuery.isError && !repositoryNotEnabled ? (
                  <FieldError id="project-sync-repository-error">
                    <FormattedMessage {...messages.loadConnectionsError} />
                  </FieldError>
                ) : null}
              </Field>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="project-sync-provider-folder">
                  <FormattedMessage {...messages.providerFolderLabel} />
                </FieldLabel>
                <Input
                  id="project-sync-provider-folder"
                  value={values.providerFolder}
                  placeholder={intl.formatMessage(messages.providerFolderPlaceholder)}
                  disabled={fieldsDisabled}
                  font="mono"
                  aria-invalid={providerFolderUnsafe || undefined}
                  aria-describedby={
                    providerFolderUnsafe ? "project-sync-provider-folder-error" : undefined
                  }
                  onChange={(event) => update({ providerFolder: event.target.value })}
                />
                {providerFolderUnsafe ? (
                  <FieldError id="project-sync-provider-folder-error">
                    <FormattedMessage {...messages.errorFolderUnsafe} />
                  </FieldError>
                ) : null}
                <FieldDescription>
                  <FormattedMessage {...messages.providerFolderHelp} />
                </FieldDescription>
              </Field>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="project-sync-branch">
                  <FormattedMessage {...messages.branchLabel} />
                </FieldLabel>
                <Input
                  id="project-sync-branch"
                  value={values.branch}
                  placeholder={
                    selectedConnection?.branch ?? intl.formatMessage(messages.branchPlaceholder)
                  }
                  disabled={fieldsDisabled}
                  font="mono"
                  aria-describedby="project-sync-branch-help"
                  onChange={(event) => update({ branch: event.target.value })}
                />
                <FieldDescription id="project-sync-branch-help">
                  <FormattedMessage {...messages.branchHelp} />
                </FieldDescription>
              </Field>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="project-sync-path-template">
                  <FormattedMessage {...messages.pathTemplateLabel} />
                </FieldLabel>
                <Input
                  id="project-sync-path-template"
                  value={values.pathTemplate}
                  placeholder={intl.formatMessage(messages.pathTemplatePlaceholder, MESSAGE_VALUES)}
                  disabled={fieldsDisabled}
                  font="mono"
                  aria-invalid={pathTemplateInvalid || undefined}
                  aria-describedby={
                    pathTemplateInvalid ? "project-sync-path-template-error" : undefined
                  }
                  onChange={(event) => update({ pathTemplate: event.target.value })}
                />
                {pathTemplateInvalid ? (
                  <FieldError id="project-sync-path-template-error">
                    <FormattedMessage
                      {...messages.errorPathTemplateInvalid}
                      values={MESSAGE_VALUES}
                    />
                  </FieldError>
                ) : null}
                <FieldDescription>
                  <FormattedMessage {...messages.pathTemplateHelp} values={MESSAGE_VALUES} />
                </FieldDescription>
              </Field>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="project-sync-project-folder">
                  <FormattedMessage {...messages.projectFolderLabel} />
                </FieldLabel>
                <Input
                  id="project-sync-project-folder"
                  value={values.projectFolder}
                  disabled={fieldsDisabled}
                  font="mono"
                  aria-invalid={projectFolderUnsafe || undefined}
                  aria-describedby={
                    projectFolderUnsafe ? "project-sync-project-folder-error" : undefined
                  }
                  onChange={(event) => update({ projectFolder: event.target.value })}
                />
                {projectFolderUnsafe ? (
                  <FieldError id="project-sync-project-folder-error">
                    <FormattedMessage {...messages.errorFolderUnsafe} />
                  </FieldError>
                ) : null}
                <FieldDescription>
                  <FormattedMessage {...messages.projectFolderHelp} />
                </FieldDescription>
              </Field>
              <div className="flex items-start justify-between gap-4 rounded-md border border-border bg-background p-3 md:w-[360px]">
                <Box minWidth="0">
                  <label htmlFor="project-sync-import-existing" className="text-sm font-medium">
                    <FormattedMessage {...messages.importExistingLabel} />
                  </label>
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.importExistingHelp} />
                  </TypographyP>
                </Box>
                <Switch
                  id="project-sync-import-existing"
                  checked={values.importExistingTranslations}
                  disabled={fieldsDisabled}
                  onCheckedChange={(checked) => update({ importExistingTranslations: checked })}
                />
              </div>
              {values.importExistingTranslations ? (
                <div className="flex items-start justify-between gap-4 rounded-md border border-border bg-background p-3 md:w-[360px]">
                  <Box minWidth="0">
                    <label htmlFor="project-sync-approve-existing" className="text-sm font-medium">
                      <FormattedMessage {...messages.approveExistingLabel} />
                    </label>
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.approveExistingHelp} />
                    </TypographyP>
                  </Box>
                  <Switch
                    id="project-sync-approve-existing"
                    checked={values.approveExistingTranslations}
                    disabled={fieldsDisabled}
                    onCheckedChange={(checked) => update({ approveExistingTranslations: checked })}
                  />
                </div>
              ) : null}
              {isBitbucket ? (
                <div className="flex items-start justify-between gap-4 rounded-md border border-border bg-background p-3 md:w-[360px]">
                  <Box minWidth="0">
                    <label htmlFor="project-sync-on-push" className="text-sm font-medium">
                      <FormattedMessage {...messages.syncOnPushLabel} />
                    </label>
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.syncOnPushHelp} />
                    </TypographyP>
                  </Box>
                  <Switch
                    id="project-sync-on-push"
                    checked={values.syncOnPush}
                    disabled={fieldsDisabled}
                    onCheckedChange={(checked) => update({ syncOnPush: checked })}
                  />
                </div>
              ) : null}
              <Field className="gap-1.5">
                <FieldLabel htmlFor="project-sync-schedule">
                  <FormattedMessage {...messages.scheduleLabel} />
                </FieldLabel>
                <Select
                  value={values.schedule}
                  items={SCHEDULES.map((schedule) => ({
                    value: schedule,
                    label: intl.formatMessage(scheduleMessages[schedule]),
                  }))}
                  disabled={fieldsDisabled}
                  onValueChange={(value) => {
                    const schedule = SCHEDULES.find((entry) => entry === value);
                    if (schedule) {
                      update({ schedule });
                    }
                  }}
                >
                  <SelectTrigger id="project-sync-schedule" width="full" className="md:w-[360px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SCHEDULES.map((schedule) => (
                      <SelectItem
                        key={schedule}
                        value={schedule}
                        label={intl.formatMessage(scheduleMessages[schedule])}
                      >
                        <FormattedMessage {...scheduleMessages[schedule]} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {saved?.nextRunAt && !dirty ? (
                  <FieldDescription>
                    <FormattedMessage
                      {...messages.nextRun}
                      values={{
                        time: intl.formatDate(saved.nextRunAt, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }),
                      }}
                    />
                  </FieldDescription>
                ) : null}
              </Field>
              {canManage ? (
                <Box
                  display="flex"
                  flexWrap="wrap"
                  alignY="center"
                  alignX="spaceBetween"
                  spacing="1.5u"
                  border="top"
                  paddingTop="2u"
                >
                  {saved ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy || running}
                      onClick={() => setConfirmRemove(true)}
                    >
                      <FormattedMessage {...messages.remove} />
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button type="submit" size="sm" disabled={!dirty || !complete || busy}>
                    {saveMutation.isPending ? <Spinner /> : <FloppyDiskIcon className="size-4" />}
                    <FormattedMessage
                      {...(saveMutation.isPending ? messages.saving : messages.save)}
                    />
                  </Button>
                </Box>
              ) : null}
            </>
          )}
        </form>
      </Box>

      {saved && savedDraft ? <ProjectContentSyncRuns runs={runs} /> : null}

      <AlertDialog
        open={confirmRemove}
        onOpenChange={(open) => {
          if (!open && !removeMutation.isPending) setConfirmRemove(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.removeTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...messages.removeDescription} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeMutation.isPending}>
              <FormattedMessage {...messages.removeCancel} />
            </AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={removeMutation.isPending}
              onClick={() => removeMutation.mutate()}
            >
              {removeMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <TrashIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...messages.removeConfirm} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Box>
  );
}

type SyncRun = {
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

const runStatusMessages = {
  running: messages.runRunning,
  succeeded: messages.runSucceeded,
  failed: messages.runFailed,
} as const;

const runStatusBadges = {
  running: "secondary",
  succeeded: "success",
  failed: "destructive",
} as const;

function ProjectContentSyncRuns({ runs }: { runs: SyncRun[] }) {
  const intl = useIntl();

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="1.5u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <TypographyP size="small" weight="medium">
        <FormattedMessage {...messages.runsTitle} />
      </TypographyP>
      {runs.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.noRuns} />
        </TypographyP>
      ) : (
        <List spacing="1u">
          {runs.map((run) => {
            const pullRequestUrl = sanitizeExternalUrl(run.pullRequestUrl);
            return (
              <ListItem key={run.id}>
                <Box
                  display="grid"
                  spacing="0.5u"
                  borderRadius="standard"
                  border="standard"
                  background="canvas"
                  padding="1.5u"
                >
                  <Row
                    spacing="1u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <Badge variant={runStatusBadges[run.status]}>
                      <FormattedMessage {...runStatusMessages[run.status]} />
                    </Badge>
                    <TypographyP size="small">
                      {intl.formatDate(run.startedAt, { dateStyle: "medium", timeStyle: "short" })}
                    </TypographyP>
                    <TypographyP size="xsmall" tone="subtle">
                      <FormattedMessage
                        {...(run.trigger === "scheduled"
                          ? messages.runScheduled
                          : run.trigger === "push"
                            ? messages.runOnPush
                            : messages.runManual)}
                      />
                    </TypographyP>
                  </Row>
                  {run.status === "succeeded" && run.pulled ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runPulled}
                        values={{ uploaded: run.pulled.uploaded, skipped: run.pulled.skipped }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.pulled && run.pulled.unmatched > 0 ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runUnmatched}
                        values={{ unmatched: run.pulled.unmatched }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.hiddenKeys.length > 0 ? (
                    <RunKeyList files={run.hiddenKeys} summary={messages.runHiddenKeys} />
                  ) : null}
                  {run.status === "succeeded" && run.clashes.length > 0 ? (
                    <RunKeyList files={run.clashes} summary={messages.runClashes} />
                  ) : null}
                  {run.status === "succeeded" && run.sourceWritten && !run.pushError ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runSourceWritten}
                        values={{ count: run.sourceWritten }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.written !== null && !run.pushError ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runWritten}
                        values={{ written: run.written }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.heldBack ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.runHeldBack} values={{ held: run.heldBack }} />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.listsHeldBack ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runListsHeldBack}
                        values={{ count: run.listsHeldBack }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.conflicts ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runConflicts}
                        values={{ count: run.conflicts }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.notSent ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.runNotSent} values={{ count: run.notSent }} />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.pushError ? (
                    <TypographyP tone="critical" size="small">
                      <FormattedMessage
                        {...messages.runPushError}
                        values={{ reason: run.pushError.message }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "failed" ? (
                    <TypographyP tone="critical" size="small">
                      <RunError run={run} provider={run.provider} />
                    </TypographyP>
                  ) : null}
                  {pullRequestUrl ? (
                    <a
                      href={pullRequestUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-primary underline-offset-4 hover:underline"
                    >
                      <FormattedMessage
                        {...(run.provider === "github" || run.provider === "bitbucket"
                          ? messages.openPullRequest
                          : messages.openMergeRequest)}
                      />
                    </a>
                  ) : null}
                </Box>
              </ListItem>
            );
          })}
        </List>
      )}
    </Box>
  );
}

/** Keys per file a run reports, under a summary line that counts them. */
function RunKeyList({
  files,
  summary,
}: {
  files: SyncRun["hiddenKeys"];
  summary: MessageDescriptor;
}) {
  const count = files.reduce((total, file) => total + file.keyCount, 0);
  return (
    <details className="text-sm text-muted-foreground">
      <summary className="cursor-pointer">
        <FormattedMessage {...summary} values={{ count }} />
      </summary>
      <div className="mt-1">
        <List spacing="0.5u">
          {files.map((file) => (
            <ListItem key={file.path}>
              <Text tagName="span" font="mono" size="inherit">
                {file.path}
              </Text>
              :{" "}
              <Text tagName="span" font="mono" size="inherit">
                {file.keys.join(", ")}
              </Text>
              {file.keyCount > file.keys.length ? (
                <>
                  {" "}
                  <FormattedMessage
                    {...messages.runHiddenKeysMore}
                    values={{ more: file.keyCount - file.keys.length }}
                  />
                </>
              ) : null}
            </ListItem>
          ))}
        </List>
      </div>
    </details>
  );
}

function RunError({
  run,
  provider,
}: {
  run: Pick<SyncRun, "errorCode" | "errorMessage">;
  provider: SyncProvider;
}) {
  const known = run.errorCode
    ? ((provider === "github" ? githubRunErrorMessages[run.errorCode] : undefined) ??
      runErrorMessages[run.errorCode])
    : undefined;
  if (known) {
    return <FormattedMessage {...known} values={MESSAGE_VALUES} />;
  }
  return run.errorMessage ?? <FormattedMessage {...messages.runUnexpected} />;
}
