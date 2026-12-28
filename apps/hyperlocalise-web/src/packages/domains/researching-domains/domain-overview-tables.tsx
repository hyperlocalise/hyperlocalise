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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { DomainResearchEmpty } from "./domain-research-empty";
import { domainOverviewMessages as messages } from "./domain-overview.messages";
import type { DomainRankings } from "./domain-research";

/** A keyword or a page. */
type RankedRow = {
  name: string;
  etv: number;
  position?: number;
  volume?: number;
  keywordCount?: number;
};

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
  const layouts = {
    keywords: useTableLayout("domain-keywords"),
    pages: useTableLayout("domain-pages"),
  };
  const table = layouts[tab];
  const rows: RankedRow[] =
    tab === "keywords"
      ? overview.topKeywords.map((row) => ({ ...row, name: row.keyword }))
      : overview.topPages.map((row) => ({ ...row, name: row.page }));
  const FIGURE = { numeric: true, width: "compact", minRem: 6.5 } as const;
  const columns: GroupedTableColumn<RankedRow>[] = [
    {
      id: "name",
      label: intl.formatMessage(tab === "keywords" ? messages.columnKeyword : messages.columnPage),
      primary: true,
      sortValue: ({ name }) => name,
      cell: ({ name }) => <RowName name={name} fullName={name} />,
    },
    ...(tab === "keywords"
      ? [
          {
            ...FIGURE,
            id: "position",
            label: intl.formatMessage(messages.columnPosition),
            sortValue: ({ position }: RankedRow) => position,
            cell: ({ position }: RankedRow) => position,
          },
          {
            ...FIGURE,
            id: "volume",
            label: intl.formatMessage(messages.columnVolume),
            sortValue: ({ volume }: RankedRow) => volume,
            cell: ({ volume = 0 }: RankedRow) => <Estimate value={volume} precision="exact" />,
          },
        ]
      : [
          {
            ...FIGURE,
            id: "keywords",
            label: intl.formatMessage(messages.columnKeywords),
            sortValue: ({ keywordCount }: RankedRow) => keywordCount,
            cell: ({ keywordCount = 0 }: RankedRow) => intl.formatNumber(keywordCount),
          },
        ]),
    {
      ...FIGURE,
      id: "traffic",
      label: intl.formatMessage(messages.columnTraffic),
      sortValue: ({ etv }) => etv,
      cell: ({ etv }) => <Estimate value={etv} />,
    },
  ];

  return (
    <Box display="grid" spacing="2u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" constrainChildren={false}>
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
        {rows.length > 0 ? <TableColumnsMenu columns={columns} table={table} /> : null}
      </Row>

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
      ) : (
        <ListTable
          ariaLabel={intl.formatMessage(tab === "pages" ? messages.pagesTab : messages.keywordsTab)}
          columns={columns}
          table={table}
          rows={rows}
          getRowId={({ name }) => name}
          onPhones="columns"
        />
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
