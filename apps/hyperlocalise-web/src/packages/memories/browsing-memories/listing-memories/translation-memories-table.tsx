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
import { LANGUAGES_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import type { ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import type { GroupedTableColumn } from "@/components/ui/grouped-table";
import { LanguageList } from "@/components/ui/language";
import { ResourceIdentity } from "@/packages/projects/choosing-project-icons/resource-identity";
import { providerLabel, type MemoryListLinks, type MemoryListRow } from "../memory-list";
import { MemoryRowActions, type MemoryRowActionHandlers } from "./memory-row-actions";
import { translationMemoriesTableMessages } from "./translation-memories-table.messages";

function MemoryNameCell({
  memory,
  links,
  isDeleted,
  mark,
}: {
  memory: MemoryListRow;
  links: MemoryListLinks;
  isDeleted: boolean;
  mark: ReactNode;
}) {
  const name = isDeleted
    ? memory.name
    : links.memory({ memoryId: memory.id, children: memory.name });

  return (
    <ResourceIdentity
      id={memory.id}
      kind="memory"
      name={name}
      description={memory.description}
      mark={mark}
    />
  );
}

function memoryProjectsLabel(memory: MemoryListRow, intl: ReturnType<typeof useIntl>) {
  return memory.source === "native"
    ? (memory.projectCount ?? 0) === 0
      ? intl.formatMessage(translationMemoriesTableMessages.noProjectsAssigned)
      : intl.formatMessage(translationMemoriesTableMessages.usedInProjects, {
          count: memory.projectCount ?? 0,
        })
    : (memory.externalProjectName ??
        (memory.externalProjectId
          ? intl.formatMessage(translationMemoriesTableMessages.projectId, {
              projectId: memory.externalProjectId,
            })
          : null));
}

function MemoryProjectsCell({
  memory,
  label,
  renderLink,
}: {
  memory: MemoryListRow;
  label: string;
  renderLink: MemoryListLinks["project"];
}) {
  if (memory.projectLinkId) {
    return (
      <Tooltip whenTruncated>
        <TooltipTrigger
          render={renderLink({
            projectId: memory.projectLinkId,
            className: "underline-offset-2 hover:text-foreground hover:underline",
          })}
        >
          {label}
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Tooltip whenTruncated>
      <TooltipTrigger render={<Text tagName="span" size="inherit" />}>{label}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function useTranslationMemoriesTableColumns(
  links: MemoryListLinks,
  {
    onRename,
    onDelete,
    markAt,
    isDeleted,
  }: MemoryRowActionHandlers & {
    markAt?: (memoryId: string) => ReactNode;
    isDeleted?: (memoryId: string) => boolean;
  },
): GroupedTableColumn<MemoryListRow>[] {
  const intl = useIntl();
  const sourceLabel = (memory: MemoryListRow) =>
    memory.source === "native"
      ? intl.formatMessage(translationMemoriesTableMessages.sourceWorkspace)
      : memory.externalProviderKind
        ? providerLabel(memory.externalProviderKind)
        : intl.formatMessage(translationMemoriesTableMessages.sourceExternalTms);

  return [
    {
      id: "name",
      label: intl.formatMessage(translationMemoriesTableMessages.nameColumn),
      primary: true,
      sortValue: (memory) => memory.name,
      loadingShape: "identity",
      cell: (memory) => (
        <MemoryNameCell
          memory={memory}
          links={links}
          isDeleted={isDeleted?.(memory.id) ?? false}
          mark={markAt?.(memory.id)}
        />
      ),
    },
    {
      id: "source",
      label: intl.formatMessage(translationMemoriesTableMessages.sourceColumn),
      width: "compact",
      sortValue: sourceLabel,
      cell: sourceLabel,
    },
    {
      id: "languages",
      label: intl.formatMessage(translationMemoriesTableMessages.languagesColumn),
      ...LANGUAGES_COLUMN_SIZE,
      kind: "number",
      sortValue: (memory) => memory.localeCoverage.length,
      cell: (memory) => (
        <LanguageList
          locales={memory.localeCoverage}
          collapses
          empty={<FormattedMessage {...translationMemoriesTableMessages.noLocalesListed} />}
        />
      ),
    },
    {
      id: "projects",
      label: intl.formatMessage(translationMemoriesTableMessages.projectsColumn),
      width: "medium",
      sortValue: (memory) => memoryProjectsLabel(memory, intl),
      cell: (memory) => {
        const label = memoryProjectsLabel(memory, intl);
        return label ? (
          <MemoryProjectsCell memory={memory} label={label} renderLink={links.project} />
        ) : null;
      },
    },
    {
      id: "segments",
      label: intl.formatMessage(translationMemoriesTableMessages.segmentsColumn),
      width: "compact",
      numeric: true,
      sortValue: (memory) => memory.segmentCount,
      cell: (memory) => memory.segmentCountLabel,
    },
    {
      id: "actions",
      label: intl.formatMessage(translationMemoriesTableMessages.actionsColumn),
      hideLabel: true,
      actions: true,
      width: "icon",
      align: "end",
      // Truncating would cut off the button's focus ring.
      overflow: "wrap",
      cell: (memory) =>
        isDeleted?.(memory.id) ? null : (
          <MemoryRowActions links={links} memory={memory} onRename={onRename} onDelete={onDelete} />
        ),
    },
  ];
}

export function TranslationMemoriesEmptyAction({
  integrationsLink,
}: {
  integrationsLink: ReactElement;
}) {
  return (
    <Button render={integrationsLink} variant="outline" size="sm">
      <FormattedMessage {...translationMemoriesTableMessages.connectProvider} />
    </Button>
  );
}
