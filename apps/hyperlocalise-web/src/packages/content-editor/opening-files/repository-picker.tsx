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
import { StackIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { PropertyMenu } from "@/components/ui/property-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { RepositoryProviderIcon } from "@/packages/inbox/following-conversations/repository-provider-icon";

import { ALL_CONTENT_EDITOR_REPOSITORIES, parseRepositorySelectValue } from "./repositories";
import { repositoryPickerMessages } from "./repository-picker.messages";

/** The repositories that Find context searches, as a value above the buttons of the dialog. */
export function RepositoryMenu({
  repositoryFullNames,
  value,
  onValueChange,
}: {
  repositoryFullNames: readonly string[];
  value: string | null;
  onValueChange: (value: string) => void;
}) {
  const intl = useIntl();
  const count = repositoryFullNames.filter(
    (name) => name !== ALL_CONTENT_EDITOR_REPOSITORIES,
  ).length;
  const label = (name: string) =>
    name === ALL_CONTENT_EDITOR_REPOSITORIES
      ? intl.formatMessage(repositoryPickerMessages.allRepositories, { count })
      : parseRepositorySelectValue(name).fullName;
  const icon = (name: string) =>
    name === ALL_CONTENT_EDITOR_REPOSITORIES ? (
      <StackIcon />
    ) : (
      <RepositoryProviderIcon
        provider={parseRepositorySelectValue(name).provider}
        className="size-3.5"
      />
    );

  return (
    <PropertyMenu
      name={intl.formatMessage(repositoryPickerMessages.repositoryDialogLabel)}
      value={
        value ? label(value) : intl.formatMessage(repositoryPickerMessages.githubRepoPlaceholder)
      }
      empty={!value}
      icon={value ? icon(value) : <StackIcon />}
      showCaret
      disabled={repositoryFullNames.length <= 1}
      searchPlaceholder={intl.formatMessage(repositoryPickerMessages.searchRepositories)}
      groups={[
        {
          id: "repositories",
          options: repositoryFullNames.map((name) => ({
            value: name,
            label: label(name),
            icon: icon(name),
            checked: name === value,
            onSelect: () => onValueChange(name),
          })),
        },
      ]}
    />
  );
}

function RepositorySelectValueLabel({ value, count }: { value: string; count: number }) {
  if (value === ALL_CONTENT_EDITOR_REPOSITORIES) {
    return (
      <>
        <StackIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <Text tagName="span" lineClamp={1} size="inherit">
          <FormattedMessage {...repositoryPickerMessages.allRepositories} values={{ count }} />
        </Text>
      </>
    );
  }
  const { provider, fullName } = parseRepositorySelectValue(value);
  return (
    <>
      <RepositoryProviderIcon provider={provider} className="size-4 shrink-0" />
      <Text tagName="span" lineClamp={1} size="inherit">
        {fullName}
      </Text>
    </>
  );
}

/**
 * Picks the repositories String Context searches for the open file. Values are
 * `provider:fullName` keys, or "all" to search every repository of the project.
 */
export function ContentEditorRepositorySelect({
  repositoryFullNames,
  selectedRepositoryFullName,
  onRepositoryChange,
}: {
  repositoryFullNames: readonly string[];
  selectedRepositoryFullName: string | null;
  onRepositoryChange: (repositoryFullName: string) => void;
}) {
  const intl = useIntl();
  const repositoryCount = repositoryFullNames.filter(
    (value) => value !== ALL_CONTENT_EDITOR_REPOSITORIES,
  ).length;

  const handleValueChange = (value: string | null) => {
    if (value) {
      onRepositoryChange(value);
    }
  };

  return (
    <Select
      value={selectedRepositoryFullName || null}
      onValueChange={handleValueChange}
      disabled={repositoryFullNames.length <= 1}
    >
      <SelectTrigger
        size="sm"
        width="full"
        font="mono"
        textSize="xsmall"
        aria-label={intl.formatMessage(repositoryPickerMessages.githubRepositoryAriaLabel)}
      >
        {selectedRepositoryFullName ? (
          <Box
            tagName="span"
            display="flex"
            minWidth="0"
            flexSize="grow"
            alignY="center"
            spacing="1u"
          >
            <RepositorySelectValueLabel
              value={selectedRepositoryFullName}
              count={repositoryCount}
            />
          </Box>
        ) : (
          <SelectValue
            placeholder={intl.formatMessage(repositoryPickerMessages.githubRepoPlaceholder)}
          />
        )}
      </SelectTrigger>
      <SelectContent>
        {repositoryFullNames.map((value) => (
          <SelectItem
            key={value}
            value={value}
            label={
              value === ALL_CONTENT_EDITOR_REPOSITORIES
                ? intl.formatMessage(repositoryPickerMessages.allRepositories, {
                    count: repositoryCount,
                  })
                : parseRepositorySelectValue(value).fullName
            }
          >
            <RepositorySelectValueLabel value={value} count={repositoryCount} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
