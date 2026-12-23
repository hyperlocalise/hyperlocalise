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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";

import type { WorkspaceGroupedTableColumn } from "../../_components/workspace-grouped-table";
import { ResourceIdentity } from "@/packages/choosing-project-icons/resource-identity";
import type { MemoryListRow } from "./memory-list";
import { translationMemoriesTableMessages } from "./translation-memories-table.messages";

function MemoryNameCell({
  memory,
  organizationSlug,
}: {
  memory: MemoryListRow;
  organizationSlug: string;
}) {
  const name = !isLiveProviderMemoryId(memory.id) ? (
    <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memory.id}`} prefetch>
      {memory.name}
    </OrgNavLink>
  ) : memory.externalUrl ? (
    <a href={memory.externalUrl} target="_blank" rel="noreferrer">
      {memory.name}
    </a>
  ) : (
    memory.name
  );

  return (
    <ResourceIdentity id={memory.id} kind="memory" name={name} description={memory.description} />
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
  organizationSlug,
}: {
  memory: MemoryListRow;
  label: string;
  organizationSlug: string;
}) {
  if (memory.projectLinkId) {
    return (
      <Tooltip whenTruncated>
        <TooltipTrigger
          render={
            <OrgNavLink
              href={`/org/${organizationSlug}/projects/${memory.projectLinkId}`}
              prefetch
              className="underline-offset-2 hover:text-foreground hover:underline"
            />
          }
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

export type TranslationMemoriesTableQuery = {
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  refetch?: () => void;
};

export function useTranslationMemoriesTableColumns(
  organizationSlug: string,
): WorkspaceGroupedTableColumn<MemoryListRow>[] {
  const intl = useIntl();

  return [
    {
      id: "name",
      label: intl.formatMessage(translationMemoriesTableMessages.nameColumn),
      primary: true,
      cell: (memory) => <MemoryNameCell memory={memory} organizationSlug={organizationSlug} />,
    },
    {
      id: "segments",
      label: intl.formatMessage(translationMemoriesTableMessages.segmentsColumn),
      width: "compact",
      numeric: true,
      cell: (memory) => memory.segmentCountLabel,
    },
    {
      id: "languages",
      label: intl.formatMessage(translationMemoriesTableMessages.languagesColumn),
      width: "wide",
      cell: (memory) =>
        memory.localeSummary ? (
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Text tagName="span" size="inherit" />}>
              {memory.localeSummary}
            </TooltipTrigger>
            <TooltipContent>{memory.localeSummary}</TooltipContent>
          </Tooltip>
        ) : null,
    },
    {
      id: "projects",
      label: intl.formatMessage(translationMemoriesTableMessages.projectsColumn),
      width: "medium",
      cell: (memory) => {
        const label = memoryProjectsLabel(memory, intl);
        return label ? (
          <MemoryProjectsCell memory={memory} label={label} organizationSlug={organizationSlug} />
        ) : null;
      },
    },
  ];
}

export function TranslationMemoriesEmptyAction({
  organizationSlug,
  label,
}: {
  organizationSlug: string;
  label?: string;
}) {
  return (
    <Button
      render={<OrgNavLink href={`/org/${organizationSlug}/integrations`} />}
      variant="outline"
      size="sm"
    >
      {label ?? <FormattedMessage {...translationMemoriesTableMessages.connectProvider} />}
    </Button>
  );
}
