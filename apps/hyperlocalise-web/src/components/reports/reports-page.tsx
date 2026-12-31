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
import { useState } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Box } from "@/components/ui/layout/box";
import { PageHeaderTitle } from "@/components/ui/page-header";
import { useOptionalUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import { reportWeekStart } from "@/lib/user-preferences/user-preferences";
import { isReportEmailReport } from "@/packages/reports/emailing-reports/report-email-view";
import {
  MEMBER_TABS,
  REPORTS_TABS,
  type ReportsTab,
  type ReportsUrlState,
  withProjectLanguage,
} from "@/packages/reports/filtering-reports/reports-url-state";
import { chosenRateCard } from "@/packages/reports/filtering-reports/use-reports-filters";
import { ReportsLayout, ReportsSkeleton } from "@/packages/reports/reading-reports/reports-layout";
import { reportsLayoutMessages as messages } from "@/packages/reports/reading-reports/reports-layout.messages";
import { ReportLoadFailed } from "@/packages/reports/showing-figures/report-section";

import { ReportSavedViews } from "./report-saved-views";
import { isRefusedRead, useReportSettings } from "./reports-queries";
import { useReportsUrlState } from "./use-reports-url-state";
import { WorkspaceManageRatesSheet } from "./workspace-pricing-dialogs";
import { WorkspaceReportEmailsButton } from "./workspace-report-emails-button";
import {
  WorkspaceActivityTab,
  WorkspaceAiUsageTab,
  WorkspaceBudgetsTab,
  WorkspaceContributorsTab,
  WorkspaceCostEstimateTab,
  WorkspaceCostsTab,
  WorkspaceTimeTab,
  WorkspaceWordCountsTab,
} from "./workspace-report-tabs";
import { WorkspaceReportsFilterBar } from "./workspace-reports-filter-bar";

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
  const account = useOptionalUserPreferences();
  const [ratesOpen, setRatesOpen] = useState(false);

  // The weeks of some reports start on a day from the account, so it loads before they are read.
  if (settings.isPending || account?.isLoading)
    return (
      <Box tagName="main" display="flex" width="full" flexDirection="column" spacing="3u">
        <PageHeaderTitle visibility="shell">{intl.formatMessage(messages.title)}</PageHeaderTitle>
        <ReportsSkeleton />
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
  const effective = { ...state, tab, projectId: projectId ?? state.projectId };
  const weekStart = account ? reportWeekStart(account.preferences.weekStart) : undefined;
  const input = {
    organizationSlug,
    state: effective,
    today: data.today,
    startedDay: data.startedDay,
    weekStart,
  };
  const update = (change: Partial<ReportsUrlState>) =>
    updateUrl(withProjectLanguage(effective, change, data.projects));
  const rateCardName = chosenRateCard(effective, data);

  const report = (value: ReportsTab) => {
    switch (value) {
      case "activity":
        return <WorkspaceActivityTab input={input} onChange={update} />;
      case "words":
        return <WorkspaceWordCountsTab input={input} onChange={update} />;
      case "contributors":
        return <WorkspaceContributorsTab input={input} onChange={update} />;
      case "time":
        return <WorkspaceTimeTab input={input} settings={data} onChange={update} />;
      case "ai":
        return <WorkspaceAiUsageTab input={input} onChange={update} />;
      case "costs":
        return <WorkspaceCostsTab input={input} />;
      case "estimate":
        return (
          <WorkspaceCostEstimateTab input={input} rateCardName={rateCardName} onChange={update} />
        );
      case "budgets":
        return (
          <WorkspaceBudgetsTab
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
      <ReportsLayout
        tab={tab}
        tabs={tabs}
        settings={data}
        onTabChange={(next) => update({ tab: next })}
        // Where the project's state now is: not counted here.
        projectLink={
          projectId ? (
            <OrgNavLink
              className="underline underline-offset-4"
              href={buildProjectPath(organizationSlug, projectId)}
            >
              {intl.formatMessage(messages.languagesLink)}
            </OrgNavLink>
          ) : undefined
        }
        emailsButton={
          data.financial && isReportEmailReport(tab) ? (
            <WorkspaceReportEmailsButton
              organizationSlug={organizationSlug}
              report={tab}
              state={effective}
              settings={data}
            />
          ) : null
        }
        savedViews={
          <ReportSavedViews
            organizationSlug={organizationSlug}
            tabs={tabs}
            fixedProjectId={projectId}
            state={effective}
            onOpen={updateUrl}
          />
        }
        renderFilterBar={(leading) => (
          <WorkspaceReportsFilterBar
            organizationSlug={organizationSlug}
            tab={tab}
            state={effective}
            settings={data}
            fixedProjectId={projectId}
            weekStart={weekStart}
            onChange={update}
            onOpenRates={() => setRatesOpen(true)}
            leading={leading}
          />
        )}
      >
        {report(tab)}
      </ReportsLayout>
      {ratesOpen ? (
        <WorkspaceManageRatesSheet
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
