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
import { useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import {
  WorkspaceGroupedTable,
  type WorkspaceGroupedTableColumn,
  type WorkspaceGroupedTableQuery,
} from "../../_components/workspace-grouped-table";
import { WorkspaceResourceIdentity } from "../../_components/workspace-resource-shared";
import type { DictionaryListRow } from "./dictionary-list";
import { dictionariesTableMessages } from "./dictionaries-table.messages";

function statusLabel(status: DictionaryListRow["status"], intl: ReturnType<typeof useIntl>) {
  switch (status) {
    case "archived":
      return intl.formatMessage(dictionariesTableMessages.statusArchived);
    case "draft":
      return intl.formatMessage(dictionariesTableMessages.statusDraft);
    default:
      return intl.formatMessage(dictionariesTableMessages.statusActive);
  }
}

export function DictionariesTable({
  organizationSlug,
  dictionaries,
  query,
  emptyTitle,
  emptyDescription,
  noResultsTitle,
  count,
  hasMore,
  isLoadingMore,
  onLoadMore,
}: {
  organizationSlug: string;
  dictionaries: DictionaryListRow[];
  query: WorkspaceGroupedTableQuery;
  emptyTitle: string;
  emptyDescription: string;
  noResultsTitle?: string;
  count: number;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  const intl = useIntl();
  const title = intl.formatMessage(dictionariesTableMessages.sectionLabel);
  const columns: WorkspaceGroupedTableColumn<DictionaryListRow>[] = [
    {
      id: "name",
      label: intl.formatMessage(dictionariesTableMessages.nameColumn),
      primary: true,
      cell: (dictionary) => (
        <WorkspaceResourceIdentity
          id={dictionary.id}
          kind="dictionary"
          name={
            <OrgNavLink href={`/org/${organizationSlug}/dictionaries/${dictionary.id}`} prefetch>
              {dictionary.name}
            </OrgNavLink>
          }
          description={dictionary.description}
        />
      ),
    },
    {
      id: "words",
      label: intl.formatMessage(dictionariesTableMessages.wordsColumn),
      numeric: true,
      width: "narrow",
      cell: (dictionary) => intl.formatNumber(dictionary.wordCount),
    },
    {
      id: "status",
      label: intl.formatMessage(dictionariesTableMessages.statusColumn),
      width: "narrow",
      cell: (dictionary) => (
        <Badge
          intent={
            dictionary.status === "active"
              ? "success"
              : dictionary.status === "draft"
                ? "warning"
                : "neutral"
          }
          appearance="muted"
        >
          {statusLabel(dictionary.status, intl)}
        </Badge>
      ),
    },
  ];

  return (
    <WorkspaceGroupedTable
      ariaLabel={title}
      columns={columns}
      getRowId={(dictionary) => dictionary.id}
      showGroupHeaders={false}
      compact
      groups={[
        {
          id: "dictionaries",
          title,
          count,
          items: dictionaries,
          query,
          emptyTitle,
          emptyDescription,
          isFiltered: Boolean(noResultsTitle),
          noResults: noResultsTitle ? { title: noResultsTitle } : undefined,
          hasMore,
          isLoadingMore,
          onLoadMore,
        },
      ]}
    />
  );
}
