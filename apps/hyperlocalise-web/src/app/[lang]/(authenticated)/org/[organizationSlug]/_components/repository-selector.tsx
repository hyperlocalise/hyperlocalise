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
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { siBitbucket, siGithub, siGitlab } from "simple-icons";

import { PromptInputButton } from "@/packages/chatting-with-ai/prompt-input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import type { ChatRepository, ChatRepositoryProvider } from "./chat-repository";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { repositorySelectorMessages as messages } from "./repository-selector.messages";

const PROVIDER_ICONS = {
  github: siGithub,
  gitlab: siGitlab,
  bitbucket: siBitbucket,
} satisfies Record<ChatRepositoryProvider, typeof siGithub>;

function ProviderIcon({
  provider,
  className,
}: {
  provider: ChatRepositoryProvider;
  className?: string;
}) {
  return <SimpleBrandIcon icon={PROVIDER_ICONS[provider]} colored className={className} />;
}

/** Most repositories one conversation can work with. Matches the server's limit. */
export const MAX_SELECTED_CHAT_REPOSITORIES = 5;

/**
 * Toggles a repository in a selection, keeping the order repositories were picked in so the first
 * one stays the main repository.
 */
export function toggleChatRepositorySelection(
  selectedKeys: readonly string[],
  key: string,
): string[] {
  if (selectedKeys.includes(key)) {
    return selectedKeys.filter((selectedKey) => selectedKey !== key);
  }
  if (selectedKeys.length >= MAX_SELECTED_CHAT_REPOSITORIES) {
    return [...selectedKeys];
  }
  return [...selectedKeys, key];
}

export function RepositorySelector({
  onSelectedRepositoryKeysChange,
  projectRepositoryKeys = [],
  repositories,
  repositoriesIsError,
  repositoriesIsLoading,
  selectedRepositoryKeys,
}: {
  onSelectedRepositoryKeysChange: (keys: string[]) => void;
  /** The current project's repositories, offered as a one-click selection. */
  projectRepositoryKeys?: readonly string[];
  repositories: ChatRepository[];
  repositoriesIsError: boolean;
  repositoriesIsLoading: boolean;
  selectedRepositoryKeys: readonly string[];
}) {
  const intl = useIntl();
  const selectedRepositories = selectedRepositoryKeys.flatMap((key) => {
    const repository = repositories.find((candidate) => candidate.selectionKey === key);
    return repository ? [repository] : [];
  });
  const selectedRepository = selectedRepositories[0] ?? null;
  const extraSelectedCount = selectedRepositories.length - 1;
  const availableProjectKeys = projectRepositoryKeys
    .filter((key) => repositories.some((repository) => repository.selectionKey === key))
    .slice(0, MAX_SELECTED_CHAT_REPOSITORIES);
  const projectSelectionActive =
    availableProjectKeys.length > 0 &&
    availableProjectKeys.length === selectedRepositoryKeys.length &&
    availableProjectKeys.every((key) => selectedRepositoryKeys.includes(key));
  const selectionFull = selectedRepositoryKeys.length >= MAX_SELECTED_CHAT_REPOSITORIES;
  const triggerProvider = selectedRepository?.provider ?? repositories[0]?.provider ?? "github";
  if (repositoriesIsLoading) {
    return (
      <PromptInputButton
        size="sm"
        aria-label={intl.formatMessage(messages.repoSelectorAria)}
        disabled
      >
        <ProviderIcon provider={triggerProvider} className="size-4" />
        <Skeleton shape="round" height={3.5} width={24} />
      </PromptInputButton>
    );
  }

  if (repositoriesIsError) {
    return (
      <PromptInputButton size="sm" disabled>
        <ProviderIcon provider={triggerProvider} className="size-4" />
        <FormattedMessage {...messages.reposUnavailable} />
      </PromptInputButton>
    );
  }

  if (repositories.length === 0) {
    return (
      <PromptInputButton size="sm" disabled>
        <ProviderIcon provider={triggerProvider} className="size-4" />
        <FormattedMessage {...messages.noRepos} />
      </PromptInputButton>
    );
  }

  if (repositories.length === 1) {
    return (
      <PromptInputButton size="sm" disabled>
        <ProviderIcon provider={triggerProvider} className="size-4 shrink-0" />
        <Text tagName="span" maxWidth="11rem" lineClamp={1} size="inherit">
          {repositories[0]?.fullName}
        </Text>
      </PromptInputButton>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <PromptInputButton size="sm">
            <VisuallyHidden>
              <FormattedMessage {...messages.repoSelectorAria} />:{" "}
            </VisuallyHidden>
            <ProviderIcon provider={triggerProvider} className="size-4 shrink-0" />
            <Text tagName="span" maxWidth="11rem" lineClamp={1} size="inherit">
              {selectedRepository?.fullName || intl.formatMessage(messages.repoPlaceholder)}
            </Text>
            {extraSelectedCount > 0 ? (
              <Box
                tagName="span"
                flexSize="fixed"
                borderRadius="full"
                background="muted"
                paddingX="0.75u"
                textSize="xsmall"
                textNumeric="tabular"
                textTone="content"
              >
                <FormattedMessage
                  {...messages.moreRepositories}
                  values={{ count: extraSelectedCount }}
                />
              </Box>
            ) : null}
            <CaretDownIcon className="size-3.5 shrink-0" />
          </PromptInputButton>
        }
      />
      <DropdownMenuContent minWidth="md" align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage
              {...messages.selectRepositoriesLabel}
              values={{ max: MAX_SELECTED_CHAT_REPOSITORIES }}
            />
          </DropdownMenuLabel>
          {repositories.map((repository) => {
            const checked = selectedRepositoryKeys.includes(repository.selectionKey);
            return (
              <DropdownMenuCheckboxItem
                key={repository.selectionKey}
                checked={checked}
                disabled={!checked && selectionFull}
                closeOnSelect={false}
                onCheckedChange={() =>
                  onSelectedRepositoryKeysChange(
                    toggleChatRepositorySelection(selectedRepositoryKeys, repository.selectionKey),
                  )
                }
              >
                <ProviderIcon provider={repository.provider} className="size-4" />
                <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                  {repository.fullName}
                </Text>
                {checked && selectedRepositoryKeys[0] === repository.selectionKey ? (
                  <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
                    <FormattedMessage {...messages.mainRepository} />
                  </Text>
                ) : null}
              </DropdownMenuCheckboxItem>
            );
          })}
        </DropdownMenuGroup>
        {availableProjectKeys.length > 0 || selectedRepositoryKeys.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {availableProjectKeys.length > 0 && !projectSelectionActive ? (
                <DropdownMenuItem
                  onClick={() => onSelectedRepositoryKeysChange([...availableProjectKeys])}
                >
                  <FormattedMessage
                    {...messages.useProjectRepositories}
                    values={{ count: availableProjectKeys.length }}
                  />
                </DropdownMenuItem>
              ) : null}
              {selectedRepositoryKeys.length > 0 ? (
                <DropdownMenuItem onClick={() => onSelectedRepositoryKeysChange([])}>
                  <FormattedMessage {...messages.clearRepositories} />
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
