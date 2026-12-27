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
  type GroupedTableStateContent,
  type GroupedTableQuery,
} from "@/components/ui/grouped-table";
import { LanguageList } from "@/components/ui/language";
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
      wrap="wrap"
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

export function DictionariesTable({
  renderDictionaryLink,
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
  renderDictionaryLink: DictionaryLinkRenderer;
  dictionaries: DictionaryListRow[];
  query: GroupedTableQuery;
  emptyTitle: string;
  emptyDescription: string;
  noResults?: GroupedTableStateContent;
  count: number;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  const intl = useIntl();
  const title = intl.formatMessage(dictionariesTableMessages.sectionLabel);
  const columns: GroupedTableColumn<DictionaryListRow>[] = [
    {
      id: "name",
      label: intl.formatMessage(dictionariesTableMessages.nameColumn),
      primary: true,
      loadingShape: "identity",
      cell: (dictionary) => (
        <ResourceIdentity
          id={dictionary.id}
          kind="dictionary"
          name={renderDictionaryLink({ dictionaryId: dictionary.id, children: dictionary.name })}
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
      id: "locales",
      label: intl.formatMessage(dictionariesTableMessages.localesColumn),
      cell: (dictionary) => (
        <LanguageList
          locales={dictionary.locales ?? []}
          show="code"
          limit={LIST_CHIPS}
          empty={intl.formatMessage(dictionariesTableMessages.noLocales)}
        />
      ),
    },
    {
      id: "projects",
      label: intl.formatMessage(dictionariesTableMessages.projectsColumn),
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
      id: "status",
      label: intl.formatMessage(dictionariesTableMessages.statusColumn),
      width: "narrow",
      cell: (dictionary) => <DictionaryStatusBadge status={dictionary.status} />,
    },
  ];

  return (
    <GroupedTable
      ariaLabel={title}
      columns={columns}
      getRowId={(dictionary) => dictionary.id}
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
