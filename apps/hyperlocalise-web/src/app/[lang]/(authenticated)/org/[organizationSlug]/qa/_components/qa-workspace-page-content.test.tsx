// @vitest-environment happy-dom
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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { qaWorkspaceReports } from "@/packages/qa/following-scans/qa-reports.fixture";
import type { WorkspaceQaReportRow } from "@/packages/qa/following-scans/qa-report";

const { listReports, listFindings } = vi.hoisted(() => ({
  listReports: vi.fn(),
  listFindings: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const value = { loading: false, client: {} };
  return { useGoSvcClient: () => value };
});

vi.mock("@/lib/qa/qa-report-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/qa/qa-report-client")>()),
  createWorkspaceQaReportClient: () => ({ listReports, listFindings }),
}));

import { QaWorkspacePageContent } from "./qa-workspace-page-content";

const CLEAN = "No issues found by the completed checks.";
const NO_COMPLETED_SCAN = "No scan has completed yet, so there are no findings to show.";

function reportOf(projectName: string): WorkspaceQaReportRow {
  return qaWorkspaceReports.find((row) => row.projectName === projectName)!;
}

const scanned = reportOf("Website localization");
const failedBefore = reportOf("Release notes");
const failedFirstScan = { ...failedBefore, lastSuccessfulAt: null };
const neverScanned = reportOf("Help center");

function renderPage(reports: WorkspaceQaReportRow[]) {
  listReports.mockResolvedValue({ reports });
  render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <QaWorkspacePageContent organizationSlug="acme" canPromoteFindings canSendToIssueTracker />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("QaWorkspacePageContent with no findings", () => {
  beforeEach(() => {
    listFindings.mockResolvedValue({ findings: [], total: 0 });
  });

  it.each([
    ["the only scan failed", [failedFirstScan]],
    ["no project was ever scanned", [neverScanned]],
    ["there are no projects", []],
  ])("says no scan has completed when %s", async (_, reports) => {
    renderPage(reports);

    expect(await screen.findByText(NO_COMPLETED_SCAN)).toBeInTheDocument();
    expect(screen.queryByText(CLEAN)).not.toBeInTheDocument();
  });

  it.each([
    ["one scan completed and another project's first scan failed", [scanned, failedFirstScan]],
    ["the latest scan failed after one that completed", [failedBefore]],
  ])("says the completed checks found nothing when %s", async (_, reports) => {
    renderPage(reports);

    expect(await screen.findByText(CLEAN)).toBeInTheDocument();
    expect(screen.queryByText(NO_COMPLETED_SCAN)).not.toBeInTheDocument();
    expect(screen.queryByText("No issues found")).not.toBeInTheDocument();
  });

  it("gives the all clear only when every project's latest scan completed", async () => {
    renderPage([scanned]);

    expect(await screen.findByText("No issues found")).toBeInTheDocument();
    expect(screen.queryByText(CLEAN)).not.toBeInTheDocument();
  });
});
