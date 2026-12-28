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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Grid } from "@/components/ui/layout/grid";
import { StatGroup } from "@/components/ui/stat";
import { useId, useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NumberSource } from "@/components/ui/estimate";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";
import { DomainStat } from "@/packages/domains/researching-domains/domain-stat";

import { searchConsoleMessages as messages } from "./search-console.messages";
import {
  SEARCH_DATE_RANGES,
  type PageInspection,
  type SearchDateRange,
  type SearchFigures,
  type SearchPerformance,
} from "./search-performance";

function dateRangeMessage(range: SearchDateRange) {
  switch (range) {
    case "last_7_days":
      return messages.last7Days;
    case "last_28_days":
      return messages.last28Days;
    case "last_3_months":
      return messages.last3Months;
    case "last_6_months":
      return messages.last6Months;
    case "last_12_months":
      return messages.last12Months;
  }
}

type SearchConsoleTab = "queries" | "pages";

/** How people find a domain on Google, from Search Console, and the way to connect it. */
export function SearchConsole({
  domainKey,
  performance,
  dateRange,
  onDateRangeChange,
  connectAction,
  manageLink,
  onInspect,
}: {
  /** The domain's name, such as `acme.com`. */
  domainKey: string;
  performance: SearchPerformance;
  dateRange: SearchDateRange;
  onDateRangeChange: (dateRange: SearchDateRange) => void;
  /** Connects Google, shown while there is nothing to show. */
  connectAction: ReactNode;
  /** The app's link to the connection. Left out for a preview domain. */
  manageLink?: ReactElement;
  /** Asks Google about one page. Left out for a preview domain. */
  onInspect?: (url: string) => Promise<PageInspection>;
}) {
  const intl = useIntl();
  const [tab, setTab] = useState<SearchConsoleTab>("queries");
  const [inspectUrl, setInspectUrl] = useState("");
  // Kept apart from the request, so a failed one leaves the last result on screen.
  const [inspection, setInspection] = useState<PageInspection | null>(null);
  const dateRangeId = useId();
  const inspectId = useId();
  const inspectFailure = useFailureNotice();
  const inspecting = useAction({
    onStart: inspectFailure.clear,
    run: async (url: string) => onInspect?.(url),
    onDone: (result) => setInspection(result ?? null),
    onFail: (_url, error) => inspectFailure.show(intl.formatMessage(messages.inspectError), error),
  });

  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (onInspect) inspecting.start(inspectUrl);
  }

  switch (performance.status) {
    case "unconfigured":
      return (
        <DomainResearchEmpty
          title={<FormattedMessage {...messages.unconfiguredTitle} />}
          description={<FormattedMessage {...messages.unconfiguredDescription} />}
        />
      );
    case "disconnected":
      return (
        <DomainResearchEmpty
          firstUse
          title={<FormattedMessage {...messages.connectTitle} />}
          description={<FormattedMessage {...messages.connectDescription} />}
          action={connectAction}
        />
      );
    case "needs_reauthorization":
      return (
        <DomainResearchEmpty
          title={<FormattedMessage {...messages.needsReauthTitle} />}
          description={<FormattedMessage {...messages.needsReauthDescription} />}
          action={connectAction}
        />
      );
    case "no_property":
      return (
        <DomainResearchEmpty
          title={<FormattedMessage {...messages.noPropertyTitle} />}
          description={
            <FormattedMessage {...messages.noPropertyDescription} values={{ domain: domainKey }} />
          }
          action={connectAction}
        />
      );
  }

  const dateRangeItems = SEARCH_DATE_RANGES.map((range) => ({
    value: range,
    label: intl.formatMessage(dateRangeMessage(range)),
  }));

  return (
    <Box display="grid" spacing="3u">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="end"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Field width="lg">
          <FieldLabel htmlFor={dateRangeId}>
            <FormattedMessage {...messages.dateRangeLabel} />
          </FieldLabel>
          <Select
            value={dateRange}
            items={dateRangeItems}
            onValueChange={(value) => {
              if (value) {
                onDateRangeChange(value);
              }
            }}
          >
            <SelectTrigger id={dateRangeId} width="full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {dateRangeItems.map((item) => (
                  <SelectItem key={item.value} value={item.value} label={item.label}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {manageLink ? <ConnectionBar manageLink={manageLink} /> : null}
      </Row>

      <StatGroup>
        <DomainStat
          label={intl.formatMessage(messages.clicks)}
          value={intl.formatNumber(performance.totals.clicks)}
          history={performance.series.map((point) => ({ date: point.date, value: point.clicks }))}
        />
        <DomainStat
          label={intl.formatMessage(messages.impressions)}
          value={intl.formatNumber(performance.totals.impressions)}
          history={performance.series.map((point) => ({
            date: point.date,
            value: point.impressions,
          }))}
        />
        <DomainStat
          label={intl.formatMessage(messages.ctr)}
          value={intl.formatNumber(performance.totals.ctr, {
            style: "percent",
            maximumFractionDigits: 2,
          })}
          history={performance.series.map((point) => ({ date: point.date, value: point.ctr }))}
          formatOptions={{ style: "percent", maximumFractionDigits: 2 }}
        />
        <DomainStat
          label={intl.formatMessage(messages.position)}
          value={intl.formatNumber(performance.totals.position, { maximumFractionDigits: 1 })}
          history={performance.series.map((point) => ({
            date: point.date,
            value: point.position,
          }))}
          goodWhen="down"
          formatOptions={{ maximumFractionDigits: 1 }}
        />
      </StatGroup>

      {performance.status === "sample" ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.sampleData} />
        </TypographyP>
      ) : (
        <NumberSource kind="measured">
          <FormattedMessage
            {...messages.liveData}
            values={{ property: performance.siteUrl ?? domainKey }}
          />
        </NumberSource>
      )}

      <SearchConsoleTables performance={performance} tab={tab} onTabChange={setTab} />

      {performance.status === "ready" ? (
        <Box tagName="section" display="grid" spacing="1.5u">
          <Title tagName="h2" typographyRole="section-title">
            <FormattedMessage {...messages.inspectHeading} />
          </Title>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.inspectDescription} />
          </TypographyP>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => inspect(event)}>
            <Field width="fill">
              <FieldLabel htmlFor={inspectId}>
                <FormattedMessage {...messages.inspectLabel} />
              </FieldLabel>
              <Input
                id={inspectId}
                type="url"
                required
                value={inspectUrl}
                placeholder={`https://${domainKey}/`}
                onChange={(event) => setInspectUrl(event.currentTarget.value)}
              />
            </Field>
            <Button
              size="sm"
              type="submit"
              pending={inspecting.isPending}
              disabled={inspectUrl.trim() === ""}
            >
              <FormattedMessage {...messages.inspectCta} />
            </Button>
          </form>
          {inspectFailure.notice}
          {inspection ? <InspectionResult inspection={inspection} /> : null}
        </Box>
      ) : null}
    </Box>
  );
}

function ConnectionBar({ manageLink }: { manageLink: ReactElement }) {
  return (
    <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.connectedThroughIntegrations} />
      </TypographyP>
      <Button size="sm" variant="outline" render={manageLink}>
        <FormattedMessage {...messages.manageCta} />
      </Button>
    </Row>
  );
}

type SearchRow = SearchFigures & { name: string };

function SearchConsoleTables({
  performance,
  tab,
  onTabChange,
}: {
  performance: SearchPerformance;
  tab: SearchConsoleTab;
  onTabChange: (tab: SearchConsoleTab) => void;
}) {
  const intl = useIntl();
  const layouts = {
    queries: useTableLayout("search-queries"),
    pages: useTableLayout("search-pages"),
  };
  const table = layouts[tab];
  const rows: SearchRow[] =
    tab === "queries"
      ? performance.queries.map((row) => ({ ...row, name: row.query }))
      : performance.pages.map((row) => ({ ...row, name: row.page }));
  const figure = (
    id: keyof SearchFigures,
    label: string,
    format?: Parameters<typeof intl.formatNumber>[1],
  ): GroupedTableColumn<SearchRow> => ({
    id,
    label,
    numeric: true,
    width: "compact",
    minRem: 6.5,
    sortValue: (row) => row[id],
    cell: (row) => intl.formatNumber(row[id], format),
  });
  const columns: GroupedTableColumn<SearchRow>[] = [
    {
      id: "name",
      label: intl.formatMessage(tab === "pages" ? messages.columnPage : messages.columnQuery),
      primary: true,
      sortValue: ({ name }) => name,
      cell: ({ name }) => <RowName name={name} fullName={name} />,
    },
    figure("clicks", intl.formatMessage(messages.clicks)),
    figure("impressions", intl.formatMessage(messages.impressions)),
    figure("ctr", intl.formatMessage(messages.ctr), { style: "percent", maximumFractionDigits: 2 }),
    figure("position", intl.formatMessage(messages.position), { maximumFractionDigits: 1 }),
  ];

  return (
    <Box display="grid" spacing="2u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" constrainChildren={false}>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value === "queries" || value === "pages") {
              onTabChange(value);
            }
          }}
        >
          <TabsList>
            <TabsTrigger value="queries">
              <FormattedMessage {...messages.queriesTab} />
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
          title={
            tab === "pages" ? (
              <FormattedMessage {...messages.emptyPages} />
            ) : (
              <FormattedMessage {...messages.emptyQueries} />
            )
          }
        />
      ) : (
        <ListTable
          ariaLabel={intl.formatMessage(tab === "pages" ? messages.pagesTab : messages.queriesTab)}
          columns={columns}
          table={table}
          rows={rows}
          getRowId={({ name }) => name}
          onPhones="columns"
        />
      )}
    </Box>
  );
}

function InspectionResult({ inspection }: { inspection: PageInspection }) {
  const intl = useIntl();
  const status = inspection.indexStatusResult;
  const items = [
    status?.verdict
      ? { label: intl.formatMessage(messages.inspectVerdict), value: status.verdict }
      : null,
    status?.coverageState
      ? { label: intl.formatMessage(messages.inspectCoverage), value: status.coverageState }
      : null,
    status?.indexingState
      ? { label: intl.formatMessage(messages.inspectIndexing), value: status.indexingState }
      : null,
    status?.lastCrawlTime
      ? {
          label: intl.formatMessage(messages.inspectCrawl),
          value: intl.formatDate(new Date(status.lastCrawlTime), {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        }
      : null,
    status?.googleCanonical
      ? { label: intl.formatMessage(messages.inspectCanonical), value: status.googleCanonical }
      : null,
  ].filter((item): item is { label: string; value: string } => item !== null);

  return (
    <Card size="sm">
      <CardContent spacing="1.5u">
        {items.map((item) => (
          <Grid
            key={item.label}
            columns={{ base: 1, small: ["10rem", "fill"] }}
            spacing="0.5u"
            alignY="start"
          >
            <TypographyP size="small" tone="subtle">
              {item.label}
            </TypographyP>
            <Text lineClamp={1} size="small">
              {item.value}
            </Text>
          </Grid>
        ))}
        {inspection.inspectionResultLink ? (
          <a
            href={inspection.inspectionResultLink}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-foreground underline underline-offset-4"
          >
            <FormattedMessage {...messages.inspectOpen} />
          </a>
        ) : null}
      </CardContent>
    </Card>
  );
}
