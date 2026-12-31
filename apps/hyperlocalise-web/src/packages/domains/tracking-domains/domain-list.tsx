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
import { LanguageList } from "@/components/ui/language";
import { RowMenuButton } from "@/components/ui/row-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { matchesWords, wordsMatcher } from "@/components/ui/search-match-ranges";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { NothingFound } from "@/components/ui/nothing-found";
import { ViewToolbarViews } from "@/components/ui/view-toolbar";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { NoValue } from "@/components/ui/no-value";
import { useState, type ReactElement, type ReactNode } from "react";
import { PlusIcon, TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Text } from "@/components/ui/typography";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";

import { domainListMessages as messages } from "./domain-list.messages";
import { domainStatusMessages } from "./domain-status-badge.messages";
import { DomainStatusBadge, domainStatusSortValue } from "./domain-status-badge";
import { DomainTile } from "./domain-tile";
import type { DomainStatus, TrackedDomain } from "./tracked-domain";

const VIEW_MESSAGES = {
  all: messages.viewAll,
  verified: domainStatusMessages.statusVerified,
  pending_verification: domainStatusMessages.statusPending,
} as const;

/** Draws the app's link to a domain. */
export type RenderDomainLink = (link: {
  domainId: string;
  className?: string;
  children?: ReactNode;
}) => ReactElement;

/** Every domain of the workspace, with its page title and the way to add one. */
export function DomainList({
  domains,
  isLoading = false,
  onAddDomain,
  onEditLocales,
  renderLink,
}: {
  /** Null when the domains did not load. */
  domains: readonly TrackedDomain[] | null;
  isLoading?: boolean;
  /** Left out for people who may not link domains. */
  onAddDomain?: () => void;
  /** Left out for people who may not link domains. */
  onEditLocales?: (domainId: string) => void;
  renderLink: RenderDomainLink;
}) {
  const intl = useIntl();
  const [view, setView] = useState<DomainStatus | "all">("all");
  const [search, setSearch] = useState("");
  const shown = (domains ?? []).filter(
    ({ domainKey, status }) =>
      (view === "all" || status === view) && matchesWords(search, [domainKey]),
  );
  const hasDomains = domains !== null && domains.length > 0;
  const addDomainAction = onAddDomain ? (
    <Button type="button" size="sm" onClick={onAddDomain}>
      <PlusIcon />
      <FormattedMessage {...messages.addDomain} />
    </Button>
  ) : undefined;

  const table = useTableLayout("domains");
  const columns: GroupedTableColumn<TrackedDomain>[] = [
    {
      id: "name",
      label: intl.formatMessage(messages.columnDomain),
      primary: true,
      sortValue: (domain) => domain.domainKey,
      cell: (domain) => (
        <RowName
          leading={<DomainTile domainKey={domain.domainKey} />}
          name={renderLink({
            domainId: domain.id,
            children: <SearchMatch text={domain.domainKey} />,
          })}
          fullName={domain.domainKey}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(messages.columnStatus),
      kind: "status",
      width: "medium",
      sortValue: (domain) => domainStatusSortValue(domain.status),
      cell: (domain) => <DomainStatusBadge status={domain.status} />,
    },
    {
      id: "locales",
      label: intl.formatMessage(messages.columnLocales),
      kind: "number",
      width: "text",
      minRem: 9,
      sortValue: (domain) => domain.locales.length,
      cell: (domain) => (
        <LanguageList locales={domain.locales.map(({ locale }) => locale)} show="code" />
      ),
    },
    {
      id: "score",
      label: intl.formatMessage(messages.columnScore),
      numeric: true,
      width: "narrow",
      sortValue: (domain) => domain.score,
      cell: (domain) =>
        domain.score ?? <NoValue label={intl.formatMessage(messages.scoreUnavailable)} />,
    },
  ];
  if (onEditLocales) {
    columns.push({
      id: "actions",
      label: intl.formatMessage(messages.columnActions),
      hideLabel: true,
      actions: true,
      width: "icon",
      align: "end",
      cell: () => <RowMenuButton />,
    });
  }

  return (
    <>
      <ListToolbar
        title={intl.formatMessage(messages.pageTitle)}
        views={
          hasDomains ? (
            <ViewToolbarViews
              views={(["all", "verified", "pending_verification"] as const).map((id) => ({
                id,
                kind: "system",
                label: intl.formatMessage(messages.viewCount, {
                  label: intl.formatMessage(VIEW_MESSAGES[id]),
                  count: intl.formatNumber(
                    domains.filter(({ status }) => id === "all" || status === id).length,
                  ),
                }),
              }))}
              selectedViewId={view}
              onSelectView={(id) => setView(id as DomainStatus | "all")}
            />
          ) : undefined
        }
        search={
          hasDomains
            ? {
                value: search,
                onChange: setSearch,
                placeholder: intl.formatMessage(messages.searchPlaceholder),
              }
            : undefined
        }
        controls={hasDomains ? <TableColumnsMenu columns={columns} table={table} /> : null}
        actions={hasDomains ? addDomainAction : null}
      />

      {hasDomains && shown.length === 0 ? (
        <NothingFound
          things="domains"
          query={search}
          isFiltered={view !== "all"}
          onClearSearch={() => setSearch("")}
          onClearFilters={() => setView("all")}
        />
      ) : hasDomains || isLoading ? (
        <SearchMatchProvider matcher={wordsMatcher(search)}>
          <ListTable
            ariaLabel={intl.formatMessage(messages.pageTitle)}
            columns={columns}
            table={table}
            isLoading={isLoading}
            rows={shown}
            things="domains"
            resetKey={`${view}:${search}`}
            getRowId={(domain) => domain.id}
            rowMenu={
              onEditLocales
                ? (domain) =>
                    domain.status === "verified"
                      ? {
                          label: intl.formatMessage(messages.actionsForDomain, {
                            domain: domain.domainKey,
                          }),
                          items: (
                            <DropdownMenuItem onClick={() => onEditLocales(domain.id)}>
                              <TranslateIcon />
                              <FormattedMessage {...messages.editLocales} />
                            </DropdownMenuItem>
                          ),
                        }
                      : null
                : undefined
            }
          />
        </SearchMatchProvider>
      ) : (
        <Box overflow="hidden" borderRadius="medium" border="standard" background="surface">
          {!domains ? (
            <Box paddingX="2u" paddingY="3u">
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.loadError} />
              </Text>
            </Box>
          ) : (
            <Box padding="2u">
              <DomainResearchEmpty
                firstUse
                title={<FormattedMessage {...messages.emptyTitle} />}
                description={<FormattedMessage {...messages.emptyDescription} />}
                action={addDomainAction}
              />
            </Box>
          )}
        </Box>
      )}
    </>
  );
}
