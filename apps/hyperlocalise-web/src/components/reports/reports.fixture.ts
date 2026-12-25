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
import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";
import { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { reportsEmails } from "@/packages/reports/emailing-reports/report-emails.fixture";
import {
  createReportsSettings,
  reportsMembers,
  reportsTasks,
} from "@/packages/reports/filtering-reports/report-settings.fixture";
import {
  reportsBudgets,
  reportsCostEstimate,
  reportsRateCards,
} from "@/packages/reports/pricing-work/pricing-work.fixture";
import {
  createReportsWordCounts,
  createReportsWordSeries,
  reportsActivity,
  reportsAiUsage,
  reportsContributors,
  reportsCosts,
  reportsLoggedTime,
  reportsStepTimes,
} from "@/packages/reports/reading-reports/reports.fixture";
import {
  memberTaskReport,
  reportsTaskReport,
} from "@/packages/reports/reporting-on-tasks/task-report.fixture";

/** go-svc's answers with the packages' sample data, for component tests, Storybook and its MSW handlers. */

export const reportsOrganizationSlug = "acme";

/** The JSON body each Reports endpoint answers with, keyed by endpoint. */
export function reportsResponseBodies(settings = createReportsSettings()) {
  return {
    settings: { settings },
    activity: { activity: reportsActivity },
    "step-times": { stepTimes: reportsStepTimes },
    "ai-usage": { aiUsage: reportsAiUsage },
    "word-series": { wordSeries: createReportsWordSeries() },
    words: {
      wordCounts: {
        unit: "words",
        step: "translation",
        mode: "arrived",
        groupBy: "project",
        ...createReportsWordCounts(),
      },
    },
    time: {
      time: settings.financial ? reportsLoggedTime : { ...reportsLoggedTime, automated: null },
    },
    contributors: {
      contributors: settings.financial
        ? reportsContributors
        : {
            ...reportsContributors,
            financial: false,
            rows: reportsContributors.rows
              .slice(0, 1)
              .map((row) => ({ ...row, spentUsd: null, unpriced: 0 })),
            totals: { ...reportsContributors.totals, people: 1, spentUsd: null },
          },
    },
    costs: { costs: reportsCosts },
    "cost-estimate": { costEstimate: { ...reportsCostEstimate, unit: "words" as const } },
    budgets: { budgets: reportsBudgets },
    "rate-cards": { rateCards: reportsRateCards, canManage: settings.canManage },
    jobs: { jobs: reportsTasks },
    "task-report": { taskReport: settings.financial ? reportsTaskReport : memberTaskReport() },
    // The task's analysis is done; a test sets a pending or failed step itself.
    "task-analysis": { analysis: [] },
    "task-rates": { taskRate: {} },
    "time-entry": { timeEntry: { id: "time_mina" } },
    emails: { reportEmails: reportsEmails },
    "put emails": { reportEmail: reportsEmails[0] },
  };
}

export type ReportsEndpoint = keyof ReturnType<typeof reportsResponseBodies>;

export type ReportsApiCall = {
  endpoint: string;
  method: "get" | "put" | "post" | "patch" | "delete";
  args: { query?: Record<string, string>; json?: unknown; param?: Record<string, string> };
};

/** What a stand-in API client answers with, and the calls it received. */
export type ReportsApiState = {
  calls: ReportsApiCall[];
  bodies: Record<string, unknown>;
  /** A status per endpoint, for failures; 200 otherwise. */
  statuses?: Record<string, number>;
  /** Requests ("post time-entries") that wait for a promise before answering. */
  holds?: Record<string, Promise<void>>;
  savedViews?: SavedViewRecord[];
};

/**
 * A stand-in for go-svc's Reports routes, for component tests: `useGoSvcClient` answering with
 * a client whose requests are recorded by endpoint and answered from `bodies`.
 */
export function reportsGoSvcClient(state: ReportsApiState) {
  const client = new GoSvcClient({
    baseUrl: "http://localhost",
    getAccessToken: () => "test-access-token",
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (/^\/v1\/orgs\/[^/]+\/members$/.test(url.pathname))
        return Response.json({ members: reportsMembers });
      if (/^\/v1\/orgs\/[^/]+\/saved-views$/.test(url.pathname))
        return Response.json({ savedViews: state.savedViews ?? [] });
      const match = /^\/v1\/orgs\/([^/]+)\/reports\/(.+)$/.exec(url.pathname);
      if (!match) throw new Error(`Unexpected go-svc request: ${url.pathname}`);
      const param: Record<string, string> = { organizationSlug: decodeURIComponent(match[1]) };
      const segments = match[2].split("/").map(decodeURIComponent);
      const name = endpointName(segments, param);
      const method = (init?.method ?? "GET").toLowerCase() as ReportsApiCall["method"];
      const query = Object.fromEntries(url.searchParams);
      const json = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
      state.calls.push({ endpoint: name, method, args: { param, query, json } });
      // An answer for one method ("put rate-cards") wins over the endpoint's own.
      const status = state.statuses?.[`${method} ${name}`] ?? state.statuses?.[name] ?? 200;
      await waitForHold(state.holds?.[`${method} ${name}`], init?.signal ?? undefined);
      // Status 0 stands for go-svc not answering at all, as fetch fails then.
      if (status === 0) throw new TypeError("Failed to fetch");
      if (query.format === "csv" && status === 200)
        return new Response("a,b\n1,2\n", {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${name}.csv"`,
          },
        });
      const body = state.bodies[`${method} ${name}`] ?? state.bodies[name] ?? {};
      // A string stands for a body that is not JSON, as a load balancer's error page is.
      return new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  return () => ({ client, loading: false });
}

/** Wait for a held answer, or stop at once if the request was cancelled. */
function waitForHold(hold: Promise<void> | undefined, signal?: AbortSignal) {
  if (!hold && !signal) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal?.addEventListener("abort", onAbort, { once: true });
    void (hold ?? Promise.resolve()).then(
      () => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      },
      (error) => {
        signal?.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

/** The endpoint a path names, as the tests know it, with its path values. */
function endpointName(segments: string[], param: Record<string, string>) {
  if (segments[0] === "words" && segments[1] === "series") return "word-series";
  if (segments[0] === "tasks" && segments.length === 3) {
    param.jobId = segments[1];
    return segments[2] === "report" ? "task-report" : "task-analysis";
  }
  if (segments[0] === "emails" && segments.length === 2) {
    param.id = segments[1];
    return "email";
  }
  if (segments[0] === "time-entries" && segments.length === 2) {
    param.id = segments[1];
    return "time-entry";
  }
  return segments.join("/");
}
