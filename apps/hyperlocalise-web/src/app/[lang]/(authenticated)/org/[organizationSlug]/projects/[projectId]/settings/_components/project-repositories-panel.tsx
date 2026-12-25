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
"use client";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Column } from "@/components/ui/layout/column";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  GitBranchIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List, ListItem } from "@/components/ui/list";

import {
  chatRepositorySelectionKey,
  type ChatRepository,
  type ChatRepositoryProvider,
} from "@/packages/inbox/following-conversations/chat-repository";
import { listConnectedRepositories } from "../../../../_components/connected-repositories";
import { RepositoryProviderIcon } from "../../../../_components/repository-provider-icon";
import { projectRepositoriesPanelMessages as messages } from "./project-repositories-panel.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

/** Matches the server's limit. */
const MAX_PROJECT_REPOSITORIES = 10;

const PROVIDER_ORDER: ChatRepositoryProvider[] = ["github", "gitlab", "bitbucket"];

type DraftRepository = {
  provider: ChatRepositoryProvider;
  fullName: string;
  label: string;
  pathHint: string;
};

function repositorySearch(repository: { provider: ChatRepositoryProvider; fullName: string }) {
  return { label: repository.fullName, keywords: [repository.provider] };
}

function draftKey(repository: { provider: ChatRepositoryProvider; fullName: string }) {
  return chatRepositorySelectionKey(repository.provider, repository.fullName);
}

function sameDraft(left: DraftRepository[], right: DraftRepository[]) {
  return (
    left.length === right.length &&
    left.every(
      (repository, index) =>
        draftKey(repository) === draftKey(right[index]!) &&
        repository.label.trim() === right[index]!.label.trim() &&
        repository.pathHint.trim() === right[index]!.pathHint.trim(),
    )
  );
}

export function projectRepositoriesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-repositories", organizationSlug, projectId] as const;
}

export function ProjectRepositoriesPanel({
  organizationSlug,
  projectId,
  canManage,
  onDirtyChange,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client: goSvcClient, loading: accessTokenLoading } = useGoSvcClient();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draft, setDraft] = useState<DraftRepository[] | null>(null);

  const projectRepositoriesQuery = useQuery({
    queryKey: projectRepositoriesQueryKey(organizationSlug, projectId),
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].repositories.$get({ param: { organizationSlug, projectId } });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.loadFailed));
      }
      return (await response.json()).projectRepositories;
    },
  });

  const connectedRepositoriesQuery = useQuery({
    queryKey: ["chat-repositories", organizationSlug],
    // Without the token Bitbucket would be left out, and the shorter list cached.
    enabled: !accessTokenLoading,
    queryFn: () => listConnectedRepositories(apiClient, goSvcClient.devTools, organizationSlug),
  });

  const saved = useMemo<DraftRepository[]>(() => {
    const data = projectRepositoriesQuery.data;
    if (!data || data.source !== "project") {
      return [];
    }
    return data.repositories.map((repository) => ({
      provider: repository.provider,
      fullName: repository.fullName,
      label: repository.label ?? "",
      pathHint: repository.pathHint ?? "",
    }));
  }, [projectRepositoriesQuery.data]);

  const rows = draft ?? saved;
  const dirty = draft !== null && !sameDraft(draft, saved);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const done = useDoneMark();
  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (repositories: DraftRepository[]) => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].repositories.$put({
        param: { organizationSlug, projectId },
        json: {
          repositories: repositories.map((repository) => ({
            provider: repository.provider,
            fullName: repository.fullName,
            label: repository.label.trim() || null,
            pathHint: repository.pathHint.trim() || null,
          })),
        },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.saveFailed));
      }
      return (await response.json()).projectRepositories;
    },
    onSuccess: (projectRepositories) => {
      queryClient.setQueryData(
        projectRepositoriesQueryKey(organizationSlug, projectId),
        projectRepositories,
      );
      setDraft(null);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const linkedKeys = new Set(rows.map(draftKey));
  const addable = (connectedRepositoriesQuery.data ?? []).filter(
    (repository) => !linkedKeys.has(repository.selectionKey),
  );
  const addableGroups = PROVIDER_ORDER.map((provider) => ({
    provider,
    repositories: addable.filter((repository) => repository.provider === provider),
  })).filter((group) => group.repositories.length > 0);
  const atLimit = rows.length >= MAX_PROJECT_REPOSITORIES;
  const editable = canManage && projectRepositoriesQuery.data?.editable !== false;

  function update(next: DraftRepository[]) {
    setDraft(next);
  }

  function addRepository(repository: ChatRepository) {
    update([
      ...rows,
      { provider: repository.provider, fullName: repository.fullName, label: "", pathHint: "" },
    ]);
    setPickerOpen(false);
  }

  function move(index: number, offset: -1 | 1) {
    const next = [...rows];
    const target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    update(next);
  }

  function patch(index: number, change: Partial<DraftRepository>) {
    update(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...change } : row)));
  }

  const workspaceFallback =
    projectRepositoriesQuery.data?.source === "workspace"
      ? projectRepositoriesQuery.data.repositories
      : [];

  return (
    <Rows tagName="section" spacing="3u">
      <ProjectSettingsSectionHeading
        icon={GitBranchIcon}
        tone="spruce"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
        actions={
          editable ? (
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    disabled={atLimit || connectedRepositoriesQuery.isLoading}
                  />
                }
              >
                <PlusIcon className="size-4" />
                <FormattedMessage {...messages.addRepository} />
              </PopoverTrigger>
              <PopoverContent align="end" width="lg" padding="0" sideOffset={4}>
                <Command>
                  <CommandInput placeholder={intl.formatMessage(messages.searchRepositories)} />
                  <CommandList>
                    <CommandItems
                      items={addableGroups}
                      search={(group) => group.repositories.map(repositorySearch)}
                    >
                      {(group) => (
                        <CommandGroup key={group.provider}>
                          <CommandItems items={group.repositories} search={repositorySearch}>
                            {(repository) => (
                              <CommandItem
                                key={repository.selectionKey}
                                value={repository.selectionKey}
                                onSelect={() => addRepository(repository)}
                              >
                                <RepositoryProviderIcon
                                  provider={repository.provider}
                                  className="size-4"
                                />
                                <Text
                                  tagName="span"
                                  minWidth="0"
                                  flexSize="grow"
                                  lineClamp={1}
                                  size="inherit"
                                >
                                  {repository.fullName}
                                </Text>
                              </CommandItem>
                            )}
                          </CommandItems>
                        </CommandGroup>
                      )}
                    </CommandItems>
                  </CommandList>
                  <CommandEmpty>
                    {connectedRepositoriesQuery.isError ? (
                      <FormattedMessage {...messages.repositoriesUnavailable} />
                    ) : (
                      <FormattedMessage {...messages.noMoreRepositories} />
                    )}
                  </CommandEmpty>
                </Command>
              </PopoverContent>
            </Popover>
          ) : null
        }
      />

      {projectRepositoriesQuery.isLoading ? (
        <Rows spacing="1u">
          <Skeleton shape="control" height={16} width="full" />
          <Skeleton shape="control" height={16} width="full" />
        </Rows>
      ) : projectRepositoriesQuery.isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={() => void projectRepositoriesQuery.refetch()}
        />
      ) : rows.length === 0 ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              {workspaceFallback.length > 0 ? (
                <FormattedMessage
                  {...messages.emptyWorkspaceFallback}
                  values={{
                    count: workspaceFallback.length,
                    repositories: workspaceFallback
                      .slice(0, 3)
                      .map((repository) => repository.fullName)
                      .join(", "),
                  }}
                />
              ) : (
                <FormattedMessage {...messages.emptyNoFallback} />
              )}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <List ordered spacing="1u">
          {rows.map((repository, index) => (
            <ListItem key={draftKey(repository)}>
              <Box
                display="flex"
                flexDirection="column"
                spacing="1u"
                borderRadius="medium"
                border="standard"
                background="canvas"
                padding="1.5u"
              >
                <Row spacing="1u" alignY="center">
                  <Column
                    tagName="span"
                    width="1.25rem"
                    alignY="center"
                    textAlign="center"
                    textNumeric="tabular"
                    textSize="xsmall"
                    textTone="subtle"
                  >
                    {index + 1}
                  </Column>
                  <RepositoryProviderIcon
                    provider={repository.provider}
                    className="size-4 shrink-0"
                  />
                  <Text
                    tagName="span"
                    minWidth="0"
                    flexSize="grow"
                    lineClamp={1}
                    size="small"
                    weight="medium"
                  >
                    {repository.fullName}
                  </Text>
                  {index === 0 ? (
                    <Badge variant="outline" weight="regular">
                      <FormattedMessage {...messages.searchedFirst} />
                    </Badge>
                  ) : null}
                  {editable ? (
                    <Box display="flex" flexSize="fixed" alignY="center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={index === 0}
                        aria-label={intl.formatMessage(messages.moveUp, {
                          repository: repository.fullName,
                        })}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUpIcon className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={index === rows.length - 1}
                        aria-label={intl.formatMessage(messages.moveDown, {
                          repository: repository.fullName,
                        })}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDownIcon className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={intl.formatMessage(messages.remove, {
                          repository: repository.fullName,
                        })}
                        onClick={() => update(rows.filter((_, rowIndex) => rowIndex !== index))}
                      >
                        <TrashIcon className="size-4" />
                      </Button>
                    </Box>
                  ) : null}
                </Row>
                <div className="grid gap-2 ps-7 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
                  <Input
                    value={repository.label}
                    maxLength={40}
                    disabled={!editable}
                    placeholder={intl.formatMessage(messages.labelPlaceholder)}
                    aria-label={intl.formatMessage(messages.labelAria, {
                      repository: repository.fullName,
                    })}
                    onChange={(event) => patch(index, { label: event.currentTarget.value })}
                  />
                  <Input
                    value={repository.pathHint}
                    maxLength={255}
                    disabled={!editable}
                    placeholder={intl.formatMessage(messages.pathHintPlaceholder)}
                    aria-label={intl.formatMessage(messages.pathHintAria, {
                      repository: repository.fullName,
                    })}
                    onChange={(event) => patch(index, { pathHint: event.currentTarget.value })}
                  />
                </div>
              </Box>
            </ListItem>
          ))}
        </List>
      )}

      {rows.length > 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.orderHelp} />
        </TypographyP>
      ) : null}

      {/* Save stays a moment after saving, to say that it did. */}
      {editable && (dirty || done.labelAt()) ? (
        <Row spacing="1u" alignX="end">
          {dirty ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => {
                setDraft(null);
                failure.clear();
              }}
            >
              <FormattedMessage {...messages.discard} />
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            pending={saveMutation.isPending}
            done={done.labelAt()}
            disabled={!dirty}
            onClick={() => saveMutation.mutate(rows)}
          >
            <FormattedMessage {...messages.save} />
          </Button>
        </Row>
      ) : null}
      {failure.notice}
    </Rows>
  );
}
