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
import {
  Fragment,
  type FormEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { ArrowsClockwiseIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { announce } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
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
import { useAction } from "@/hooks/use-action";
import {
  isSafeContentSyncFolder,
  normalizeContentSyncFolder,
} from "@/lib/agents/content-sync/content-sync-paths";
import {
  CONTENT_SYNC_LOCALE_PLACEHOLDER,
  defaultContentSyncProjectFolder,
} from "@/lib/agents/content-sync/content-sync-types";
import { ProjectSettingsSectionHeading } from "@/packages/projects/editing-project-settings/project-settings-section-heading";

import {
  initialSyncDraft,
  isSyncProvider,
  SYNC_MESSAGE_VALUES,
  savedSyncDraft,
  type ContentSync,
  type SyncConnections,
  type SyncDraft,
  type SyncProvider,
  type SyncSchedule,
} from "./content-sync";
import { projectContentSyncPanelMessages as messages } from "./content-sync-panel.messages";
import { ContentSyncRuns } from "./content-sync-runs";

// Brand names, not translated.
const PROVIDERS: { value: SyncProvider; label: string }[] = [
  { value: "github", label: "GitHub" },
  { value: "gitlab", label: "GitLab" },
  { value: "bitbucket", label: "Bitbucket" },
];

/** How to make a service available that can't be chosen. */
const UNAVAILABLE_PROVIDER_HINT = {
  github: messages.noGitHubRepositories,
  gitlab: messages.noGitLabConnection,
  bitbucket: messages.noBitbucketConnection,
} satisfies Record<SyncProvider, unknown>;

const scheduleMessages = {
  manual: messages.scheduleManual,
  hourly: messages.scheduleHourly,
  daily: messages.scheduleDaily,
} as const satisfies Record<SyncSchedule, typeof messages.scheduleManual>;

const SCHEDULES: SyncSchedule[] = ["manual", "hourly", "daily"];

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

/**
 * Keeps a folder of a project in step with a repository: what to sync, when, and how the last runs
 * went. The app keeps the draft, because the GitLab connection chosen in it decides which
 * repositories to load.
 */
export function ContentSyncPanel({
  contentSync,
  isLoading,
  loadError,
  connections,
  draft,
  canManage,
  renderIntegrationsLink,
  onDraftChange,
  onDirtyChange,
  onRetry,
  onReload,
  onSave,
  onSyncNow,
  onRemove,
}: {
  contentSync: ContentSync | undefined;
  isLoading: boolean;
  loadError: string | null;
  connections: {
    data: SyncConnections | undefined;
    isLoaded: boolean;
    /** The data belongs to the GitLab connection chosen before, while the new one's loads. */
    isPrevious: boolean;
    isError: boolean;
  };
  /** What people changed and did not save, or null. */
  draft: SyncDraft | null;
  canManage: boolean;
  renderIntegrationsLink: (props: { className?: string; children?: ReactNode }) => ReactElement;
  onDraftChange: (draft: SyncDraft | null) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onRetry: () => void;
  /** Loads the sync and its runs again, without the repositories. */
  onReload: () => Promise<unknown>;
  /** Is over once the saved sync is loaded, or the page of a new one opens. An error's message is shown as the reason. */
  onSave: (draft: SyncDraft) => Promise<unknown>;
  onSyncNow: () => Promise<unknown>;
  /** Removes the sync and leaves for another page, because there is nothing left to show. */
  onRemove: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const saved = contentSync?.sync ?? null;
  const savedDraft = savedSyncDraft(saved);
  const connectionsListed = connections.isLoaded && !connections.isPrevious;
  // A service that isn't available can't be chosen, unless the sync already uses it.
  const providerAvailable: Record<SyncProvider, boolean> = {
    github:
      !connectionsListed ||
      Boolean(connections.data?.connections.some(({ provider }) => provider === "github")),
    gitlab: !connectionsListed || Boolean(connections.data?.gitlab.connected),
    bitbucket: !connectionsListed || Boolean(connections.data?.bitbucket.connected),
  };
  // A new sync starts with the first service that is set up.
  const baseDraft = savedDraft ?? {
    ...initialSyncDraft(null),
    provider: PROVIDERS.find(({ value }) => providerAvailable[value])?.value ?? "github",
  };
  const values = draft ?? baseDraft;
  const dirty = draft !== null && !draftsEqual(draft, baseDraft);
  const isGitLab = values.provider === "gitlab";
  const isBitbucket = values.provider === "bitbucket";
  // Empty asks for the saved sync's connection, else the default one.
  const chosenGitLabConnectionId = values.gitlabConnectionId || null;
  // The projects shown are only ever the chosen connection's; the connections list is the same
  // whichever connection answered.
  const freshConnections = connections.isPrevious ? undefined : connections.data;
  const repositories = freshConnections?.connections ?? [];
  const gitlab = freshConnections?.gitlab ?? {
    connected: false,
    available: false,
    connectionId: null,
    tokenCanSend: null,
  };
  const gitlabConnections = connections.data?.gitlabConnections ?? [];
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
    connections.isLoaded &&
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
  const providerConnections = repositories.filter(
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
  const runs = contentSync?.runs ?? [];
  const running = runs[0]?.status === "running";

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const done = useDoneMark();
  const saveFailure = useFailureNotice();
  const syncNowFailure = useFailureNotice();
  const removeFailure = useFailureNotice();
  const save = useAction({
    onStart: saveFailure.clear,
    run: onSave,
    onDone: () => {
      // A new sync gets a page of its own, and the form stays as it is until that opens.
      if (saved) {
        onDraftChange(null);
        done.show(intl.formatMessage(doneMarkMessages.saved), "save");
      }
    },
    onFail: (_draft, error) => saveFailure.show(intl.formatMessage(messages.saveError), error),
  });

  const syncNow = useAction({
    onStart: syncNowFailure.clear,
    run: (_input: undefined) => onSyncNow(),
    onDone: async () => {
      announce(intl.formatMessage(messages.syncStarted));
      await onReload();
    },
    onFail: (_input, error) => {
      syncNowFailure.show(intl.formatMessage(messages.syncStartError), error);
      void onReload();
    },
  });

  const remove = useAction({
    onStart: removeFailure.clear,
    run: (_input: undefined) => onRemove(),
    onDone: () => setConfirmRemove(false),
    onFail: (_input, error) => removeFailure.show(intl.formatMessage(messages.removeError), error),
  });

  function update(patch: Partial<SyncDraft>) {
    onDraftChange({ ...values, ...patch });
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
    if (!canManage || !dirty || !complete || save.isPending) {
      return;
    }
    save.start(values);
  }

  if (isLoading) {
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

  if (loadError && !contentSync) {
    return <LoadError size="compact" title={loadError} onRetry={onRetry} />;
  }

  const busy = save.isPending || remove.isPending;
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
    canManage && !saved && PROVIDERS.every(({ value }) => !providerAvailable[value]);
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
    <Box display="grid" spacing="3u">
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
                  pending={running || syncNow.isPending}
                  disabled={dirty || repositoryNotEnabled || connectionRemoved || busy}
                  aria-describedby={syncNowDescribedBy}
                  onClick={() => syncNow.start(undefined)}
                >
                  <ArrowsClockwiseIcon className="size-4" data-icon="inline-start" />
                  <FormattedMessage {...messages.syncNow} />
                </Button>
              ) : null
            }
          />

          {syncNowFailure.notice}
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
              <Button type="button" variant="outline" size="sm" render={renderIntegrationsLink({})}>
                <FormattedMessage {...messages.openIntegrations} />
              </Button>
            </Box>
          ) : (
            <>
              <Field density="compact">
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
                  <SelectTrigger id="project-sync-provider" width="xl">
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
                              <FormattedMessage {...messages.providerNotSetUp} />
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
                        <FormattedMessage {...UNAVAILABLE_PROVIDER_HINT[provider]} />{" "}
                      </Fragment>
                    ))}
                    {renderIntegrationsLink({
                      className: "text-primary underline-offset-4 hover:underline",
                      children: <FormattedMessage {...messages.openIntegrations} />,
                    })}
                  </FieldDescription>
                ) : null}
              </Field>
              {showGitLabConnectionPicker ? (
                <Field density="compact">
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
                      width="xl"
                      aria-invalid={gitlabConnectionRemoved || undefined}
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
                    <FieldError>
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
              <Field density="compact">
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
                    width="xl"
                    aria-invalid={repositoryNotEnabled || undefined}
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
                  <FieldError>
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
                    {renderIntegrationsLink({
                      className: "text-primary underline-offset-4 hover:underline",
                      children: <FormattedMessage {...messages.openIntegrations} />,
                    })}
                  </FieldDescription>
                ) : null}
                {connections.isError && !repositoryNotEnabled ? (
                  <FieldError>
                    <FormattedMessage {...messages.loadConnectionsError} />
                  </FieldError>
                ) : null}
              </Field>
              <Field density="compact">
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
                  onChange={(event) => update({ providerFolder: event.target.value })}
                />
                {providerFolderUnsafe ? (
                  <FieldError>
                    <FormattedMessage {...messages.errorFolderUnsafe} />
                  </FieldError>
                ) : null}
                <FieldDescription>
                  <FormattedMessage {...messages.providerFolderHelp} />
                </FieldDescription>
              </Field>
              <Field density="compact">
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
                  onChange={(event) => update({ branch: event.target.value })}
                />
                <FieldDescription>
                  <FormattedMessage {...messages.branchHelp} />
                </FieldDescription>
              </Field>
              <Field density="compact">
                <FieldLabel htmlFor="project-sync-path-template">
                  <FormattedMessage {...messages.pathTemplateLabel} />
                </FieldLabel>
                <Input
                  id="project-sync-path-template"
                  value={values.pathTemplate}
                  placeholder={intl.formatMessage(
                    messages.pathTemplatePlaceholder,
                    SYNC_MESSAGE_VALUES,
                  )}
                  disabled={fieldsDisabled}
                  font="mono"
                  aria-invalid={pathTemplateInvalid || undefined}
                  onChange={(event) => update({ pathTemplate: event.target.value })}
                />
                {pathTemplateInvalid ? (
                  <FieldError>
                    <FormattedMessage
                      {...messages.errorPathTemplateInvalid}
                      values={SYNC_MESSAGE_VALUES}
                    />
                  </FieldError>
                ) : null}
                <FieldDescription>
                  <FormattedMessage {...messages.pathTemplateHelp} values={SYNC_MESSAGE_VALUES} />
                </FieldDescription>
              </Field>
              <Field density="compact">
                <FieldLabel htmlFor="project-sync-project-folder">
                  <FormattedMessage {...messages.projectFolderLabel} />
                </FieldLabel>
                <Input
                  id="project-sync-project-folder"
                  value={values.projectFolder}
                  disabled={fieldsDisabled}
                  font="mono"
                  aria-invalid={projectFolderUnsafe || undefined}
                  onChange={(event) => update({ projectFolder: event.target.value })}
                />
                {projectFolderUnsafe ? (
                  <FieldError>
                    <FormattedMessage {...messages.errorFolderUnsafe} />
                  </FieldError>
                ) : null}
                <FieldDescription>
                  <FormattedMessage {...messages.projectFolderHelp} />
                </FieldDescription>
              </Field>
              <SwitchCard
                id="project-sync-import-existing"
                label={<FormattedMessage {...messages.importExistingLabel} />}
                description={<FormattedMessage {...messages.importExistingHelp} />}
                checked={values.importExistingTranslations}
                disabled={fieldsDisabled}
                onCheckedChange={(checked) => update({ importExistingTranslations: checked })}
              />
              {values.importExistingTranslations ? (
                <SwitchCard
                  id="project-sync-approve-existing"
                  label={<FormattedMessage {...messages.approveExistingLabel} />}
                  description={<FormattedMessage {...messages.approveExistingHelp} />}
                  checked={values.approveExistingTranslations}
                  disabled={fieldsDisabled}
                  onCheckedChange={(checked) => update({ approveExistingTranslations: checked })}
                />
              ) : null}
              {isGitLab ? null : (
                <SwitchCard
                  id="project-sync-on-push"
                  label={<FormattedMessage {...messages.syncOnPushLabel} />}
                  description={
                    <FormattedMessage
                      {...(isBitbucket
                        ? messages.syncOnPushBitbucketHelp
                        : messages.syncOnPushHelp)}
                    />
                  }
                  checked={values.syncOnPush}
                  disabled={fieldsDisabled}
                  onCheckedChange={(checked) => update({ syncOnPush: checked })}
                />
              )}
              <Field density="compact">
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
                  <SelectTrigger id="project-sync-schedule" width="xl">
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
                    <Text tagName="span" size="inherit" />
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    pending={save.isPending}
                    done={done.labelAt("save")}
                    pendingLabel={<FormattedMessage {...messages.saving} />}
                    disabled={!dirty || !complete || busy}
                  >
                    <FloppyDiskIcon className="size-4" data-icon="inline-start" />
                    <FormattedMessage {...messages.save} />
                  </Button>
                </Box>
              ) : null}
              {saveFailure.notice}
            </>
          )}
        </form>
      </Box>

      {saved && savedDraft ? <ContentSyncRuns runs={runs} /> : null}

      <DeleteDialog
        open={confirmRemove}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmRemove(false);
            removeFailure.clear();
          }
        }}
        title={<FormattedMessage {...messages.removeTitle} />}
        description={<FormattedMessage {...messages.removeDescription} />}
        confirmLabel={<FormattedMessage {...messages.removeConfirm} />}
        pending={remove.isPending}
        failure={removeFailure.notice}
        onConfirm={() => remove.start(undefined)}
      />
    </Box>
  );
}

/** A setting that turns on or off, with its explanation. As wide as the select below it. */
function SwitchCard({
  id,
  label,
  description,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  label: ReactNode;
  description: ReactNode;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-md border border-border bg-background p-3 md:w-[360px]">
      <Box minWidth="0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <TypographyP size="small" tone="subtle">
          {description}
        </TypographyP>
      </Box>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </div>
  );
}
