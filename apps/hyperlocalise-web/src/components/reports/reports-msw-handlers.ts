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
import { delay, http, HttpResponse } from "msw";

import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";

import type { AiUsageReport, ReportEmail } from "@/lib/go-svc/go-svc-reports-api";

import { reportsResponseBodies, type ReportsEndpoint } from "./reports.fixture";
import {
  createReportsSettings,
  reportsMembers,
} from "@/packages/reports/filtering-reports/report-settings.fixture";
import {
  createReportsTaskWordCounts,
  createReportsWeeklyWordCounts,
  createReportsWordSeries,
  reportsBandSeries,
  reportsWordCountSeries,
} from "@/packages/reports/reading-reports/reports.fixture";
import { reportsEmails } from "@/packages/reports/emailing-reports/report-emails.fixture";

type ReportsHandlerOptions = {
  settings?: ReturnType<typeof createReportsSettings>;
  /** Never answer, to show the loading state. */
  wait?: "infinite";
  /** Endpoints that fail with a server error. */
  failing?: ReportsEndpoint[];
  /** Task searches and lookups are refused as busy, which is not asked for again by itself. */
  tasksBusy?: boolean;
  aiUsage?: AiUsageReport;
  savedViews?: SavedViewRecord[];
};

const GET_ENDPOINTS: ReportsEndpoint[] = [
  "settings",
  "activity",
  "step-times",
  "ai-usage",
  "words",
  "time",
  "contributors",
  "costs",
  "cost-estimate",
  "budgets",
  "rate-cards",
  "jobs",
  "emails",
];

/** Storybook handlers for the Reports page's go-svc routes, answering with `reports.fixture.ts`. */
export function createReportsMswHandlers({
  settings = createReportsSettings(),
  wait,
  failing = [],
  tasksBusy = false,
  aiUsage,
  savedViews = [],
}: ReportsHandlerOptions = {}) {
  const bodies = {
    ...reportsResponseBodies(settings),
    ...(aiUsage ? { "ai-usage": { aiUsage } } : {}),
  };
  return [
    http.get("*/v1/orgs/:organizationSlug/saved-views", () => HttpResponse.json({ savedViews })),
    http.get("*/v1/orgs/:organizationSlug/members", () =>
      HttpResponse.json({ members: reportsMembers }),
    ),
    ...GET_ENDPOINTS.map((endpoint) =>
      http.get(`*/v1/orgs/:organizationSlug/reports/${endpoint}`, async ({ request }) => {
        if (wait) await delay("infinite");
        if (failing.includes(endpoint))
          return HttpResponse.json(
            { error: "internal_error", message: "Internal server error" },
            { status: 500 },
          );
        if (tasksBusy && endpoint === "jobs")
          return HttpResponse.json(
            { error: "reports_busy", message: "Reports is busy" },
            { status: 503 },
          );
        const query = new URL(request.url).searchParams;
        if (endpoint === "words" && query.get("groupBy") === "week")
          return HttpResponse.json({
            wordCounts: {
              unit: query.get("unit") ?? "words",
              step: "translation",
              mode: query.get("mode") ?? "arrived",
              groupBy: "week",
              ...createReportsWeeklyWordCounts(),
            },
          });
        if (endpoint === "words" && query.get("groupBy") === "task")
          return HttpResponse.json({
            wordCounts: {
              unit: query.get("unit") ?? "words",
              step: "translation",
              mode: query.get("mode") ?? "arrived",
              groupBy: "task",
              ...createReportsTaskWordCounts(),
            },
          });
        return HttpResponse.json(bodies[endpoint]);
      }),
    ),
    http.get("*/v1/orgs/:organizationSlug/reports/words/series", async ({ request }) => {
      if (wait) await delay("infinite");
      if (failing.includes("word-series"))
        return HttpResponse.json(
          { error: "internal_error", message: "Internal server error" },
          { status: 500 },
        );
      const query = new URL(request.url).searchParams;
      const series = query.get("split") === "band" ? reportsBandSeries : reportsWordCountSeries;
      return HttpResponse.json({
        wordSeries: {
          ...createReportsWordSeries(series),
          unit: query.get("unit") ?? "words",
          mode: query.get("mode") ?? "arrived",
          per: query.get("per") ?? series.per,
        },
      });
    }),
    http.put("*/v1/orgs/:organizationSlug/reports/rate-cards", async ({ request }) => {
      const body = (await request.json()) as {
        name: string;
        defaultBasis: string;
        lines: unknown[];
      };
      return HttpResponse.json({ rateCard: { ...body, lines: body.lines } });
    }),
    http.post("*/v1/orgs/:organizationSlug/reports/time-entries", () =>
      HttpResponse.json({ timeEntry: { id: "time_new" } }, { status: 201 }),
    ),
    http.put("*/v1/orgs/:organizationSlug/reports/budgets", () =>
      HttpResponse.json({ budget: {} }),
    ),
    http.put("*/v1/orgs/:organizationSlug/reports/emails", async ({ request }) =>
      HttpResponse.json({
        reportEmail: {
          ...reportsEmails[0],
          ...((await request.json()) as Partial<ReportEmail>),
          id: "email_new",
        },
      }),
    ),
    http.delete(
      "*/v1/orgs/:organizationSlug/reports/emails/:id",
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.get("*/v1/orgs/:organizationSlug/reports/tasks/:jobId/analysis", () =>
      HttpResponse.json(bodies["task-analysis"]),
    ),
    http.get("*/v1/orgs/:organizationSlug/reports/tasks/:jobId/report", async () => {
      if (wait) await delay("infinite");
      if (failing.includes("task-report"))
        return HttpResponse.json(
          { error: "internal_error", message: "Internal server error" },
          { status: 500 },
        );
      return HttpResponse.json(bodies["task-report"]);
    }),
    http.put("*/v1/orgs/:organizationSlug/reports/task-rates", () =>
      HttpResponse.json(bodies["task-rates"]),
    ),
    http.patch("*/v1/orgs/:organizationSlug/reports/time-entries/:id", ({ params }) =>
      HttpResponse.json({ timeEntry: { id: params.id } }),
    ),
    http.delete(
      "*/v1/orgs/:organizationSlug/reports/time-entries/:id",
      () => new HttpResponse(null, { status: 204 }),
    ),
  ];
}

export const reportsMswHandlers = createReportsMswHandlers();
export const reportsMemberMswHandlers = createReportsMswHandlers({
  settings: createReportsSettings({ financial: false, canManage: false }),
});
export const reportsLoadingMswHandlers = createReportsMswHandlers({ wait: "infinite" });
export const reportsActivityErrorMswHandlers = createReportsMswHandlers({
  failing: ["activity", "step-times", "ai-usage"],
});
