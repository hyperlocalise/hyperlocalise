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

import { DotsThreeIcon } from "@phosphor-icons/react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { isLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";

import type { WorkspaceGroupedTableColumn } from "../../_components/workspace-grouped-table";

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
    <div className="grid gap-1">
      <span className="font-semibold hover:underline">{name}</span>
      <span className="text-[13px] text-muted-foreground">{memory.description}</span>
    </div>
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
      <OrgNavLink
        href={`/org/${organizationSlug}/projects/${memory.projectLinkId}`}
        prefetch
        className="underline-offset-2 hover:text-foreground hover:underline"
        title={label}
      >
        {label}
      </OrgNavLink>
    );
  }

  return <span title={label}>{label}</span>;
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
      id: "source",
      width: "medium",
      label: (
        <FormattedMessage
          defaultMessage="Source"
          id="u2E9WWP4hd"
          description="Where a memory is managed"
        />
      ),
      cell: (memory) => (
        <span
          className="whitespace-nowrap rounded-full bg-muted px-2.5 py-1 text-xs"
          title={memory.externalProviderKind ?? undefined}
        >
          <FormattedMessage
            {...(memory.source === "native"
              ? translationMemoriesTableMessages.sourceWorkspace
              : translationMemoriesTableMessages.sourceExternalTms)}
          />
        </span>
      ),
    },
    {
      id: "segments",
      label: intl.formatMessage(translationMemoriesTableMessages.segmentsColumn),
      width: "compact",
      numeric: true,
      cell: (memory) =>
        memory.segmentCount === null
          ? memory.segmentCountLabel
          : intl.formatNumber(memory.segmentCount),
    },
    {
      id: "languages",
      label: intl.formatMessage(translationMemoriesTableMessages.languagesColumn),
      width: "wide",
      cell: (memory) =>
        memory.localeSummary ? (
          <span title={memory.localeSummary}>
            {memory.localeCoverage.join(" · ") || memory.localeSummary}
          </span>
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
    {
      id: "actions",
      label: null,
      width: "narrow",
      cell: (memory) => {
        const href = `/org/${organizationSlug}/translation-memories/${memory.id}`;
        if (isLiveProviderMemoryId(memory.id)) return null;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={intl.formatMessage(
                    {
                      defaultMessage: "Actions for {name}",
                      id: "odG7a4uB+e",
                      description: "Memory row actions",
                    },
                    { name: memory.name },
                  )}
                />
              }
            >
              <DotsThreeIcon weight="bold" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem render={<OrgNavLink href={href} />}>
                <FormattedMessage defaultMessage="Open" id="GMbgtVpU5x" description="Open memory" />
              </DropdownMenuItem>
              {memory.capabilities?.edit.allowed && (
                <DropdownMenuItem render={<OrgNavLink href={href + "?action=rename"} />}>
                  <FormattedMessage
                    defaultMessage="Rename"
                    id="Td6n0W4xka"
                    description="Rename memory"
                  />
                </DropdownMenuItem>
              )}
              {memory.capabilities?.export.allowed && (
                <DropdownMenuItem render={<OrgNavLink href={href + "?action=export"} />}>
                  <FormattedMessage
                    defaultMessage="Export…"
                    id="wPyshahZd4"
                    description="Export memory"
                  />
                </DropdownMenuItem>
              )}
              <DropdownMenuItem render={<OrgNavLink href={href + "?action=history"} />}>
                <FormattedMessage
                  defaultMessage="Import history"
                  id="f51RB8gOC9"
                  description="Open memory history"
                />
              </DropdownMenuItem>
              {memory.capabilities?.delete.allowed && (
                <DropdownMenuItem
                  variant="destructive"
                  render={<OrgNavLink href={href + "?action=delete"} />}
                >
                  <FormattedMessage
                    defaultMessage="Delete memory…"
                    id="AcEbCpjRJ/"
                    description="Confirm memory deletion"
                  />
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        );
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
      nativeButton={false}
      render={<OrgNavLink href={`/org/${organizationSlug}/integrations`} />}
      variant="outline"
      size="sm"
    >
      {label ?? <FormattedMessage {...translationMemoriesTableMessages.connectProvider} />}
    </Button>
  );
}
