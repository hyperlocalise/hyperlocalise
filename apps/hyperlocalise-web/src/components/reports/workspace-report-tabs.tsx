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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { buildPlanUsageHref } from "@/lib/billing/plan-usage";
import { VISUAL_NODE_DESCRIPTIONS } from "@/lib/visual-workflows/catalog/node-descriptions";
import type { ReportSettings } from "@/packages/reports/filtering-reports/report-settings";
import type { ReportsUrlState } from "@/packages/reports/filtering-reports/reports-url-state";
import { ActivityTab } from "@/packages/reports/reading-reports/activity-tab";
import { AiUsageTab } from "@/packages/reports/reading-reports/ai-usage-tab";
import { BudgetsTab } from "@/packages/reports/reading-reports/budgets-tab";
import { ContributorsTab } from "@/packages/reports/reading-reports/contributors-tab";
import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { EMAIL_IMAGES_PATH } from "@/lib/brand/brand-assets";
import { flagRegion } from "@/lib/i18n/flag-region";
import { CostEstimateTab } from "@/packages/reports/reading-reports/cost-estimate-tab";
import { CostsTab } from "@/packages/reports/reading-reports/costs-tab";
import { TimeTab } from "@/packages/reports/reading-reports/time-tab";
import { WordCountsTab } from "@/packages/reports/reading-reports/word-counts-tab";

import { aiModelName } from "./ai-model-name";
import {
  useActivityReport,
  useAiUsage,
  useBudgets,
  useContributors,
  useCostEstimate,
  useCosts,
  useLoggedTime,
  useReportCsv,
  useStepTimes,
  useWordCounts,
  useWordSeries,
} from "./reports-queries";
import {
  aiUsageQuery,
  budgetsQuery,
  contributorsQuery,
  costEstimateQuery,
  costsQuery,
  loggedTimeQuery,
  type SectionInput,
  stepTimesQuery,
  wordCountsQuery,
} from "./reports-section-queries";
import { toReportRead } from "./to-report-read";
import { useReportPeople } from "./use-report-people";
import { WorkspaceSetBudgetDialog } from "./workspace-pricing-dialogs";
import { WorkspaceLogTimeDialog } from "./workspace-time-dialogs";

/** The Reports page's reports, each with the figures it loads and its download. */

type TabProps = {
  input: SectionInput;
  onChange: (change: Partial<ReportsUrlState>) => void;
};

function workflowStepName(nodeType: string) {
  return (
    (VISUAL_NODE_DESCRIPTIONS as Record<string, { title: string } | undefined>)[nodeType]?.title ??
    nodeType
  );
}

export function WorkspaceActivityTab({ input, onChange }: TabProps) {
  const csv = useReportCsv(input.organizationSlug);
  return (
    <ActivityTab
      view={input}
      activity={toReportRead(useActivityReport(input))}
      stepTimes={toReportRead(useStepTimes(input))}
      workflowStepName={workflowStepName}
      onDownloadStepTimes={() => csv.section("step-times", stepTimesQuery(input))}
      onChange={onChange}
    />
  );
}

export function WorkspaceWordCountsTab({ input, onChange }: TabProps) {
  const csv = useReportCsv(input.organizationSlug);
  return (
    <WordCountsTab
      view={input}
      counts={toReportRead(useWordCounts(input))}
      series={toReportRead(useWordSeries(input))}
      onDownload={() => csv.section("words", wordCountsQuery(input))}
      onChange={onChange}
    />
  );
}

export function WorkspaceContributorsTab({ input, onChange }: TabProps) {
  const csv = useReportCsv(input.organizationSlug);
  const contributors = useContributors(input);
  const people = useReportPeople(input.organizationSlug, Boolean(contributors.data?.financial));
  return (
    <ContributorsTab
      view={input}
      contributors={toReportRead(contributors)}
      pictureOf={(id) => people.data?.members.find(({ userId }) => userId === id)?.avatarUrl}
      onDownload={() => csv.section("contributors", contributorsQuery(input))}
      onChange={onChange}
    />
  );
}

export function WorkspaceTimeTab({
  input,
  settings,
  onChange,
}: TabProps & { settings: ReportSettings }) {
  const csv = useReportCsv(input.organizationSlug);
  return (
    <TimeTab
      view={input}
      time={toReportRead(useLoggedTime(input))}
      canLogTime={settings.canLogTime}
      onDownload={() => csv.section("time", loggedTimeQuery(input))}
      renderLogTimeDialog={(dialog) => (
        <WorkspaceLogTimeDialog
          {...dialog}
          organizationSlug={input.organizationSlug}
          settings={settings}
          projectId={input.state.projectId}
        />
      )}
      onChange={onChange}
    />
  );
}

export function WorkspaceAiUsageTab({ input, onChange }: TabProps) {
  const csv = useReportCsv(input.organizationSlug);
  return (
    <AiUsageTab
      view={input}
      usage={toReportRead(useAiUsage(input))}
      modelName={aiModelName}
      renderPlanLink={(label) => (
        <OrgNavLink
          className="underline underline-offset-4"
          href={buildPlanUsageHref(input.organizationSlug)}
        >
          {label}
        </OrgNavLink>
      )}
      onDownload={() => csv.section("ai-usage", aiUsageQuery(input))}
      onChange={onChange}
    />
  );
}

export function WorkspaceCostsTab({ input }: Pick<TabProps, "input">) {
  const csv = useReportCsv(input.organizationSlug);
  return (
    <CostsTab
      costs={toReportRead(useCosts(input))}
      onDownload={() => csv.section("costs", costsQuery(input))}
    />
  );
}

export function WorkspaceCostEstimateTab({
  input,
  rateCardName,
  onChange,
}: TabProps & {
  /** The card the estimate falls back to, shown in its detail line. */
  rateCardName: string | null;
}) {
  const csv = useReportCsv(input.organizationSlug);
  // The page can draw before the shell knows the name, but a quote is opened long after.
  const workspaceName = useOptionalAppShellSession()?.workspaceName ?? "";
  const estimated = { ...input, state: { ...input.state, rateCard: rateCardName } };
  const query = costEstimateQuery(estimated);
  return (
    <CostEstimateTab
      quoteSender={{
        name: workspaceName,
        flagUrl: (locale) => {
          const region = flagRegion(locale);
          return region && `${window.location.origin}${EMAIL_IMAGES_PATH}/flags/${region}.png`;
        },
      }}
      view={input}
      estimate={toReportRead(useCostEstimate(estimated))}
      onDownload={() => csv.section("cost-estimate", query)}
      onDownloadQuote={(quote) =>
        csv.quote({
          ...query,
          ...(quote.client ? { client: quote.client } : {}),
          ...(quote.reference ? { reference: quote.reference } : {}),
          validDays: String(quote.validDays),
        })
      }
      onChange={onChange}
    />
  );
}

export function WorkspaceBudgetsTab({
  organizationSlug,
  settings,
  projectId,
}: {
  organizationSlug: string;
  settings: ReportSettings;
  projectId: string | null;
}) {
  const csv = useReportCsv(organizationSlug);
  return (
    <BudgetsTab
      budgets={toReportRead(useBudgets(organizationSlug, projectId))}
      canManage={settings.canManage}
      projectId={projectId}
      onDownload={() => csv.section("budgets", budgetsQuery(projectId))}
      renderSetBudgetDialog={(dialog) => (
        <WorkspaceSetBudgetDialog
          {...dialog}
          organizationSlug={organizationSlug}
          settings={settings}
          projectId={projectId}
        />
      )}
    />
  );
}
