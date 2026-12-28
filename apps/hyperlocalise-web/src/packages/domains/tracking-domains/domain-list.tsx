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
import { NoValue } from "@/components/ui/no-value";
import type { ReactElement, ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";

import { domainListMessages as messages } from "./domain-list.messages";
import { DomainPageHeader } from "./domain-page-header";
import { DomainStatusBadge, domainStatusSortValue } from "./domain-status-badge";
import type { TrackedDomain } from "./tracked-domain";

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
  const localeNames = (domain: TrackedDomain) =>
    intl.formatList(
      domain.locales.map((locale) => locale.label),
      { type: "unit" },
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
          name={renderLink({ domainId: domain.id, children: domain.domainKey })}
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
      cell: (domain) =>
        domain.locales.length > 0 ? (
          <Tooltip whenTruncated>
            <TooltipTrigger
              render={<Text tagName="span" size="inherit" display="block" lineClamp={1} />}
            >
              {localeNames(domain)}
            </TooltipTrigger>
            <TooltipContent>{localeNames(domain)}</TooltipContent>
          </Tooltip>
        ) : null,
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
      width: "compact",
      align: "end",
      cell: (domain) =>
        domain.status === "verified" ? (
          <Button
            size="xs"
            variant="outline"
            type="button"
            onClick={() => onEditLocales(domain.id)}
          >
            <FormattedMessage {...messages.editLocales} />
          </Button>
        ) : (
          <></>
        ),
    });
  }

  return (
    <>
      <DomainPageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.pageTitle} />}
        actions={
          hasDomains ? (
            <>
              <TableColumnsMenu columns={columns} table={table} />
              {addDomainAction}
            </>
          ) : null
        }
      />

      {hasDomains || isLoading ? (
        <ListTable
          ariaLabel={intl.formatMessage(messages.pageTitle)}
          columns={columns}
          table={table}
          isLoading={isLoading}
          rows={domains ?? []}
          getRowId={(domain) => domain.id}
        />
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
