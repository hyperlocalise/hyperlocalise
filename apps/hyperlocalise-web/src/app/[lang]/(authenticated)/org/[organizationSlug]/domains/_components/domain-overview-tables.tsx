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
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/primitives/cn";

import { DomainResearchEmpty } from "./domain-research-empty";
import { domainOverviewViewMessages as messages } from "./domain-overview-view.messages";
import type { DomainOverview } from "@/lib/domains/domain-overview";
import { useDomainResearchShellStore } from "../store/domains-store-context";

const KEYWORD_GRID =
  "grid grid-cols-[minmax(12rem,1.4fr)_repeat(3,minmax(4.5rem,0.55fr))] items-center gap-3 px-3 py-2.5";
const PAGE_GRID =
  "grid grid-cols-[minmax(12rem,1.4fr)_repeat(2,minmax(4.5rem,0.55fr))] items-center gap-3 px-3 py-2.5";

export const DomainOverviewTables = observer(function DomainOverviewTables({
  overview,
}: {
  overview: DomainOverview;
}) {
  const intl = useIntl();
  const { ui } = useDomainResearchShellStore();
  const tab = ui.overviewTab;
  const rows = tab === "keywords" ? overview.topKeywords : overview.topPages;

  return (
    <Box display="grid" spacing="2u">
      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (value === "keywords" || value === "pages") {
            ui.setOverviewTab(value);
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
          <div
            className={cn(
              KEYWORD_GRID,
              "border-b border-border bg-muted-faint text-xs font-medium text-muted-foreground",
            )}
          >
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
          </div>
          <Rows spacing="0" dividers>
            {overview.topKeywords.map((row) => (
              <div key={row.keyword} className={KEYWORD_GRID}>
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
              </div>
            ))}
          </Rows>
        </Box>
      ) : (
        <Box overflow="scrollX" borderRadius="medium" border="standard">
          <div
            className={cn(
              PAGE_GRID,
              "border-b border-border bg-muted-faint text-xs font-medium text-muted-foreground",
            )}
          >
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnPage} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnKeywords} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnEstimatedTraffic} />
            </Text>
          </div>
          <Rows spacing="0" dividers>
            {overview.topPages.map((row) => (
              <div key={row.page} className={PAGE_GRID}>
                <Text tagName="span" lineClamp={1} font="mono" size="small">
                  {row.page}
                </Text>
                <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                  {intl.formatNumber(row.keywordCount)}
                </Text>
                <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                  {intl.formatNumber(row.etv, { maximumFractionDigits: 0 })}
                </Text>
              </div>
            ))}
          </Rows>
        </Box>
      )}
    </Box>
  );
});
