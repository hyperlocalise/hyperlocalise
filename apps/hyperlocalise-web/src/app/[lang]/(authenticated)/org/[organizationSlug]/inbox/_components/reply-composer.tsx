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
import type { FileUIPart } from "ai";
import { memo, useEffect, useMemo, useState } from "react";
import {
  FileArrowDownIcon,
  PaperPlaneTiltIcon,
  PencilSimpleIcon,
  StopIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputAttachments,
  usePromptInputController,
} from "@/packages/chatting-with-ai/prompt-input";
import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
} from "@/packages/chatting-with-ai/attachments";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { Button } from "@/components/ui/button";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import {
  chatRepositorySelectionKey,
  decodeChatRepositorySelection,
  encodeChatRepositorySelection,
  type ChatRepository,
} from "../../_components/chat-repository";
import { RepositorySelector } from "../../_components/repository-selector";
import { ProjectSelector } from "../../_components/project-selector";
import {
  buildChatProjectOptions,
  resolveChatProjectSelection,
  type ChatProjectOption,
} from "../../_components/project-selector-model";
import { useTmsLiveProjects } from "../../_hooks/use-tms-live-projects";
import {
  createInboxApi,
  type ChatComposerSendOptions,
  type InboxApi,
  type InboxChatRepository,
} from "./inbox-api";
import type { ChatTurnControls, QueuedChatMessageView } from "./chat-turn-controls";
import { replyComposerMessages } from "./reply-composer.messages";

function dataUrlToFile(dataUrl: string, filename: string, mediaType?: string): File {
  const arr = dataUrl.split(",");
  if (arr.length < 2) {
    throw new Error("Invalid data URL");
  }
  const mime = arr[0].match(/:(.*?);/)?.[1] || mediaType || "application/octet-stream";
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], filename, { type: mime });
}

type ReplyComposerViewProps = {
  /** The selected project's linked repositories, offered as a one-click selection. */
  projectRepositoryKeys?: string[];
  disabled: boolean;
  draft?: string;
  draftProjectId?: string;
  draftRepositoryKey?: string;
  initialProjectId?: string | null;
  isStreaming: boolean;
  lockedProjectId?: string | null;
  lockedProjectName?: string | null;
  onDraftChange?: (draft: string) => void;
  onDraftProjectChange?: (projectId: string) => void;
  onDraftRepositoryChange?: (repositoryKey: string) => void;
  onSend: (text: string, files: File[], options?: ChatComposerSendOptions) => void | Promise<void>;
  placeholder?: string;
  projects: ChatProjectOption[];
  projectsIsError: boolean;
  projectsIsLoading: boolean;
  repositories: InboxChatRepository[];
  repositoriesIsError: boolean;
  repositoriesIsLoading: boolean;
  /** Stop and queue controls while the agent answers. Without them the composer just disables. */
  turnControls?: ChatTurnControls;
};

export function ReplyComposerView({
  disabled,
  draft = "",
  draftProjectId,
  draftRepositoryKey,
  initialProjectId = null,
  isStreaming,
  lockedProjectId = null,
  lockedProjectName = null,
  onDraftChange,
  onDraftProjectChange,
  onDraftRepositoryChange,
  onSend,
  placeholder,
  projects,
  projectsIsError,
  projectsIsLoading,
  repositories,
  repositoriesIsError,
  repositoriesIsLoading,
  turnControls,
  projectRepositoryKeys = [],
}: ReplyComposerViewProps) {
  const intl = useIntl();
  const [replyText, setReplyText] = useState(draft);
  const [selectedRepositoryKeys, setSelectedRepositoryKeys] = useState<string[]>(() =>
    decodeChatRepositorySelection(draftRepositoryKey),
  );
  const [selectedProjectId, setSelectedProjectId] = useState(draftProjectId ?? "");
  const promptInputController = usePromptInputController();
  // Stable across keystrokes; the controller object itself is recreated whenever
  // textInput changes, so it must not be an effect dependency.
  const setInput = promptInputController.textInput.setInput;
  const addAttachmentsLabel = intl.formatMessage(replyComposerMessages.addAttachments);
  const sendReplyLabel = intl.formatMessage(replyComposerMessages.sendReply);
  const canQueue = isStreaming && Boolean(turnControls);

  // Sync only when the external draft prop changes (e.g. suggestion chips).
  // Depending on the controller identity or local replyText re-ran this on every
  // keystroke and reset the textarea when draft lagged one render behind.
  useEffect(() => {
    setReplyText(draft);
    setInput(draft);
  }, [draft, setInput]);

  useEffect(() => {
    if (draftRepositoryKey === undefined) {
      return;
    }
    setSelectedRepositoryKeys(decodeChatRepositorySelection(draftRepositoryKey));
  }, [draftRepositoryKey]);

  useEffect(() => {
    if (draftProjectId === undefined) {
      return;
    }
    setSelectedProjectId(draftProjectId);
  }, [draftProjectId]);

  useEffect(() => {
    if (repositoriesIsLoading || repositoriesIsError) {
      return;
    }
    const available = selectedRepositoryKeys.filter((key) =>
      repositories.some((repository) => repository.selectionKey === key),
    );
    if (available.length !== selectedRepositoryKeys.length) {
      setSelectedRepositoryKeys(available);
      onDraftRepositoryChange?.(encodeChatRepositorySelection(available));
    }
  }, [
    onDraftRepositoryChange,
    repositories,
    repositoriesIsError,
    repositoriesIsLoading,
    selectedRepositoryKeys,
  ]);

  useEffect(() => {
    if (projectsIsLoading || projectsIsError) {
      return;
    }
    if (selectedProjectId && !projects.some((project) => project.id === selectedProjectId)) {
      setSelectedProjectId("");
      onDraftProjectChange?.("");
    }
  }, [onDraftProjectChange, projects, projectsIsError, projectsIsLoading, selectedProjectId]);

  const selectedRepositories: ChatRepository[] = selectedRepositoryKeys.flatMap((key) => {
    const repository = repositories.find((candidate) => candidate.selectionKey === key);
    return repository ? [repository] : [];
  });
  const resolvedRepositories: ChatRepository[] =
    selectedRepositories.length > 0
      ? selectedRepositories
      : repositories.length === 1 && repositories[0]
        ? [repositories[0]]
        : [];
  const resolvedRepository: ChatRepository | undefined = resolvedRepositories[0];
  const resolvedProjectId = resolveChatProjectSelection({
    projects,
    selectedProjectId,
    lockedProjectId,
    initialProjectId,
  });
  const projectLocked = Boolean(lockedProjectId) || projects.length === 1;

  const attachments = usePromptInputAttachments();

  const sendReply = async (text: string, files: FileUIPart[]) => {
    const trimmedText = text.trim();
    if ((!trimmedText && files.length === 0) || disabled) return;

    const fileObjects = files.map((file) =>
      dataUrlToFile(
        file.url,
        file.filename || intl.formatMessage(replyComposerMessages.untitledFile),
        file.mediaType,
      ),
    );

    await onSend(trimmedText, fileObjects, {
      projectId: resolvedProjectId || undefined,
      repositoryFullName: resolvedRepository?.fullName,
      repositoryProvider: resolvedRepository?.provider,
      repositoryKeys: resolvedRepositories.map((repository) => repository.selectionKey),
    });
    setReplyText("");
    onDraftChange?.("");
    attachments.clear();
  };

  return (
    <section className="z-20 shrink-0 border-t border-border bg-background p-3">
      <Box centered width="full" maxWidth="detail">
        {turnControls && turnControls.queuedMessages.length > 0 ? (
          <QueuedMessageList
            messages={turnControls.queuedMessages}
            onEdit={turnControls.onEditQueuedMessage}
            onRemove={turnControls.onRemoveQueuedMessage}
          />
        ) : null}
        <PromptInput
          onSubmit={({ text, files }) => sendReply(text, files)}
          className="overflow-hidden rounded-xl border border-border bg-muted-faint text-foreground shadow-resting [&_[data-slot=input-group]]:h-auto [&_[data-slot=input-group]]:rounded-xl [&_[data-slot=input-group]]:border-0 [&_[data-slot=input-group]]:bg-transparent"
        >
          <PromptInputBody>
            {attachments.files.length > 0 && (
              <Box paddingX="1.5u" paddingTop="1.5u">
                <Attachments variant="inline">
                  {attachments.files.map((file) => (
                    <Attachment
                      key={file.id}
                      data={file}
                      onRemove={() => attachments.remove(file.id)}
                    >
                      <AttachmentPreview />
                      <AttachmentInfo />
                      <AttachmentRemove />
                    </Attachment>
                  ))}
                </Attachments>
              </Box>
            )}
            <PromptInputTextarea
              disabled={disabled}
              onChange={(event) => {
                const next = event.currentTarget.value;
                setReplyText(next);
                onDraftChange?.(next);
              }}
              minHeight="line"
              maxHeight="small"
              placeholder={
                canQueue
                  ? intl.formatMessage(replyComposerMessages.queuePlaceholder)
                  : isStreaming
                    ? intl.formatMessage(replyComposerMessages.streamingPlaceholder)
                    : (placeholder ?? intl.formatMessage(replyComposerMessages.defaultPlaceholder))
              }
              rows={1}
            />
          </PromptInputBody>
          <PromptInputFooter className="min-h-10 flex-wrap gap-2 border-0 bg-transparent px-2 pb-2">
            <PromptInputTools className="gap-2 text-sm text-muted-foreground">
              <PromptInputButton
                className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent-muted hover:text-foreground"
                size="icon-sm"
                aria-label={addAttachmentsLabel}
                tooltip={addAttachmentsLabel}
                onClick={() => attachments.openFileDialog()}
              >
                <FileArrowDownIcon className="size-4" />
              </PromptInputButton>
            </PromptInputTools>

            <PromptInputTools className="min-w-0 flex-1 flex-wrap justify-end gap-2 text-sm text-muted-foreground [&_button]:max-w-[min(100%,14rem)] [&_button]:whitespace-normal [&_button]:wrap-anywhere">
              <ProjectSelector
                projects={projects}
                projectsIsError={projectsIsError}
                projectsIsLoading={projectsIsLoading}
                selectedProjectId={resolvedProjectId}
                locked={projectLocked}
                lockedProjectName={lockedProjectName}
                onSelectProject={(projectId) => {
                  setSelectedProjectId(projectId);
                  onDraftProjectChange?.(projectId);
                }}
                triggerStyle="prompt-input"
              />
              <RepositorySelector
                repositories={repositories}
                repositoriesIsError={repositoriesIsError}
                repositoriesIsLoading={repositoriesIsLoading}
                selectedRepositoryKeys={resolvedRepositories.map(
                  (repository) => repository.selectionKey,
                )}
                projectRepositoryKeys={projectRepositoryKeys}
                onSelectedRepositoryKeysChange={(keys) => {
                  setSelectedRepositoryKeys(keys);
                  onDraftRepositoryChange?.(encodeChatRepositorySelection(keys));
                }}
                triggerStyle="prompt-input"
              />
              {isStreaming && turnControls ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  shape="pill"
                  pending={turnControls.isStopping}
                  pendingLabel={<FormattedMessage {...replyComposerMessages.stopping} />}
                  onClick={turnControls.onStop}
                >
                  <StopIcon data-icon="inline-start" weight="fill" />
                  <FormattedMessage {...replyComposerMessages.stop} />
                </Button>
              ) : null}
              <PromptInputSubmit
                size="sm"
                disabled={(!replyText.trim() && attachments.files.length === 0) || disabled}
                className="shrink-0 rounded-full bg-primary-solid text-primary-foreground hover:bg-primary-solid-hover"
                aria-label={sendReplyLabel}
                tooltip={{
                  content: sendReplyLabel,
                  shortcut: "Enter",
                }}
              >
                <PaperPlaneTiltIcon />
                <FormattedMessage {...replyComposerMessages.send} />
              </PromptInputSubmit>
            </PromptInputTools>
          </PromptInputFooter>
        </PromptInput>
      </Box>
    </section>
  );
}

function QueuedMessageList({
  messages,
  onEdit,
  onRemove,
}: {
  messages: QueuedChatMessageView[];
  onEdit: (messageId: string) => void;
  onRemove: (messageId: string) => void;
}) {
  const intl = useIntl();
  const editLabel = intl.formatMessage(replyComposerMessages.editQueued);
  const removeLabel = intl.formatMessage(replyComposerMessages.removeQueued);

  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="0.75u"
      paddingBottom="1u"
      aria-label={intl.formatMessage(replyComposerMessages.queuedHeading)}
    >
      <Box tagName="p" paddingX="0.5u" textSize="xsmall" textWeight="medium" textTone="subtle">
        <FormattedMessage {...replyComposerMessages.queuedHeading} />
      </Box>
      <List ordered spacing="0.75u">
        {messages.map((message) => (
          <Box
            tagName="li"
            key={message.id}
            display="flex"
            alignY="center"
            spacing="1u"
            borderRadius="medium"
            border="standard"
            borderStyle="dashed"
            paddingX="1.5u"
            paddingY="0.75u"
            textSize="small"
            textTone="subtle"
          >
            <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
              {message.text}
            </Text>
            {message.fileCount > 0 ? (
              <Text tagName="span" flexSize="fixed" size="xsmall">
                <FormattedMessage
                  {...replyComposerMessages.queuedFiles}
                  values={{ count: message.fileCount }}
                />
              </Text>
            ) : null}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={editLabel}
                    onClick={() => onEdit(message.id)}
                  />
                }
              >
                <PencilSimpleIcon />
              </TooltipTrigger>
              <TooltipContent>{editLabel}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={removeLabel}
                    onClick={() => onRemove(message.id)}
                  />
                }
              >
                <XIcon />
              </TooltipTrigger>
              <TooltipContent>{removeLabel}</TooltipContent>
            </Tooltip>
          </Box>
        ))}
      </List>
    </Box>
  );
}

type ReplyComposerProps = Omit<
  ReplyComposerViewProps,
  | "repositories"
  | "repositoriesIsError"
  | "repositoriesIsLoading"
  | "projects"
  | "projectsIsError"
  | "projectsIsLoading"
> & {
  organizationSlug: string;
  inboxApi?: InboxApi;
};

export const ReplyComposer = memo(function ReplyComposer({
  organizationSlug,
  inboxApi: injectedInboxApi,
  draft,
  draftProjectId,
  draftRepositoryKey,
  onDraftProjectChange,
  onDraftRepositoryChange,
  ...viewProps
}: ReplyComposerProps) {
  const { client: goSvcClient, loading: accessTokenLoading } = useGoSvcClient();
  const inboxApi = useMemo(
    () =>
      injectedInboxApi ?? createInboxApi(apiClient, goSvcClient.conversation, goSvcClient.devTools),
    [goSvcClient, injectedInboxApi],
  );
  const repositoriesQuery = useQuery({
    queryKey: ["chat-repositories", organizationSlug],
    // Without the token Bitbucket would be left out, and the shorter list cached.
    enabled: !accessTokenLoading,
    queryFn: () => inboxApi.listChatRepositories(organizationSlug),
  });
  const nativeProjectsQuery = useQuery({
    queryKey: ["chat-composer-projects", organizationSlug, "native"],
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Failed to load projects"), { cause: error });
      }
    },
  });
  const tmsProjectsQuery = useTmsLiveProjects(organizationSlug);
  const projects = buildChatProjectOptions({
    nativeProjects: nativeProjectsQuery.data ?? [],
    tmsProjects: tmsProjectsQuery.data ?? [],
  });
  const projectsIsLoading = nativeProjectsQuery.isLoading || tmsProjectsQuery.isLoading;
  const projectsIsError = nativeProjectsQuery.isError;
  const composerProjectId = resolveChatProjectSelection({
    projects,
    selectedProjectId: draftProjectId ?? "",
    lockedProjectId: viewProps.lockedProjectId ?? null,
    initialProjectId: viewProps.initialProjectId ?? null,
  });
  const projectRepositoriesQuery = useQuery({
    queryKey: ["project-repositories", organizationSlug, composerProjectId, "chat-keys"],
    enabled: Boolean(composerProjectId),
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].repositories.$get({
        param: { organizationSlug, projectId: composerProjectId },
      });
      if (response.status !== 200) {
        return [];
      }
      const body = await response.json();
      return body.projectRepositories.source === "project"
        ? body.projectRepositories.repositories.map((repository) =>
            chatRepositorySelectionKey(repository.provider, repository.fullName),
          )
        : [];
    },
  });

  return (
    <PromptInputProvider initialInput={draft ?? ""}>
      <ReplyComposerView
        {...viewProps}
        draft={draft}
        draftProjectId={draftProjectId}
        draftRepositoryKey={draftRepositoryKey}
        onDraftProjectChange={onDraftProjectChange}
        onDraftRepositoryChange={onDraftRepositoryChange}
        projectRepositoryKeys={projectRepositoriesQuery.data ?? []}
        projects={projects}
        projectsIsError={projectsIsError}
        projectsIsLoading={projectsIsLoading}
        repositories={repositoriesQuery.data ?? []}
        repositoriesIsError={repositoriesQuery.isError}
        repositoriesIsLoading={repositoriesQuery.isLoading}
      />
    </PromptInputProvider>
  );
});
