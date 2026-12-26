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
import { Estimate, NumberSource } from "@/components/ui/estimate";
import { NoValue } from "@/components/ui/no-value";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { DomainResearchEmpty } from "./domain-research-empty";
import { domainOverviewMessages as messages } from "./domain-overview.messages";
import type { DomainRankings } from "./domain-research";

/** The keywords and pages that bring a domain the most visits, one table at a time. */
export function DomainOverviewTables({
  overview,
  sample = false,
}: {
  overview: DomainRankings;
  /** The rankings are made up for a preview domain, so nobody estimated them. */
  sample?: boolean;
}) {
  const intl = useIntl();
  const [tab, setTab] = useState<"keywords" | "pages">("keywords");
  const rows = tab === "keywords" ? overview.topKeywords : overview.topPages;

  return (
    <Box display="grid" spacing="2u">
      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (value === "keywords" || value === "pages") {
            setTab(value);
          }
        }}
      >
        <TabsList>
          <TabsTrigger value="keywords">
            <FormattedMessage {...messages.keywordsTab} />
          </TabsTrigger>
          <TabsTrigger value="pages">
            <FormattedMessage {...messages.pagesTab} />
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {rows.length === 0 ? (
        <DomainResearchEmpty
          size="compact"
          title={
            tab === "pages" ? (
              <FormattedMessage {...messages.emptyPages} />
            ) : (
              <FormattedMessage {...messages.emptyKeywords} />
            )
          }
        />
      ) : tab === "keywords" ? (
        <Table
          stickyFirstColumn
          frame="outline"
          layout="fixed"
          minWidth="medium"
          aria-label={intl.formatMessage(messages.keywordsTab)}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.columnKeyword} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnPosition} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnVolume} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnTraffic} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {overview.topKeywords.map((row) => (
              <TableRow key={row.keyword}>
                <TableRowHeader overflow="truncate">{row.keyword}</TableRowHeader>
                <TableCell numeric tone="subtle">
                  {row.position ?? <NoValue />}
                </TableCell>
                <TableCell numeric tone="subtle">
                  <Estimate value={row.volume} precision="exact" />
                </TableCell>
                <TableCell numeric tone="subtle">
                  <Estimate value={row.etv} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <Table
          stickyFirstColumn
          frame="outline"
          layout="fixed"
          minWidth="medium"
          aria-label={intl.formatMessage(messages.pagesTab)}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.columnPage} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnKeywords} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnTraffic} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {overview.topPages.map((row) => (
              <TableRow key={row.page}>
                <TableRowHeader overflow="truncate" mono weight="regular">
                  {row.page}
                </TableRowHeader>
                <TableCell numeric tone="subtle">
                  {intl.formatNumber(row.keywordCount)}
                </TableCell>
                <TableCell numeric tone="subtle">
                  <Estimate value={row.etv} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {rows.length > 0 && !sample ? (
        <NumberSource kind="estimated">
          <FormattedMessage
            {...(tab === "keywords" ? messages.tableSource : messages.pagesSource)}
          />
        </NumberSource>
      ) : null}
    </Box>
  );
}
