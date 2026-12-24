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
"use client";

import { InfoIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { PageHeaderTitle } from "@/components/ui/page-header";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { buildProjectPath } from "@/components/app-shell/navigation-config";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { ActivityTab } from "./activity-tab";
import { AiUsageTab } from "./ai-usage-tab";
import { BudgetsTab } from "./budgets-tab";
import { ContributorsTab } from "./contributors-tab";
import { CostEstimateTab } from "./cost-estimate-tab";
import { CostsTab } from "./costs-tab";
import { ManageRatesSheet } from "./manage-rates-sheet";
import { ReportEmailsButton } from "./report-emails-dialog";
import { isReportEmailReport } from "./report-email-view";
import { ReportSavedViews } from "./report-saved-views";
import { ReportLoadFailed } from "./report-section";
import { ReportsFilterBar } from "./reports-filter-bar";
import { chosenRateCard } from "./use-reports-filters";
import { reportsPageMessages as messages } from "./reports-page.messages";
import { isRefusedRead, useReportSettings, type ReportSettings } from "./reports-queries";
import {
  MEMBER_TABS,
  REPORTS_TABS,
  reportsGroupOf,
  visibleReportsGroups,
  withProjectLanguage,
  type ReportsGroup,
  type ReportsTab,
  type ReportsUrlState,
} from "./reports-url-state";
import { TimeTab } from "./time-tab";
import { useReportsUrlState } from "./use-reports-url-state";
import { WordCountsTab } from "./word-counts-tab";

const GROUP_LABELS = {
  overview: messages.groupOverview,
  output: messages.groupOutput,
  people: messages.groupPeople,
  money: messages.groupMoney,
} satisfies Record<ReportsGroup, unknown>;

const TAB_LABELS = {
  activity: messages.tabActivity,
  words: messages.tabWords,
  contributors: messages.tabContributors,
  time: messages.tabTime,
  ai: messages.tabAi,
  costs: messages.tabCosts,
  estimate: messages.tabEstimate,
  budgets: messages.tabBudgets,
} satisfies Record<ReportsTab, unknown>;

/**
 * The Reports page, for the whole workspace or, with `projectId`, one project. Its reports sit in
 * a few groups of tabs; the chosen report, dates and filters live in the URL. Reports about money
 * show only to roles that can see costs.
 */
export function ReportsPage({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId?: string;
}) {
  const intl = useIntl();
  const { state, update: updateUrl } = useReportsUrlState();
  const settings = useReportSettings(organizationSlug);
  const [ratesOpen, setRatesOpen] = useState(false);

  if (settings.isPending)
    return (
      <Box tagName="main" display="flex" width="full" flexDirection="column" spacing="3u">
        <PageHeaderTitle visibility="shell">{intl.formatMessage(messages.title)}</PageHeaderTitle>
        <Skeleton shape="control" height={9} width="full" maxWidth={112} />
        <Skeleton shape="round" height={7} width="full" maxWidth={168} />
        <Skeleton shape="control" height={21} width="full" />
        <Skeleton shape="control" height={80} width="full" />
      </Box>
    );
  // Settings that fail to reload keep the page and any open sheet, unless go-svc refused them.
  if (!settings.data || (settings.isError && isRefusedRead(settings.error)))
    return (
      <Box tagName="main" display="flex" width="full" flexDirection="column" spacing="2u">
        <PageHeaderTitle visibility="shell">{intl.formatMessage(messages.title)}</PageHeaderTitle>
        <ReportLoadFailed error={settings.error} retry={settings.refetch} />
      </Box>
    );

  const data = settings.data;
  // Reports are for the roles that see what work costs; other members see only their own time.
  const tabs = data.financial ? REPORTS_TABS : MEMBER_TABS;
  const tab = tabs.includes(state.tab) ? state.tab : tabs[0];
  const groups = visibleReportsGroups(tabs);
  const effective = { ...state, tab, projectId: projectId ?? state.projectId };
  const input = {
    organizationSlug,
    state: effective,
    today: data.today,
    startedDay: data.startedDay,
  };
  const update = (change: Partial<ReportsUrlState>) =>
    updateUrl(withProjectLanguage(effective, change, data.projects));
  const rateCardName = chosenRateCard(effective, data);
  const group = reportsGroupOf(tab);
  const groupTabs = groups.find((entry) => entry.group === group)?.tabs ?? [tab];

  const report = (value: ReportsTab) => {
    switch (value) {
      case "activity":
        return <ActivityTab input={input} onChange={update} />;
      case "words":
        return <WordCountsTab input={input} onChange={update} />;
      case "contributors":
        return <ContributorsTab input={input} onChange={update} />;
      case "time":
        return <TimeTab input={input} settings={data} onChange={update} />;
      case "ai":
        return <AiUsageTab input={input} onChange={update} />;
      case "costs":
        return <CostsTab input={input} />;
      case "estimate":
        return <CostEstimateTab input={input} rateCardName={rateCardName} onChange={update} />;
      case "budgets":
        return (
          <BudgetsTab
            organizationSlug={organizationSlug}
            settings={data}
            projectId={effective.projectId}
          />
        );
    }
  };

  return (
    <Box
      tagName="main"
      display="flex"
      width="full"
      flexDirection="column"
      spacing="3u"
      data-testid="page-reports"
    >
      <PageHeaderTitle visibility="shell">{intl.formatMessage(messages.title)}</PageHeaderTitle>
      {settings.isError ? <ReportLoadFailed kept retry={settings.refetch} /> : null}
      <Tabs
        value={group}
        onValueChange={(value) => {
          const next = groups.find((entry) => entry.group === value);
          if (next) update({ tab: next.tabs[0] });
        }}
        spacing="3u"
      >
        <Rows spacing="1u">
          <Row
            spacing="3u"
            spacingY="1u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            {/* One group needs no tabs of its own: its reports' tabs below are enough. */}
            {groups.length > 1 ? (
              <TabsList variant="line" aria-label={intl.formatMessage(messages.tabsLabel)}>
                {groups.map((entry) => (
                  <TabsTrigger key={entry.group} value={entry.group}>
                    {intl.formatMessage(GROUP_LABELS[entry.group])}
                  </TabsTrigger>
                ))}
              </TabsList>
            ) : null}
            <Row spacing="1.5u" alignY="center" width="auto">
              <ReportsStatus
                organizationSlug={organizationSlug}
                projectId={projectId}
                settings={data}
              />
              {data.financial && isReportEmailReport(tab) ? (
                <ReportEmailsButton
                  organizationSlug={organizationSlug}
                  report={tab}
                  state={effective}
                  settings={data}
                />
              ) : null}
            </Row>
          </Row>
          {data.summary.pendingDays > 0 ? (
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(messages.summaryPending)}
            </Text>
          ) : null}
          {!data.financial ? (
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(messages.ownTimeOnly)}
            </Text>
          ) : null}
        </Rows>
        <TabsContent value={group} spacing="3u">
          <Rows spacing="1.5u">
            <ReportSavedViews
              organizationSlug={organizationSlug}
              tabs={tabs}
              fixedProjectId={projectId}
              state={effective}
              onOpen={updateUrl}
            />
            <ReportsFilterBar
              organizationSlug={organizationSlug}
              tab={tab}
              state={effective}
              settings={data}
              fixedProjectId={projectId}
              onChange={update}
              onOpenRates={() => setRatesOpen(true)}
              leading={
                groupTabs.length > 1 ? (
                  <ReportViewPills
                    label={intl.formatMessage(messages.viewsLabel)}
                    value={tab}
                    options={groupTabs.map((value) => ({
                      value,
                      label: intl.formatMessage(TAB_LABELS[value]),
                    }))}
                    onChange={(value) => update({ tab: value })}
                  />
                ) : null
              }
            />
          </Rows>
          <Box key={tab}>{report(tab)}</Box>
        </TabsContent>
      </Tabs>
      {ratesOpen ? (
        <ManageRatesSheet
          organizationSlug={organizationSlug}
          settings={data}
          cardName={rateCardName}
          onCardChange={(rateCard) => update({ rateCard })}
          onClose={() => setRatesOpen(false)}
        />
      ) : null}
    </Box>
  );
}

/** The reports inside a group, as pills like the Issues list's views. */
function ReportViewPills({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: ReportsTab;
  options: { value: ReportsTab; label: string }[];
  onChange: (value: ReportsTab) => void;
}) {
  return (
    <SegmentedControl
      aria-label={label}
      variant="pill"
      size="compact"
      value={value}
      onValueChange={onChange}
    >
      {options.map((option) => (
        <SegmentedControlItem key={option.value} value={option.value}>
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

/** When Reports began recording, with how the figures are counted behind an info button. */
function ReportsStatus({
  organizationSlug,
  projectId,
  settings,
}: {
  organizationSlug: string;
  projectId?: string;
  settings: ReportSettings;
}) {
  const intl = useIntl();
  return (
    <Row spacing="0.5u" alignY="center" textSize="xsmall" textTone="subtle" width="auto">
      <Text tagName="span" size="inherit">
        {settings.startedAt
          ? intl.formatMessage(messages.recordingSince, {
              date: intl.formatDate(settings.startedAt, {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              }),
            })
          : intl.formatMessage(messages.notRecording)}
      </Text>
      <Popover>
        <PopoverTrigger
          render={
            <Button
              variant="quiet"
              size="icon-xs"
              aria-label={intl.formatMessage(messages.aboutFigures)}
              shape="pill"
            />
          }
        >
          <InfoIcon aria-hidden className="size-3.5" />
        </PopoverTrigger>
        <PopoverContent align="end" spacing="1u">
          <Text size="inherit">{intl.formatMessage(messages.freshness)}</Text>
          <Text size="inherit">{intl.formatMessage(messages.utcDays)}</Text>
          {/* Where the project's state now is: not counted here. */}
          {projectId ? (
            <Link
              className="underline underline-offset-4"
              href={buildProjectPath(organizationSlug, projectId)}
            >
              {intl.formatMessage(messages.languagesLink)}
            </Link>
          ) : null}
        </PopoverContent>
      </Popover>
    </Row>
  );
}
