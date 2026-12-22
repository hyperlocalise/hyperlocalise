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

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { LINEAR_QA_FINDING_ISSUES_MAX } from "@/lib/linear/qa-finding-issues-limits";

import { QaSendToLinearMenu } from "./qa-send-to-linear-menu";

const mocks = vi.hoisted(() => ({
  tokenLoading: false,
  listLinearTeams: vi.fn(),
  createLinearQaFindingIssues: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { devTools: mocks }, loading: mocks.tokenLoading }),
}));

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </IntlProvider>,
  );
}

const team = { id: "t1", key: "ENG", name: "Engineering" };

function goSvcError(code: string, status: number) {
  return new GoSvcClientError({ code, message: code, status });
}

async function openMenu(findingIds: string[] = ["f1"]) {
  const onSent = vi.fn();
  renderWithProviders(
    <QaSendToLinearMenu
      organizationSlug="acme"
      findingIds={findingIds}
      disabled={false}
      onSent={onSent}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Send to Linear" }));
  return onSent;
}

describe("QaSendToLinearMenu", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tokenLoading = false;
    mocks.listLinearTeams.mockResolvedValue({ teams: [team] });
  });

  it("needs a selected finding", () => {
    renderWithProviders(
      <QaSendToLinearMenu
        organizationSlug="acme"
        findingIds={[]}
        disabled={false}
        onSent={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Send to Linear" })).toBeDisabled();
    expect(mocks.listLinearTeams).not.toHaveBeenCalled();
  });

  it("shows loading until the access token and teams arrive", async () => {
    mocks.tokenLoading = true;
    await openMenu();
    expect(await screen.findByText("Loading teams…")).toBeInTheDocument();
    expect(mocks.listLinearTeams).not.toHaveBeenCalled();
  });

  it.each([
    ["linear_not_connected", 400, "Connect Linear in Integrations to send findings there."],
    [
      "linear_pipes_needs_reauthorization",
      400,
      "Connect Linear in Integrations to send findings there.",
    ],
    ["linear_request_failed", 503, "Could not load Linear teams."],
  ])("explains %s", async (code, status, text) => {
    mocks.listLinearTeams.mockRejectedValue(goSvcError(code, status));
    await openMenu();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("says when there are no teams", async () => {
    mocks.listLinearTeams.mockResolvedValue({ teams: [] });
    await openMenu();
    expect(await screen.findByText("No Linear teams found")).toBeInTheDocument();
  });

  it("files the findings in the chosen team", async () => {
    mocks.createLinearQaFindingIssues.mockResolvedValue({
      issues: [{ findingId: "f1", identifier: "ENG-1", url: "https://linear.app/i/ENG-1" }],
      failedCount: 0,
      skippedCount: 0,
    });
    const onSent = await openMenu();
    await userEvent.click(await screen.findByText("Engineering"));

    await waitFor(() => expect(onSent).toHaveBeenCalledWith(["f1"]));
    expect(mocks.createLinearQaFindingIssues).toHaveBeenCalledWith("acme", {
      teamId: "t1",
      findingIds: ["f1"],
    });
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Created 1 Linear issue in Engineering",
      expect.anything(),
    );
  });

  it("says so when some findings got no issue, and which ones did", async () => {
    mocks.createLinearQaFindingIssues.mockResolvedValue({
      issues: [{ findingId: "f2", identifier: "ENG-1", url: "https://linear.app/i/ENG-1" }],
      failedCount: 1,
      skippedCount: 1,
    });
    const onSent = await openMenu(["f1", "f2", "f3"]);
    await userEvent.click(await screen.findByText("Engineering"));

    await waitFor(() => expect(onSent).toHaveBeenCalledWith(["f2"]));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Created 1 of 3 Linear issues in Engineering. The findings still selected have no issue.",
      expect.anything(),
    );
  });

  it("offers no team for more findings than one request may file", async () => {
    const ids = Array.from({ length: LINEAR_QA_FINDING_ISSUES_MAX + 1 }, (_, index) => `f${index}`);
    await openMenu(ids);
    expect(
      await screen.findByText("Select 25 findings or fewer to send them to Linear."),
    ).toBeInTheDocument();
    expect(mocks.listLinearTeams).not.toHaveBeenCalled();
  });

  it("offers the teams for as many findings as one request may file", async () => {
    await openMenu(Array.from({ length: LINEAR_QA_FINDING_ISSUES_MAX }, (_, index) => `f${index}`));
    expect(await screen.findByText("Engineering")).toBeInTheDocument();
  });

  it.each([
    ["linear_not_connected", "Connect Linear in Integrations to send findings there."],
    ["linear_request_failed", "Could not create Linear issues."],
  ])("reports %s when nothing was filed", async (code, text) => {
    mocks.createLinearQaFindingIssues.mockRejectedValue(goSvcError(code, 400));
    const onSent = await openMenu();
    await userEvent.click(await screen.findByText("Engineering"));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(text));
    expect(onSent).not.toHaveBeenCalled();
  });
});
