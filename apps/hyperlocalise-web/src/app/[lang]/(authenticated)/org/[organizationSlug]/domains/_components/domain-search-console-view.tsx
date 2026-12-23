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
import { StatGroup } from "@/components/ui/stat";
import { useId, type FormEvent } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text, TypographyH2, TypographyP } from "@/components/ui/typography";
import { GSC_DATE_RANGES, isGscDateRange, type GscDateRange } from "@/lib/gsc/constants";
import type {
  GscInspection,
  GscPageRow,
  GscPerformanceSnapshot,
  GscQueryRow,
} from "@/lib/gsc/types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";

import { useDomainResearchShellStore } from "../store/domains-store-context";
import { DomainStat } from "./domain-stat";
import { DomainResearchEmpty } from "./domain-research-empty";
import { DomainSearchConsoleConnect } from "./domain-search-console-connect";
import { domainSearchConsoleViewMessages as messages } from "./domain-search-console-view.messages";
import { useDomainSearchConsole } from "./use-domain-search-console";

const QUERY_GRID =
  "grid grid-cols-[minmax(12rem,1.6fr)_repeat(4,minmax(4.5rem,0.5fr))] items-center gap-3 px-3 py-2.5";

function dateRangeMessage(range: GscDateRange) {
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

function integrationsHref(organizationSlug: string) {
  return `/org/${organizationSlug}/integrations`;
}

export const DomainSearchConsoleView = observer(function DomainSearchConsoleView({
  linkedDomainId,
  organizationSlug,
  canManageConnection,
}: {
  linkedDomainId: string;
  organizationSlug: string;
  canManageConnection: boolean;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const store = useDomainResearchShellStore();
  const searchConsoleUi = store.searchConsole;
  const dateRangeId = useId();
  const inspectId = useId();

  const domain = store.domain;
  const localeId = store.localeId;
  const searchConsole = useDomainSearchConsole({
    organizationSlug,
    linkedDomainId,
    domainKey: domain?.domainKey ?? null,
    localeId,
    dateRange: searchConsoleUi.dateRange,
  });

  if (!domain) {
    return null;
  }

  const snapshot = searchConsole.data;
  const canMutate = searchConsole.live && snapshot?.status !== "sample";

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canMutate || snapshot?.status !== "ready") {
      return;
    }
    searchConsoleUi.beginInspect();
    try {
      const body = await goSvcClient.domains.inspectSearchConsole(
        organizationSlug,
        linkedDomainId,
        { url: searchConsoleUi.inspectUrl },
      );
      searchConsoleUi.finishInspect(body.inspection);
    } catch (error) {
      searchConsoleUi.failInspect();
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.inspectError)));
    }
  }

  if (searchConsole.isPending) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.loading} />
      </TypographyP>
    );
  }

  if (searchConsole.isError || !snapshot) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.loadError} />
      </TypographyP>
    );
  }

  if (snapshot.status === "unconfigured") {
    return (
      <DomainResearchEmpty
        title={<FormattedMessage {...messages.unconfiguredTitle} />}
        description={<FormattedMessage {...messages.unconfiguredDescription} />}
      />
    );
  }

  const connectAction = (
    <DomainSearchConsoleConnect
      organizationSlug={organizationSlug}
      linkedDomainId={linkedDomainId}
      canManageConnection={canManageConnection}
    />
  );

  if (snapshot.status === "disconnected") {
    return (
      <DomainResearchEmpty
        title={<FormattedMessage {...messages.connectTitle} />}
        description={<FormattedMessage {...messages.connectDescription} />}
        action={connectAction}
      />
    );
  }

  if (snapshot.status === "needs_reauthorization") {
    return (
      <DomainResearchEmpty
        title={<FormattedMessage {...messages.needsReauthTitle} />}
        description={<FormattedMessage {...messages.needsReauthDescription} />}
        action={connectAction}
      />
    );
  }

  if (snapshot.status === "no_property") {
    return (
      <DomainResearchEmpty
        title={<FormattedMessage {...messages.noPropertyTitle} />}
        description={
          <FormattedMessage
            {...messages.noPropertyDescription}
            values={{ domain: domain.domainKey }}
          />
        }
        action={connectAction}
      />
    );
  }

  const dateRangeItems = GSC_DATE_RANGES.map((range) => ({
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
        <Field className="w-full sm:w-72">
          <FieldLabel htmlFor={dateRangeId}>
            <FormattedMessage {...messages.dateRangeLabel} />
          </FieldLabel>
          <Select
            value={searchConsoleUi.dateRange}
            items={dateRangeItems}
            onValueChange={(value) => {
              if (value && isGscDateRange(value)) {
                searchConsoleUi.setDateRange(value);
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
        {canMutate ? <ConnectionBar organizationSlug={organizationSlug} /> : null}
      </Row>

      <StatGroup>
        <DomainStat
          label={intl.formatMessage(messages.clicks)}
          value={intl.formatNumber(snapshot.totals.clicks)}
          history={snapshot.series.map((point) => ({ date: point.date, value: point.clicks }))}
        />
        <DomainStat
          label={intl.formatMessage(messages.impressions)}
          value={intl.formatNumber(snapshot.totals.impressions)}
          history={snapshot.series.map((point) => ({
            date: point.date,
            value: point.impressions,
          }))}
        />
        <DomainStat
          label={intl.formatMessage(messages.ctr)}
          value={intl.formatNumber(snapshot.totals.ctr, {
            style: "percent",
            maximumFractionDigits: 2,
          })}
          history={snapshot.series.map((point) => ({ date: point.date, value: point.ctr }))}
          formatOptions={{ style: "percent", maximumFractionDigits: 2 }}
        />
        <DomainStat
          label={intl.formatMessage(messages.position)}
          value={intl.formatNumber(snapshot.totals.position, { maximumFractionDigits: 1 })}
          history={snapshot.series.map((point) => ({
            date: point.date,
            value: point.position,
          }))}
          goodWhen="down"
          formatOptions={{ maximumFractionDigits: 1 }}
        />
      </StatGroup>

      <TypographyP size="small" tone="subtle">
        {snapshot.status === "sample" ? (
          <FormattedMessage {...messages.sampleData} />
        ) : (
          <FormattedMessage
            {...messages.liveData}
            values={{ property: snapshot.siteUrl ?? domain.domainKey }}
          />
        )}
      </TypographyP>

      <SearchConsoleTables
        snapshot={snapshot}
        tab={searchConsoleUi.tab}
        onTabChange={(tab) => searchConsoleUi.setTab(tab)}
      />

      {snapshot.status === "ready" ? (
        <Box tagName="section" display="grid" spacing="1.5u">
          <TypographyH2 className="pb-0" size="xlarge">
            <FormattedMessage {...messages.inspectHeading} />
          </TypographyH2>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.inspectDescription} />
          </TypographyP>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => void inspect(event)}
          >
            <Field className="min-w-[16rem] flex-1">
              <FieldLabel htmlFor={inspectId}>
                <FormattedMessage {...messages.inspectLabel} />
              </FieldLabel>
              <Input
                id={inspectId}
                type="url"
                required
                value={searchConsoleUi.inspectUrl}
                placeholder={`https://${domain.domainKey}/`}
                onChange={(event) => searchConsoleUi.setInspectUrl(event.currentTarget.value)}
              />
            </Field>
            <Button
              size="sm"
              type="submit"
              disabled={searchConsoleUi.inspecting || searchConsoleUi.inspectUrl.trim() === ""}
            >
              {searchConsoleUi.inspecting ? <Spinner className="size-3.5" /> : null}
              <FormattedMessage {...messages.inspectCta} />
            </Button>
          </form>
          {searchConsoleUi.inspection ? (
            <InspectionResult inspection={searchConsoleUi.inspection} />
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
});

function ConnectionBar({ organizationSlug }: { organizationSlug: string }) {
  return (
    <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.connectedThroughIntegrations} />
      </TypographyP>
      <Button
        size="sm"
        variant="outline"
        render={<OrgNavLink href={integrationsHref(organizationSlug)} />}
      >
        <FormattedMessage {...messages.manageCta} />
      </Button>
    </Row>
  );
}

function SearchConsoleTables({
  snapshot,
  tab,
  onTabChange,
}: {
  snapshot: GscPerformanceSnapshot;
  tab: "queries" | "pages";
  onTabChange: (tab: "queries" | "pages") => void;
}) {
  const rows = tab === "queries" ? snapshot.queries : snapshot.pages;

  return (
    <Box display="grid" spacing="2u">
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
        <Box overflow="scrollX" borderRadius="medium" border="standard">
          <div
            className={cn(
              QUERY_GRID,
              "border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground",
            )}
          >
            <span>
              {tab === "pages" ? (
                <FormattedMessage {...messages.columnPage} />
              ) : (
                <FormattedMessage {...messages.columnQuery} />
              )}
            </span>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.clicks} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.impressions} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.ctr} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.position} />
            </Text>
          </div>
          <div className="divide-y divide-border">
            {tab === "queries"
              ? snapshot.queries.map((row) => <SearchConsoleQueryRow key={row.query} row={row} />)
              : snapshot.pages.map((row) => <SearchConsolePageRow key={row.page} row={row} />)}
          </div>
        </Box>
      )}
    </Box>
  );
}

function SearchConsoleQueryRow({ row }: { row: GscQueryRow }) {
  return (
    <div className={QUERY_GRID}>
      <Text tagName="span" lineClamp={1} weight="medium" size="inherit">
        {row.query}
      </Text>
      <SearchConsoleMetricCells
        clicks={row.clicks}
        impressions={row.impressions}
        ctr={row.ctr}
        position={row.position}
      />
    </div>
  );
}

function SearchConsolePageRow({ row }: { row: GscPageRow }) {
  return (
    <div className={QUERY_GRID}>
      <Text tagName="span" lineClamp={1} font="mono" size="small">
        {row.page}
      </Text>
      <SearchConsoleMetricCells
        clicks={row.clicks}
        impressions={row.impressions}
        ctr={row.ctr}
        position={row.position}
      />
    </div>
  );
}

function SearchConsoleMetricCells({
  clicks,
  impressions,
  ctr,
  position,
}: {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}) {
  const intl = useIntl();
  return (
    <>
      <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
        {intl.formatNumber(clicks)}
      </Text>
      <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
        {intl.formatNumber(impressions)}
      </Text>
      <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
        {intl.formatNumber(ctr, { style: "percent", maximumFractionDigits: 2 })}
      </Text>
      <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
        {intl.formatNumber(position, { maximumFractionDigits: 1 })}
      </Text>
    </>
  );
}

function InspectionResult({ inspection }: { inspection: GscInspection }) {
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
    <Card size="sm" className="rounded-lg border border-border bg-card py-0 ring-0">
      <CardContent className="grid gap-3 p-4">
        {items.map((item) => (
          <div key={item.label} className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:items-baseline">
            <TypographyP size="small" tone="subtle">
              {item.label}
            </TypographyP>
            <Text lineClamp={1} size="small">
              {item.value}
            </Text>
          </div>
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
