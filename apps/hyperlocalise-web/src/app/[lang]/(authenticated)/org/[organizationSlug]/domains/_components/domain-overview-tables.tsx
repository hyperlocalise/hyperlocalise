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
import type { GridTemplate } from "@/components/ui/layout/grid";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { DomainGridHeader, DomainGridRow } from "./domain-grid-list";
import { DomainResearchEmpty } from "./domain-research-empty";
import { domainOverviewViewMessages as messages } from "./domain-overview-view.messages";
import type { DomainOverview } from "@/lib/domains/domain-overview";

const KEYWORD_COLUMNS: GridTemplate = [
  { min: "12rem", max: "1.4fr" },
  { min: "4.5rem", max: "0.55fr" },
  { min: "4.5rem", max: "0.55fr" },
  { min: "4.5rem", max: "0.55fr" },
];
const PAGE_COLUMNS: GridTemplate = [
  { min: "12rem", max: "1.4fr" },
  { min: "4.5rem", max: "0.55fr" },
  { min: "4.5rem", max: "0.55fr" },
];

export function DomainOverviewTables({ overview }: { overview: DomainOverview }) {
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
          title={
            tab === "pages" ? (
              <FormattedMessage {...messages.emptyPages} />
            ) : (
              <FormattedMessage {...messages.emptyKeywords} />
            )
          }
        />
      ) : tab === "keywords" ? (
        <Box overflow="scrollX" borderRadius="medium" border="standard">
          <DomainGridHeader columns={KEYWORD_COLUMNS}>
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnKeyword} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnPosition} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnVolume} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnEstimatedTraffic} />
            </Text>
          </DomainGridHeader>
          <Rows spacing="0" dividers>
            {overview.topKeywords.map((row) => (
              <DomainGridRow key={row.keyword} columns={KEYWORD_COLUMNS}>
                <Text tagName="span" lineClamp={1} weight="medium" size="inherit">
                  {row.keyword}
                </Text>
                <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                  {row.position ?? "—"}
                </Text>
                <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                  {intl.formatNumber(row.volume)}
                </Text>
                <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                  {intl.formatNumber(row.etv, { maximumFractionDigits: 0 })}
                </Text>
              </DomainGridRow>
            ))}
          </Rows>
        </Box>
      ) : (
        <Box overflow="scrollX" borderRadius="medium" border="standard">
          <DomainGridHeader columns={PAGE_COLUMNS}>
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnPage} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnKeywords} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnEstimatedTraffic} />
            </Text>
          </DomainGridHeader>
          <Rows spacing="0" dividers>
            {overview.topPages.map((row) => (
              <DomainGridRow key={row.page} columns={PAGE_COLUMNS}>
                <Text tagName="span" lineClamp={1} font="mono" size="small">
                  {row.page}
                </Text>
                <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                  {intl.formatNumber(row.keywordCount)}
                </Text>
                <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                  {intl.formatNumber(row.etv, { maximumFractionDigits: 0 })}
                </Text>
              </DomainGridRow>
            ))}
          </Rows>
        </Box>
      )}
    </Box>
  );
}
