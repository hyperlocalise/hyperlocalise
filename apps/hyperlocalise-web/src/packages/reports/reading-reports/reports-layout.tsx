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
import { InfoIcon } from "@phosphor-icons/react";
import type { ReactElement, ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text } from "@/components/ui/typography";
import { reportNamesMessages as reportNames } from "@/packages/reports/filtering-reports/report-names.messages";
import type { ReportSettings } from "@/packages/reports/filtering-reports/report-settings";
import {
  reportsGroupOf,
  type ReportsGroup,
  type ReportsTab,
  visibleReportsGroups,
} from "@/packages/reports/filtering-reports/reports-url-state";

import { reportsLayoutMessages as messages } from "./reports-layout.messages";

const GROUP_LABELS = {
  overview: messages.groupOverview,
  output: messages.groupOutput,
  people: messages.groupPeople,
  money: messages.groupMoney,
} satisfies Record<ReportsGroup, unknown>;

const TAB_LABELS = {
  activity: reportNames.tabActivity,
  words: reportNames.tabWords,
  contributors: reportNames.tabContributors,
  time: reportNames.tabTime,
  ai: reportNames.tabAi,
  costs: reportNames.tabCosts,
  estimate: reportNames.tabEstimate,
  budgets: reportNames.tabBudgets,
} satisfies Record<ReportsTab, unknown>;

/**
 * The frame of the Reports page: its reports in a few groups of tabs, with the open one under its
 * filters.
 */
export function ReportsLayout({
  tab,
  tabs,
  settings,
  projectLink,
  emailsButton,
  savedViews,
  renderFilterBar,
  onTabChange,
  children,
}: {
  tab: ReportsTab;
  /** The reports this person can see. */
  tabs: readonly ReportsTab[];
  settings: Pick<ReportSettings, "financial" | "startedAt" | "summary">;
  /** On a project's own Reports page: a link to the project (`ReportsProjectLabel`). */
  projectLink?: ReactElement;
  /** Opens the schedule for the open report, for the reports that can come by email. */
  emailsButton?: ReactNode;
  savedViews: ReactNode;
  /** The open report's filters (`ReportsFilterBar`), with `leading` shown first in the bar. */
  renderFilterBar: (leading: ReactNode) => ReactNode;
  onTabChange: (tab: ReportsTab) => void;
  /** The open report. */
  children: ReactNode;
}) {
  const intl = useIntl();
  const groups = visibleReportsGroups(tabs);
  const group = reportsGroupOf(tab);
  const groupTabs = groups.find((entry) => entry.group === group)?.tabs ?? [tab];
  return (
    <Tabs
      value={group}
      onValueChange={(value) => {
        const next = groups.find((entry) => entry.group === value);
        if (next) onTabChange(next.tabs[0]);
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
            <ReportsStatus startedAt={settings.startedAt} projectLink={projectLink} />
            {emailsButton}
          </Row>
        </Row>
        {settings.summary.pendingDays > 0 ? (
          <Text size="xsmall" tone="subtle">
            {intl.formatMessage(messages.summaryPending)}
          </Text>
        ) : null}
        {!settings.financial ? (
          <Text size="xsmall" tone="subtle">
            {intl.formatMessage(messages.ownTimeOnly)}
          </Text>
        ) : null}
      </Rows>
      <TabsContent value={group} spacing="3u">
        <Rows spacing="1.5u">
          {savedViews}
          {renderFilterBar(
            groupTabs.length > 1 ? (
              <ReportViewPills
                label={intl.formatMessage(messages.viewsLabel)}
                value={tab}
                options={groupTabs.map((value) => ({
                  value,
                  label: intl.formatMessage(TAB_LABELS[value]),
                }))}
                onChange={(value) => onTabChange(value)}
              />
            ) : null,
          )}
        </Rows>
        <Box key={tab}>{children}</Box>
      </TabsContent>
    </Tabs>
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
  startedAt,
  projectLink,
}: {
  startedAt: string | null;
  projectLink?: ReactElement;
}) {
  const intl = useIntl();
  return (
    <Row spacing="0.5u" alignY="center" textSize="xsmall" textTone="subtle" width="auto">
      <Text tagName="span" size="inherit">
        {startedAt
          ? intl.formatMessage(messages.recordingSince, {
              date: intl.formatDate(startedAt, {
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
          {projectLink}
        </PopoverContent>
      </Popover>
    </Row>
  );
}

/** The page's place while its settings load. */
export function ReportsSkeleton() {
  return (
    <>
      <Skeleton shape="control" height={9} width="full" maxWidth={112} />
      <Skeleton shape="round" height={7} width="full" maxWidth={168} />
      <Skeleton shape="control" height={21} width="full" />
      <Skeleton shape="control" height={80} width="full" />
    </>
  );
}
