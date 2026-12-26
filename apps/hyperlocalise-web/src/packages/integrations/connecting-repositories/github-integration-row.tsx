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

import { useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import { GitBranchIcon, ArrowClockwiseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { siGithub } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyP } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/primitives/cn";
import type { AccountSyncs } from "@/packages/integrations/browsing-integrations/connection-state";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { PanelActions } from "@/packages/integrations/browsing-integrations/panel-actions";

import {
  getGithubConnectErrorMessage,
  githubIntegrationRowMessages,
} from "./github-integration-row.messages";

export type GitHubInstallation = {
  githubInstallationId: string;
  accountLogin: string | null;
  accountType: string | null;
  repositoryCount?: number;
  enabledRepositoryCount?: number;
};

export type GitHubRepository = {
  githubRepositoryId: string;
  fullName: string;
  private: boolean;
  archived: boolean;
  defaultBranch: string | null;
  enabled: boolean;
  /** Projects that link this repository for String Context. */
  linkedProjects?: { id: string; name: string }[];
};

/** How GitHub sent people back after they went there to connect it. */
export type GitHubConnectResult = { connected: true } | { connected: false; errorCode: string };

/** The workspace's GitHub installation, and which of its repositories we may use. */
export function GitHubIntegrationRow({
  installation,
  repositories,
  isLoading,
  loadError,
  isLoadingRepositories,
  canManage,
  connectResult,
  expanded,
  onExpandedChange,
  onConnect,
  onRetry,
  onRefresh,
  onEnableRepositories,
  onDisconnect,
  renderProjectLink,
  renderAutomation,
  syncs,
}: {
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  installation: GitHubInstallation | null;
  repositories: readonly GitHubRepository[];
  isLoading: boolean;
  /** Why the installation did not load. */
  loadError: Error | null;
  isLoadingRepositories: boolean;
  canManage: boolean;
  /** Set when people have just come back from GitHub. */
  connectResult: GitHubConnectResult | null;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** Leaves for GitHub. Rejects when that address did not load. */
  onConnect: () => Promise<void>;
  /** Loads the installation again. */
  onRetry: () => void;
  /** Asks GitHub for the list of repositories. Rejects with the reason. */
  onRefresh: () => Promise<void>;
  /** Turns these repositories on and all others off. Rejects with the reason. */
  onEnableRepositories: (githubRepositoryIds: string[]) => Promise<void>;
  /** Rejects with the reason. */
  onDisconnect: () => Promise<void>;
  /** The link to a project that uses a repository. */
  renderProjectLink: (link: {
    projectId: string;
    className: string;
    children: ReactNode;
  }) => ReactNode;
  /** What goes at the end of a repository's row. `enabled` follows its checkbox. */
  renderAutomation: (repository: GitHubRepository, enabled: boolean) => ReactNode;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();

  const showConnectResult = useEffectEvent((result: GitHubConnectResult) => {
    if (result.connected) {
      done.show(intl.formatMessage(doneMarkMessages.connected));
    } else {
      failure.show(
        intl.formatMessage(githubIntegrationRowMessages.connectFailed),
        getGithubConnectErrorMessage(intl, result.errorCode),
      );
    }
  });
  useEffect(() => {
    if (connectResult) showConnectResult(connectResult);
  }, [connectResult]);

  const connect = useAction({
    onStart: failure.clear,
    run: () => onConnect(),
    onFail: (_input: void) =>
      failure.show(intl.formatMessage(githubIntegrationRowMessages.installUrlFailedToast)),
  });
  const refresh = useAction({
    onStart: failure.clear,
    run: () => onRefresh(),
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.updated), "refresh"),
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(githubIntegrationRowMessages.refreshFailed), error),
  });
  const enable = useAction({
    onStart: failure.clear,
    run: onEnableRepositories,
    onDone: () => {
      setSelectedRepositoryIds(null);
      done.show(intl.formatMessage(doneMarkMessages.saved), "repositories");
    },
    onFail: (_repositoryIds, error) =>
      failure.show(intl.formatMessage(githubIntegrationRowMessages.updateFailed), error),
  });
  const disconnect = useAction({
    onStart: failure.clear,
    run: () => onDisconnect(),
    onDone: () => {
      onExpandedChange(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(githubIntegrationRowMessages.disconnectFailed), error),
  });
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

  const toggleRepository = (repositoryId: string) => {
    const next = new Set(effectiveSelection);
    if (next.has(repositoryId)) {
      next.delete(repositoryId);
    } else {
      next.add(repositoryId);
    }
    setSelectedRepositoryIds(next);
  };

  const enableAll = () => {
    const allRepositoryIds = repositories.map((repository) => repository.githubRepositoryId);
    setSelectedRepositoryIds(new Set(allRepositoryIds));
    enable.start(allRepositoryIds);
  };

  const installationSettingsUrl =
    installation?.accountType === "Organization" && installation.accountLogin
      ? `https://github.com/organizations/${installation.accountLogin}/settings/installations/${installation.githubInstallationId}`
      : installation
        ? `https://github.com/settings/installations/${installation.githubInstallationId}`
        : null;

  const connected = Boolean(installation);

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

  return (
    <IntegrationRow
      syncs={syncs}
      name={intl.formatMessage(githubIntegrationRowMessages.name)}
      description={description}
      icon={<SimpleBrandIcon icon={siGithub} colored />}
      state={connected ? "connected" : null}
      action={!canManage ? "view-only" : connected ? "manage" : "connect"}
      failure={failure.notice}
      done={done.markAt()}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      onConnect={() => connect.start()}
      isConnecting={connect.isPending}
      isLoading={isLoading}
    >
      {isLoading ? (
        <Skeleton shape="control" height={24} />
      ) : loadError ? (
        <Rows spacing="1.5u">
          <TypographyP size="small" tone="critical">
            {loadError.message || intl.formatMessage(githubIntegrationRowMessages.loadError)}
          </TypographyP>
          <Button variant="outline" size="sm" onClick={onRetry}>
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
                    onClick={() => refresh.start()}
                    pending={refresh.isPending}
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
          </Row>

          <Rows spacing="1.5u">
            <Row spacing="1u" collapseBelow="small">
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
                  onClick={() => enable.start([...effectiveSelection])}
                  disabled={enable.isPending || repositories.length === 0}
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
                onClick={enableAll}
                disabled={
                  enable.isPending ||
                  repositories.length === 0 ||
                  effectiveSelection.size === repositories.length
                }
              >
                <FormattedMessage {...githubIntegrationRowMessages.enableAll} />
              </Button>
            </Row>
            <Box overflow="hidden" borderRadius="medium" border="standard" background="surface">
              <div className="grid grid-cols-[48px_minmax(0,1fr)_112px_160px] max-sm:grid-cols-[48px_minmax(0,1fr)_136px] max-sm:[&>:nth-child(3)]:hidden border-b border-border bg-muted-faint text-xs font-medium tracking-wide text-muted-foreground uppercase">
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
                        "grid min-h-12 cursor-pointer grid-cols-[48px_minmax(0,1fr)_112px_160px] max-sm:grid-cols-[48px_minmax(0,1fr)_136px] max-sm:[&>:nth-child(3)]:hidden items-center border-b border-border text-sm transition-colors last:border-b-0 hover:bg-accent-muted",
                        checked && "bg-muted-faint",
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
                                {renderProjectLink({
                                  projectId: project.id,
                                  className:
                                    "max-w-40 truncate underline-offset-2 hover:text-foreground hover:underline",
                                  children: project.name,
                                })}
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
                          {renderAutomation(repository, checked)}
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
          <PanelActions
            disconnect={
              <Button
                variant="outline"
                onClick={() => disconnect.start()}
                pending={disconnect.isPending}
                pendingLabel={<FormattedMessage {...githubIntegrationRowMessages.disconnecting} />}
              >
                <FormattedMessage {...githubIntegrationRowMessages.disconnect} />
              </Button>
            }
          />
        </Rows>
      ) : null}
    </IntegrationRow>
  );
}
