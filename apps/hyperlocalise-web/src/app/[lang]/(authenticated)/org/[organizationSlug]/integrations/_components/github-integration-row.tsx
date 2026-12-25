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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { GitBranchIcon, ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { siGithub } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type DoneMarkState, useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { type FailureNoticeState, useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyP } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { createApiClient } from "@/lib/api-client";
import { cn } from "@/lib/primitives/cn";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";

import {
  getGithubConnectErrorMessage,
  githubIntegrationRowMessages,
} from "./github-integration-row.messages";
import { RepositoryAutomationSettingsAction } from "./repository-automation-settings-action";

const api = createApiClient();

type GitHubIntegrationRowProps = {
  organizationSlug: string;
  isLast?: boolean;
  userCanManage: boolean;
};

type GitHubInstallation = {
  githubInstallationId: string;
  accountLogin: string | null;
  accountType: string | null;
  repositoryCount?: number;
  enabledRepositoryCount?: number;
};

type GitHubRepository = {
  githubRepositoryId: string;
  fullName: string;
  private: boolean;
  archived: boolean;
  defaultBranch: string | null;
  enabled: boolean;
  /** Projects that link this repository for String Context. */
  linkedProjects?: { id: string; name: string }[];
};

function useGitHubInstallation(organizationSlug: string) {
  return useQuery({
    queryKey: ["github-installation", organizationSlug],
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"].$get({
        param: { organizationSlug },
      });
      if (!res.ok) {
        throw new Error("Couldn't fetch GitHub installation");
      }
      const data = await res.json();
      return data.installation as GitHubInstallation | null;
    },
  });
}

function useGitHubRepositories(organizationSlug: string, enabled: boolean) {
  return useQuery({
    queryKey: ["github-installation-repositories", organizationSlug],
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"][
        "repositories"
      ].$get({
        param: { organizationSlug },
        query: {},
      });
      if (!res.ok) {
        throw new Error("Couldn't fetch GitHub repositories");
      }
      const data = await res.json();
      return data.repositories as GitHubRepository[];
    },
    enabled,
  });
}

function useInstallUrl(organizationSlug: string) {
  return useQuery({
    queryKey: ["github-install-url", organizationSlug],
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"][
        "install-url"
      ].$get({
        param: { organizationSlug },
      });
      if (!res.ok) {
        throw new Error("Couldn't get install URL");
      }
      const data = await res.json();
      return data.url;
    },
    enabled: false,
  });
}

function useSyncRepositories(
  organizationSlug: string,
  intl: IntlShape,
  failure: FailureNoticeState,
  done: DoneMarkState,
) {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"][
        "repositories"
      ].sync.$post({
        param: { organizationSlug },
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "sync_failed" }));
        throw new Error("error" in error ? String(error.error) : "Sync failed");
      }
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["github-installation", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: ["github-installation-repositories", organizationSlug],
        }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.updated), "refresh");
    },
    onError: (error) => {
      failure.show(intl.formatMessage(githubIntegrationRowMessages.refreshFailed), error);
    },
  });
}

function useUpdateRepositories(
  organizationSlug: string,
  intl: IntlShape,
  failure: FailureNoticeState,
  done: DoneMarkState,
) {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: failure.clear,
    mutationFn: async (enabledRepositoryIds: string[]) => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"][
        "repositories"
      ].$patch({
        param: { organizationSlug },
        json: { enabledRepositoryIds },
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "update_failed" }));
        throw new Error("error" in error ? String(error.error) : "Update failed");
      }
      const data = await res.json();
      return data.repositories as GitHubRepository[];
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["github-installation", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: ["github-installation-repositories", organizationSlug],
        }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.saved), "repositories");
    },
    onError: (error) => {
      failure.show(intl.formatMessage(githubIntegrationRowMessages.updateFailed), error);
    },
  });
}

function useDisconnectInstallation(
  organizationSlug: string,
  intl: IntlShape,
  failure: FailureNoticeState,
  done: DoneMarkState,
) {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"].$delete({
        param: { organizationSlug },
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "unknown_error" }));
        throw new Error("error" in error ? String(error.error) : "Disconnect failed");
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["github-installation", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: ["github-installation-repositories", organizationSlug],
        }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(githubIntegrationRowMessages.disconnectFailed), error);
    },
  });
}

export function GitHubIntegrationRow({
  organizationSlug,
  isLast = false,
  userCanManage,
}: GitHubIntegrationRowProps) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const {
    data: installation,
    isLoading,
    isError,
    error,
    refetch: refetchInstallation,
  } = useGitHubInstallation(organizationSlug);

  const handledGithubConnectedRef = useRef(false);
  const handledGithubErrorRef = useRef(false);

  useEffect(() => {
    const errorCode = searchParams?.get("error");
    if (!errorCode || handledGithubErrorRef.current) {
      return;
    }

    handledGithubErrorRef.current = true;

    const url = new URL(window.location.href);
    url.searchParams.delete("error");
    window.history.replaceState(null, "", url.toString());

    failure.show(
      intl.formatMessage(githubIntegrationRowMessages.connectFailed),
      getGithubConnectErrorMessage(intl, errorCode),
    );
  }, [failure, intl, searchParams]);

  useEffect(() => {
    if (searchParams?.get("github_connected") !== "1" || handledGithubConnectedRef.current) {
      return;
    }

    handledGithubConnectedRef.current = true;

    const url = new URL(window.location.href);
    url.searchParams.delete("github_connected");
    window.history.replaceState(null, "", url.toString());

    void (async () => {
      await refetchInstallation();
      await queryClient.invalidateQueries({
        queryKey: ["github-installation-repositories", organizationSlug],
      });
      setExpanded(true);
      done.show(intl.formatMessage(doneMarkMessages.connected));
    })();
  }, [done, intl, organizationSlug, queryClient, refetchInstallation, searchParams]);

  const { data: repositories = [], isLoading: isLoadingRepositories } = useGitHubRepositories(
    organizationSlug,
    Boolean(installation),
  );
  const { refetch: getInstallUrl, isFetching: isCreatingInstallUrl } =
    useInstallUrl(organizationSlug);
  const syncRepositories = useSyncRepositories(organizationSlug, intl, failure, done);
  const updateRepositories = useUpdateRepositories(organizationSlug, intl, failure, done);
  const disconnect = useDisconnectInstallation(organizationSlug, intl, failure, done);
  const [query, setQuery] = useState("");
  const [selectedRepositoryIds, setSelectedRepositoryIds] = useState<Set<string> | null>(null);

  const effectiveSelection = useMemo(() => {
    if (selectedRepositoryIds) {
      return selectedRepositoryIds;
    }

    return new Set(
      repositories
        .filter((repository) => repository.enabled)
        .map((repository) => repository.githubRepositoryId),
    );
  }, [repositories, selectedRepositoryIds]);
  const selectionChanged = useMemo(
    () =>
      repositories.some(
        (repository) =>
          effectiveSelection.has(repository.githubRepositoryId) !== repository.enabled,
      ),
    [effectiveSelection, repositories],
  );

  const filteredRepositories = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return repositories;
    }

    return repositories.filter((repository) =>
      repository.fullName.toLowerCase().includes(normalizedQuery),
    );
  }, [query, repositories]);

  const handleConnect = useCallback(async () => {
    failure.clear();
    const { data: url } = await getInstallUrl();
    if (url) {
      window.location.href = url;
    } else {
      failure.show(intl.formatMessage(githubIntegrationRowMessages.installUrlFailedToast));
    }
  }, [failure, getInstallUrl, intl]);

  const toggleRepository = useCallback(
    (repositoryId: string) => {
      const next = new Set(effectiveSelection);
      if (next.has(repositoryId)) {
        next.delete(repositoryId);
      } else {
        next.add(repositoryId);
      }
      setSelectedRepositoryIds(next);
    },
    [effectiveSelection],
  );

  const handleEnableSelected = useCallback(() => {
    updateRepositories.mutate([...effectiveSelection], {
      onSuccess: () => setSelectedRepositoryIds(null),
    });
  }, [effectiveSelection, updateRepositories]);

  const handleEnableAll = useCallback(() => {
    const allRepositoryIds = repositories.map((repository) => repository.githubRepositoryId);
    updateRepositories.mutate(allRepositoryIds);
    setSelectedRepositoryIds(new Set(allRepositoryIds));
  }, [repositories, updateRepositories]);

  const installationSettingsUrl =
    installation?.accountType === "Organization" && installation.accountLogin
      ? `https://github.com/organizations/${installation.accountLogin}/settings/installations/${installation.githubInstallationId}`
      : installation
        ? `https://github.com/settings/installations/${installation.githubInstallationId}`
        : null;

  const connected = Boolean(installation);
  const hasEnabledRepositories =
    (installation?.enabledRepositoryCount ??
      repositories.filter((repository) => repository.enabled).length) > 0;

  const description = useMemo(() => {
    if (!installation) {
      return intl.formatMessage(githubIntegrationRowMessages.disconnectedDescription);
    }

    const repoSummary = intl.formatMessage(githubIntegrationRowMessages.repoSummary, {
      enabledCount: installation.enabledRepositoryCount ?? 0,
      totalCount: installation.repositoryCount ?? repositories.length,
    });

    return installation.accountLogin
      ? intl.formatMessage(githubIntegrationRowMessages.connectedAsDescription, {
          accountLogin: installation.accountLogin,
          repoSummary,
        })
      : intl.formatMessage(githubIntegrationRowMessages.connectedDescription, { repoSummary });
  }, [installation, intl, repositories.length]);

  const action = !userCanManage
    ? connected
      ? "view-only"
      : "view-only"
    : connected
      ? "manage"
      : "connect";

  return (
    <IntegrationRow
      name={intl.formatMessage(githubIntegrationRowMessages.name)}
      description={description}
      icon={<SimpleBrandIcon icon={siGithub} colored={hasEnabledRepositories} />}
      iconMuted={!hasEnabledRepositories}
      action={action}
      failure={failure.notice}
      done={done.markAt()}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onConnect={() => void handleConnect()}
      isConnecting={isCreatingInstallUrl}
      isLoading={isLoading}
      isLast={isLast}
    >
      {isLoading ? (
        <Skeleton shape="control" height={24} />
      ) : isError ? (
        <Rows spacing="1.5u">
          <TypographyP size="small" tone="critical">
            {error instanceof Error
              ? error.message
              : intl.formatMessage(githubIntegrationRowMessages.loadError)}
          </TypographyP>
          <Button variant="outline" size="sm" onClick={() => void refetchInstallation()}>
            <FormattedMessage {...githubIntegrationRowMessages.retry} />
          </Button>
        </Rows>
      ) : connected ? (
        <Rows spacing="3u">
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            {installationSettingsUrl ? (
              <Button
                variant="outline"
                size="sm"
                render={
                  <a href={installationSettingsUrl} target="_blank" rel="noopener noreferrer" />
                }
              >
                <FormattedMessage {...githubIntegrationRowMessages.manageAccessOnGitHub} />
              </Button>
            ) : null}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => syncRepositories.mutate()}
                    pending={syncRepositories.isPending}
                    done={done.labelAt("refresh")}
                    pendingLabel={
                      <FormattedMessage {...githubIntegrationRowMessages.refreshingRepoList} />
                    }
                  />
                }
              >
                <ArrowClockwiseIcon className="size-4" data-icon="inline-start" />
                <FormattedMessage {...githubIntegrationRowMessages.refreshRepoList} />
              </TooltipTrigger>
              <TooltipContent>
                {intl.formatMessage(githubIntegrationRowMessages.refreshRepoListTitle)}
              </TooltipContent>
            </Tooltip>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                disconnect.mutate(undefined, {
                  onSuccess: () => setExpanded(false),
                })
              }
              pending={disconnect.isPending}
              pendingLabel={<FormattedMessage {...githubIntegrationRowMessages.disconnecting} />}
            >
              <FormattedMessage {...githubIntegrationRowMessages.disconnect} />
            </Button>
          </Row>

          <Rows spacing="1.5u">
            <Row spacing="1u" collapseBelow="medium">
              <Box minWidth="0" flexSize="grow">
                <SearchField
                  value={query}
                  onValueChange={setQuery}
                  label={intl.formatMessage(
                    githubIntegrationRowMessages.searchRepositoriesAriaLabel,
                  )}
                  placeholder={intl.formatMessage(
                    githubIntegrationRowMessages.searchRepositoriesPlaceholder,
                  )}
                />
              </Box>
              {done.markAt("repositories")}
              {selectionChanged ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleEnableSelected}
                  disabled={updateRepositories.isPending || repositories.length === 0}
                >
                  <FormattedMessage
                    {...githubIntegrationRowMessages.enableSelected}
                    values={{ count: effectiveSelection.size }}
                  />
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={handleEnableAll}
                disabled={
                  updateRepositories.isPending ||
                  repositories.length === 0 ||
                  effectiveSelection.size === repositories.length
                }
              >
                <FormattedMessage {...githubIntegrationRowMessages.enableAll} />
              </Button>
            </Row>
            <Box overflow="hidden" borderRadius="medium" border="standard" background="surface">
              <div className="grid grid-cols-[48px_minmax(0,1fr)_120px_260px] border-b border-border bg-muted-faint text-xs font-medium tracking-wide text-muted-foreground uppercase">
                <Box paddingX="2u" paddingY="1.5u">
                  <VisuallyHidden>
                    <FormattedMessage {...githubIntegrationRowMessages.enabledColumnSrOnly} />
                  </VisuallyHidden>
                </Box>
                <Box paddingX="2u" paddingY="1.5u">
                  <FormattedMessage {...githubIntegrationRowMessages.repositoriesColumn} />
                </Box>
                <Box paddingX="2u" paddingY="1.5u">
                  <FormattedMessage {...githubIntegrationRowMessages.branchColumn} />
                </Box>
                <Box paddingX="2u" paddingY="1.5u" textAlign="end">
                  <FormattedMessage {...githubIntegrationRowMessages.actionColumn} />
                </Box>
              </div>
              {isLoadingRepositories ? (
                <Box padding="2u">
                  <Skeleton shape="control" height={10} />
                </Box>
              ) : filteredRepositories.length > 0 ? (
                filteredRepositories.map((repository) => {
                  const checked = effectiveSelection.has(repository.githubRepositoryId);
                  return (
                    <label
                      key={repository.githubRepositoryId}
                      className={cn(
                        "grid min-h-12 cursor-pointer grid-cols-[48px_minmax(0,1fr)_120px_260px] items-center border-b border-border text-sm transition-colors last:border-b-0 hover:bg-accent-muted",
                        checked && "bg-muted/30",
                      )}
                    >
                      <Box paddingX="2u">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRepository(repository.githubRepositoryId)}
                          className="size-4 rounded-sm border-input accent-foreground"
                          aria-label={intl.formatMessage(
                            githubIntegrationRowMessages.enableRepositoryAriaLabel,
                            { repositoryFullName: repository.fullName },
                          )}
                        />
                      </Box>
                      <Box
                        display="flex"
                        flexDirection="column"
                        spacing="0.25u"
                        minWidth="0"
                        paddingX="2u"
                      >
                        <Row spacing="1u" alignY="center">
                          <SimpleBrandIcon
                            icon={siGithub}
                            colored={checked}
                            className="size-4 shrink-0"
                          />
                          <Text tagName="span" lineClamp={1} size="inherit">
                            {repository.fullName}
                          </Text>
                          {repository.private ? (
                            <Badge variant="secondary">
                              <FormattedMessage {...githubIntegrationRowMessages.privateBadge} />
                            </Badge>
                          ) : null}
                          {repository.archived ? (
                            <Badge variant="secondary">
                              <FormattedMessage {...githubIntegrationRowMessages.archivedBadge} />
                            </Badge>
                          ) : null}
                        </Row>
                        {repository.linkedProjects && repository.linkedProjects.length > 0 ? (
                          <p className="flex min-w-0 flex-wrap items-center gap-x-1 ps-6 text-xs text-muted-foreground">
                            <FormattedMessage {...githubIntegrationRowMessages.usedByProjects} />
                            {repository.linkedProjects.slice(0, 3).map((project, index) => (
                              <Box
                                tagName="span"
                                key={project.id}
                                display="inline-flex"
                                minWidth="0"
                                alignY="center"
                              >
                                <a
                                  href={`/org/${organizationSlug}/projects/${encodeURIComponent(project.id)}/settings?section=repositories`}
                                  className="max-w-40 truncate underline-offset-2 hover:text-foreground hover:underline"
                                >
                                  {project.name}
                                </a>
                                {index < Math.min(repository.linkedProjects!.length, 3) - 1
                                  ? ","
                                  : null}
                              </Box>
                            ))}
                            {repository.linkedProjects.length > 3 ? (
                              <FormattedMessage
                                {...githubIntegrationRowMessages.usedByMoreProjects}
                                values={{ count: repository.linkedProjects.length - 3 }}
                              />
                            ) : null}
                          </p>
                        ) : null}
                      </Box>
                      <Box
                        display="flex"
                        minWidth="0"
                        alignY="center"
                        spacing="1u"
                        paddingX="2u"
                        textTone="subtle"
                      >
                        <GitBranchIcon className="size-4" />
                        <Text tagName="span" lineClamp={1} size="inherit">
                          {repository.defaultBranch ??
                            intl.formatMessage(githubIntegrationRowMessages.defaultBranchFallback)}
                        </Text>
                      </Box>
                      <Box
                        paddingX="2u"
                        onClick={(event) => event.preventDefault()}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        <Row
                          spacing="1u"
                          alignX="end"
                          alignY="center"
                          wrap="wrap"
                          constrainChildren={false}
                        >
                          <RepositoryAutomationSettingsAction
                            organizationSlug={organizationSlug}
                            githubRepositoryId={repository.githubRepositoryId}
                            repositoryFullName={repository.fullName}
                            enabled={checked}
                            archived={repository.archived}
                            userCanManage={userCanManage}
                          />
                        </Row>
                      </Box>
                    </label>
                  );
                })
              ) : (
                <Box paddingX="2u" paddingY="3u" textSize="small" textTone="subtle">
                  {repositories.length === 0 ? (
                    <FormattedMessage {...githubIntegrationRowMessages.noRepositoriesAvailable} />
                  ) : (
                    <FormattedMessage {...githubIntegrationRowMessages.noRepositoriesMatchSearch} />
                  )}
                </Box>
              )}
            </Box>
          </Rows>
        </Rows>
      ) : null}
    </IntegrationRow>
  );
}
