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
// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { ReportEmailReport } from "@/packages/reports/emailing-reports/report-email-view";
import { WorkspaceReportEmailsButton } from "./workspace-report-emails-button";
import { reportsResponseBodies, type ReportsApiCall } from "./reports.fixture";
import { createReportsSettings } from "@/packages/reports/filtering-reports/report-settings.fixture";
import { reportsEmails } from "@/packages/reports/emailing-reports/report-emails.fixture";
import {
  DEFAULT_REPORTS_STATE,
  type ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";

const mocks = vi.hoisted(() => ({
  calls: [] as ReportsApiCall[],
  bodies: {} as Record<string, unknown>,
  statuses: {} as Record<string, number>,
}));

vi.mock("@/lib/go-svc/use-go-svc-client", async () => ({
  useGoSvcClient: (await import("./reports.fixture")).reportsGoSvcClient(mocks),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

let client: QueryClient;

function renderButton(report: ReportEmailReport, change: Partial<ReportsUrlState> = {}) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(emailsButton(report, change));
}

function emailsButton(report: ReportEmailReport, change: Partial<ReportsUrlState> = {}) {
  return (
    <IntlProvider locale="en" messages={{}} timeZone="Europe/Berlin">
      <QueryClientProvider client={client}>
        <WorkspaceReportEmailsButton
          organizationSlug="acme"
          report={report}
          state={{ ...DEFAULT_REPORTS_STATE, tab: report, ...change }}
          settings={createReportsSettings()}
        />
      </QueryClientProvider>
    </IntlProvider>
  );
}

const openDialog = () => userEvent.click(screen.getByRole("button", { name: "Email this report" }));

async function choose(label: string, option: string) {
  await userEvent.click(await screen.findByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

const saved = () => mocks.calls.find((call) => call.method === "put")?.args.json;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.bodies = reportsResponseBodies();
  mocks.statuses = {};
});

afterEach(() => window.history.replaceState(null, "", "/"));

describe("Report emails", () => {
  it("schedules the open report with its filters, in the person's time zone", async () => {
    renderButton("activity", { projectId: "project_help", range: "7", page: 2 });
    await openDialog();
    const report = await screen.findByRole("group", { name: "Report" });
    expect(report).toHaveTextContent("Activity");
    expect(report).toHaveTextContent("Help centre");
    await choose("Day", "Thursday");
    await userEvent.click(screen.getByRole("button", { name: "Schedule email" }));

    await waitFor(() =>
      expect(saved()).toEqual({
        report: "activity",
        view: "project=project_help",
        frequency: "weekly",
        weekday: 4,
        timeZone: "Europe/Berlin",
      }),
    );
    // 06:00 UTC is 7 in the morning in Berlin.
    expect(await screen.findByText(/^Scheduled for Sun, Nov 1.*7:00/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks for no weekday when the email comes every day or month", async () => {
    renderButton("activity");
    await openDialog();
    await choose("How often", "Every month");
    expect(screen.queryByRole("combobox", { name: "Day" })).not.toBeInTheDocument();
    expect(
      screen.getByText("Comes on the morning of the 1st and covers the month before."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Schedule email" }));
    await waitFor(() => expect(saved()).toMatchObject({ frequency: "monthly", weekday: null }));
  });

  it("fills in the schedule the open report already has", async () => {
    renderButton("words", { projectId: "project_web", targetLocale: "de-DE" });
    await openDialog();
    expect(await screen.findByRole("combobox", { name: "Day" })).toHaveTextContent("Friday");
    expect(screen.getByRole("button", { name: "Save schedule" })).toBeInTheDocument();
  });

  it("starts from the other report's own schedule when a link in the list opens it", async () => {
    const { rerender } = renderButton("activity");
    await openDialog();
    await choose("Day", "Tuesday");
    rerender(emailsButton("words", { projectId: "project_web", targetLocale: "de-DE" }));
    expect(await screen.findByRole("combobox", { name: "Day" })).toHaveTextContent("Friday");
  });

  it("lists every scheduled report with its filters, next email and last problem", async () => {
    renderButton("activity");
    await openDialog();
    const [costs, words] = await screen.findAllByRole("listitem");
    expect(costs).toHaveTextContent("Costs, on the 1st of every month");
    expect(costs).toHaveTextContent("All projects");
    expect(words).toHaveTextContent("Word counts, every Friday");
    expect(words).toHaveTextContent("Web app");
    expect(words).toHaveTextContent("German");
    expect(words).toHaveTextContent("The last one couldn't be sent.");
    expect(within(words).getByRole("link")).toHaveAttribute(
      "href",
      "/org/acme/reports?tab=words&project=project_web&language=de-DE",
    );
  });

  it("stops an email and takes it off the list", async () => {
    renderButton("activity");
    await openDialog();
    await userEvent.click(
      await screen.findByRole("button", { name: "Stop: Costs, on the 1st of every month" }),
    );
    const [stopped] = screen.getAllByRole("listitem");
    expect(await within(stopped!).findByText("Stopped")).toBeInTheDocument();
    expect(within(stopped!).queryByRole("button")).not.toBeInTheDocument();
    expect(mocks.calls.find((call) => call.method === "delete")?.args.param?.id).toBe(
      reportsEmails[0].id,
    );
  });

  it("stays open with go-svc's reason when the schedule is refused", async () => {
    mocks.statuses = { "put emails": 409 };
    mocks.bodies["put emails"] = {
      error: "report_email_limit_reached",
      message: "You already get 20 reports by email",
    };
    renderButton("activity");
    await openDialog();
    await userEvent.click(await screen.findByRole("button", { name: "Schedule email" }));
    expect(await screen.findByText("You already get 20 reports by email")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("cannot save before the schedules have loaded", async () => {
    mocks.statuses = { emails: 503 };
    mocks.bodies.emails = { error: "reports_busy", message: "Busy" };
    renderButton("activity");
    await openDialog();
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Schedule email" })).toBeDisabled();
  });

  it("opens from the link in an email, and not again after it is closed", async () => {
    window.history.replaceState(null, "", "/org/acme/reports?tab=costs#report-emails");
    renderButton("costs");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    const [close] = screen.getAllByRole("button", { name: "Close" });
    await userEvent.click(close);
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?tab=costs");
  });
});
