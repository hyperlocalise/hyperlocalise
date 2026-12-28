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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { reportsResponseBodies, type ReportsApiCall } from "./reports.fixture";
import { createReportsSettings } from "@/packages/reports/filtering-reports/report-settings.fixture";
import { WorkspaceSetBudgetDialog } from "./workspace-pricing-dialogs";

const mocks = vi.hoisted(() => ({
  calls: [] as ReportsApiCall[],
  bodies: {} as Record<string, unknown>,
  statuses: {} as Record<string, number>,
}));

vi.mock("@/lib/go-svc/use-go-svc-client", async () => ({
  useGoSvcClient: (await import("./reports.fixture")).reportsGoSvcClient(mocks),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function renderDialog(projectId: string | null) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceSetBudgetDialog
          onSaved={vi.fn()}
          organizationSlug="acme"
          settings={createReportsSettings()}
          projectId={projectId}
          onClose={vi.fn()}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
  return queryClient;
}

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.bodies = reportsResponseBodies();
  mocks.statuses = {};
});

describe("Set a budget dialog", () => {
  it("fills in the chosen project's budget, whatever the page is filtered to", async () => {
    renderDialog("project_help");
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toHaveValue("5000"),
    );
    expect(screen.getByRole("combobox", { name: "Rate card" })).toHaveTextContent("No rate card");
    // Every project's budget is read, not only the filtered one's.
    expect(mocks.calls.find((call) => call.endpoint === "budgets")?.args.query).toEqual({});

    await userEvent.click(screen.getByRole("button", { name: "Project: Help centre" }));
    await userEvent.click(await screen.findByRole("option", { name: /^Web app/ }));
    expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toHaveValue("20000");
    expect(screen.getByRole("combobox", { name: "Rate card" })).toHaveTextContent("Standard 2026");
  });

  it("offers a retry when budgets fail to load, and leaves the form empty", async () => {
    mocks.statuses = { budgets: 503 };
    mocks.bodies.budgets = { error: "reports_busy", message: "Reports is busy; try again shortly" };
    renderDialog("project_help");
    expect(await screen.findByText("Reports is busy. Try again in a moment.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save budget" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("keeps the filled form when budgets fail to reload", async () => {
    const queryClient = renderDialog("project_help");
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toHaveValue("5000"),
    );
    mocks.statuses = { budgets: 503 };
    mocks.bodies.budgets = { error: "reports_busy", message: "Reports is busy; try again shortly" };
    await queryClient.refetchQueries({ queryKey: ["reports", "acme", "budgets"] });
    expect(
      await screen.findByText("Couldn't refresh these figures, so they may be out of date."),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toHaveValue("5000");
    expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save budget" })).toBeEnabled();
  });

  it("saves the amount and keeps the project's rate card", async () => {
    renderDialog("project_web");
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toHaveValue("20000"),
    );
    await userEvent.clear(screen.getByRole("textbox", { name: "Budget (USD)" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Budget (USD)" }), "25000");
    await userEvent.click(screen.getByRole("button", { name: "Save budget" }));
    await waitFor(() =>
      expect(mocks.calls.find((call) => call.method === "put")?.args.json).toEqual({
        projectId: "project_web",
        budget: "25000",
        rateCardName: "Standard 2026",
      }),
    );
  });

  it("says what is missing under each field, and keeps the form when saving fails", async () => {
    renderDialog(null);
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toBeEnabled(),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(screen.getByText("Choose a project.")).toBeInTheDocument();
    expect(screen.getByText("Enter an amount in US dollars, such as 5000.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^Project:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^Help centre/ }));
    mocks.statuses = { budgets: 403 };
    mocks.bodies["put budgets"] = { error: "forbidden", message: "Only admins can set budgets." };
    await userEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save the budget");
    expect(screen.getByRole("textbox", { name: "Budget (USD)" })).toHaveValue("5000");
  });
});
