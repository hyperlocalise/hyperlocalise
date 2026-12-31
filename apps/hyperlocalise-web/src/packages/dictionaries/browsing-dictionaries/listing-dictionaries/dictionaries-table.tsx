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
import { TIME_COLUMN_SIZE, LANGUAGES_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  GroupedTable,
  type GroupedTableColumn,
  type GroupedTableQuery,
} from "@/components/ui/grouped-table";
import { RelativeTime } from "@/components/ui/relative-time";
import type { TableLayoutState } from "@/components/ui/use-table-layout";
import { LanguageList } from "@/components/ui/language";
import { SearchMatch } from "@/components/ui/search-match";
import { ResourceIdentity } from "@/packages/projects/choosing-project-icons/resource-identity";
import type { DictionaryLinkRenderer, DictionaryListRow } from "../dictionary-list";
import { DictionaryStatusBadge } from "@/packages/dictionaries/editing-dictionaries/dictionary-status";
import { dictionariesTableMessages } from "./dictionaries-table.messages";

const LIST_CHIPS = 2;

/** The first few values, then "+N" with the rest in a tooltip. */
function OverflowChips({
  values,
  shown,
  render,
  separator = false,
  emptyLabel,
}: {
  values: readonly string[];
  shown: number;
  render: (value: string) => ReactNode;
  separator?: boolean;
  emptyLabel: string;
}) {
  const intl = useIntl();
  if (values.length === 0) {
    return (
      <Text tagName="span" size="small" tone="subtle">
        {emptyLabel}
      </Text>
    );
  }
  const visible = values.slice(0, shown);
  const hidden = values.slice(shown);
  return (
    <Row
      tagName="span"
      spacing="1u"
      alignY="center"
      constrainChildren={false}
      width="auto"
      minWidth="0"
    >
      {visible.map((value, index) => (
        <Box
          tagName="span"
          key={value}
          display="inline-flex"
          minWidth="0"
          alignY="center"
          spacing="1u"
        >
          {separator && index > 0 ? (
            <Text tagName="span" aria-hidden tone="subtle" size="inherit">
              ·
            </Text>
          ) : null}
          {render(value)}
        </Box>
      ))}
      {hidden.length > 0 ? (
        <Tooltip>
          <TooltipTrigger render={<Badge appearance="muted" />}>+{hidden.length}</TooltipTrigger>
          <TooltipContent>{intl.formatList(hidden, { type: "unit" })}</TooltipContent>
        </Tooltip>
      ) : null}
    </Row>
  );
}

const DICTIONARY_STATUS_ORDER = ["draft", "active", "archived"] as const;

export function useDictionariesTableColumns(
  renderDictionaryLink: DictionaryLinkRenderer,
): GroupedTableColumn<DictionaryListRow>[] {
  const intl = useIntl();

  return [
    {
      id: "name",
      label: intl.formatMessage(dictionariesTableMessages.nameColumn),
      primary: true,
      sortValue: (dictionary) => dictionary.name,
      loadingShape: "identity",
      cell: (dictionary) => (
        <ResourceIdentity
          id={dictionary.id}
          kind="dictionary"
          name={renderDictionaryLink({
            dictionaryId: dictionary.id,
            children: <SearchMatch text={dictionary.name} />,
          })}
          description={dictionary.description}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(dictionariesTableMessages.statusColumn),
      kind: "status",
      width: "narrow",
      sortValue: (dictionary) => DICTIONARY_STATUS_ORDER.indexOf(dictionary.status),
      cell: (dictionary) => <DictionaryStatusBadge status={dictionary.status} />,
    },
    {
      id: "locales",
      label: intl.formatMessage(dictionariesTableMessages.localesColumn),
      ...LANGUAGES_COLUMN_SIZE,
      kind: "number",
      sortValue: (dictionary) => dictionary.locales?.length ?? 0,
      cell: (dictionary) => (
        <LanguageList
          locales={dictionary.locales ?? []}
          collapses
          empty={intl.formatMessage(dictionariesTableMessages.noLocales)}
        />
      ),
    },
    {
      id: "projects",
      label: intl.formatMessage(dictionariesTableMessages.projectsColumn),
      width: "wide",
      sortValue: (dictionary) => dictionary.projects?.[0]?.projectName,
      cell: (dictionary) => (
        <OverflowChips
          values={(dictionary.projects ?? []).map((project) => project.projectName)}
          shown={LIST_CHIPS}
          render={(name) => (
            <Text tagName="span" key={name} lineClamp={1} size="small" tone="content">
              {name}
            </Text>
          )}
          separator
          emptyLabel={intl.formatMessage(dictionariesTableMessages.noProjects)}
        />
      ),
    },
    {
      id: "words",
      label: intl.formatMessage(dictionariesTableMessages.wordsColumn),
      numeric: true,
      width: "narrow",
      sortValue: (dictionary) => dictionary.wordCount,
      cell: (dictionary) => intl.formatNumber(dictionary.wordCount),
    },
    {
      id: "updated",
      label: intl.formatMessage(dictionariesTableMessages.updatedColumn),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: (dictionary) => Date.parse(dictionary.updatedAt),
      cell: (dictionary) => <RelativeTime value={dictionary.updatedAt} />,
    },
  ];
}

/** The dictionaries, in the columns of `useDictionariesTableColumns`. */
export function DictionariesTable({
  columns,
  table,
  dictionaries,
  query,
  emptyTitle,
  emptyDescription,
  noResults,
  count,
  hasMore,
  isLoadingMore,
  onLoadMore,
}: {
  columns: GroupedTableColumn<DictionaryListRow>[];
  table: TableLayoutState;
  dictionaries: DictionaryListRow[];
  query: GroupedTableQuery;
  emptyTitle: string;
  emptyDescription: string;
  noResults?: ReactNode;
  count: number;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  const intl = useIntl();
  const title = intl.formatMessage(dictionariesTableMessages.sectionLabel);

  return (
    <GroupedTable
      ariaLabel={title}
      columns={columns}
      table={table}
      getRowId={(dictionary) => dictionary.id}
      things="dictionaries"
      showGroupHeaders={false}
      groups={[
        {
          id: "dictionaries",
          title,
          count,
          items: dictionaries,
          query,
          emptyTitle,
          emptyDescription,
          isFiltered: Boolean(noResults),
          noResults,
          hasMore,
          isLoadingMore,
          onLoadMore,
        },
      ]}
    />
  );
}
