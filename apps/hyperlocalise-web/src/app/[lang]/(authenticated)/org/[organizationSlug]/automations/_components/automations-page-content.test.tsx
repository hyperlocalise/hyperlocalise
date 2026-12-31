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

import type { ComponentProps, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import { takeAutomationAssistantHandoff } from "@/lib/automation-assistant/handoff";
import {
  defaultProjectIcon,
  PROJECT_ICON_SWATCHES,
} from "@/packages/projects/choosing-project-icons/project-icon";

import { createAutomationSummary, createVisualWorkflowSummary } from "./automations.fixture";
import { AutomationsPageContent } from "./automations-page-content";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  listAutomations: vi.fn(),
  listVisualWorkflows: vi.fn(),
  listProjects: vi.fn(),
  aiFeaturesStatus: { status: "allowed" as "loading" | "allowed" | "denied" },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/automations",
}));

vi.mock("@/lib/navigation/use-org-router", () => ({
  useOrgRouter: () => ({ push: mocks.push, replace: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/lib/api-client-instance", () => ({ apiClient: {} }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: {
      project: { list: mocks.listProjects },
      savedView: { list: () => Promise.resolve([]) },
    },
  }),
}));

vi.mock("@/lib/agents/automations-api", () => ({ createAutomationsApi: () => ({}) }));

vi.mock("./visual-workflows-api", () => ({ createVisualWorkflowsApi: () => ({}) }));

vi.mock("@/lib/billing/use-ai-features-access", () => ({
  useAiFeaturesAccess: () => mocks.aiFeaturesStatus,
}));

const automationsApi = {
  listAutomations: mocks.listAutomations,
  getGithubAutoReviewSettings: vi.fn().mockResolvedValue(null),
  updateGithubAutoReviewSettings: vi.fn(),
} as unknown as NonNullable<ComponentProps<typeof AutomationsPageContent>["automationsApi"]>;

function renderPage(props: Partial<ComponentProps<typeof AutomationsPageContent>> = {}) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AppShellStoreProvider defaultNavigationGroups={[]}>
          <AutomationsPageContent
            organizationSlug="acme"
            assistantEnabled
            automationsApi={automationsApi}
            visualWorkflowsApi={{ listVisualWorkflows: mocks.listVisualWorkflows }}
            {...props}
          />
        </AppShellStoreProvider>
      </QueryClientProvider>
    </IntlProvider>,
  );
}

function promptBox() {
  return screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Describe the automation" });
}

/** The list's column header row. */
function listHeader() {
  const header = screen.getByText("Automation").parentElement;
  if (!header) {
    throw new Error("The automations list has no header row");
  }
  return header;
}

/** Resolves once the list request has settled and the page has taken its final layout. */
async function listLoaded() {
  await waitFor(() => {
    expect(screen.queryByLabelText("Loading automations")).toBeNull();
  });
}

beforeEach(() => {
  mocks.listAutomations.mockResolvedValue([]);
  mocks.listVisualWorkflows.mockResolvedValue([]);
  mocks.listProjects.mockResolvedValue({ projects: [] });
});

afterEach(() => {
  vi.clearAllMocks();
  mocks.aiFeaturesStatus.status = "allowed";
});

describe("AutomationsPageContent", () => {
  it("shows each automation's project on the workspace list", async () => {
    mocks.listAutomations.mockResolvedValue([
      createAutomationSummary({ id: "scoped", name: "Scoped agent", projectId: "project-1" }),
      createAutomationSummary({ id: "unscoped", name: "Workspace agent", projectId: null }),
      createAutomationSummary({ id: "gone", name: "Orphan agent", projectId: "deleted" }),
    ]);
    mocks.listProjects.mockResolvedValue({
      projects: [{ id: "project-1", name: "Marketing Site" }],
    });
    renderPage();

    const scopedRow = await screen.findByRole("link", { name: /Scoped agent/ });
    expect(within(listHeader()).getByText("Project")).toBeTruthy();
    expect(await within(scopedRow).findByText("Marketing Site")).toBeTruthy();
    expect(
      within(screen.getByRole("link", { name: /Workspace agent/ })).getByText("Workspace"),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("link", { name: /Orphan agent/ })).getByLabelText("Unknown project"),
    ).toBeTruthy();
    expect(mocks.listProjects).toHaveBeenCalledWith("acme");
  });

  it("finds an automation by its project's name", async () => {
    mocks.listAutomations.mockResolvedValue([
      createAutomationSummary({ id: "scoped", name: "Scoped agent", projectId: "project-1" }),
      createAutomationSummary({ id: "other", name: "Other agent", projectId: null }),
    ]);
    mocks.listProjects.mockResolvedValue({
      projects: [{ id: "project-1", name: "Marketing Site" }],
    });
    renderPage();
    await screen.findByText("Marketing Site");

    await userEvent.click(screen.getByRole("button", { name: "Search automations" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search automations" }), "market");

    expect(screen.getByRole("link", { name: /Scoped agent/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Other agent/ })).toBeNull();
  });

  it("leaves the Project column off a project's own list", async () => {
    mocks.listAutomations.mockResolvedValue([createAutomationSummary({ projectId: "proj_1" })]);
    renderPage({ projectId: "proj_1" });
    await listLoaded();

    expect(within(listHeader()).queryByText("Project")).toBeNull();
    expect(mocks.listProjects).not.toHaveBeenCalled();
  });

  it("sends New automation to the page where a new automation starts", async () => {
    mocks.listAutomations.mockResolvedValue([createAutomationSummary()]);
    renderPage();
    await listLoaded();

    expect(screen.getByRole("link", { name: "New automation" }).getAttribute("href")).toBe(
      "/org/acme/automations/create",
    );
    expect(screen.queryByRole("textbox", { name: "Describe the automation" })).toBeNull();
  });

  it("lists agents and workflows together for someone who can open workflows", async () => {
    const agent = createAutomationSummary();
    mocks.listAutomations.mockResolvedValue([agent]);
    mocks.listVisualWorkflows.mockResolvedValue([createVisualWorkflowSummary()]);
    renderPage({ canOpenVisualWorkflows: true });

    const workflowRow = await screen.findByRole("link", { name: /Release localisation check/ });
    expect(workflowRow.getAttribute("href")).toBe(
      "/org/acme/automations/visual-workflows/33333333-3333-4333-8333-333333333333",
    );
    expect(within(workflowRow).getByText("Workflow")).toBeTruthy();
    expect(within(workflowRow).getByText("Manual → 2 steps")).toBeTruthy();
    const agentRow = screen.getByRole("link", { name: /Validate localisation on push/ });
    expect(within(agentRow).getByText("Agent")).toBeTruthy();
    const iconTile = agentRow.querySelector<HTMLElement>('[data-slot="automation-icon-tile"]');
    expect(iconTile?.style.getPropertyValue("--project-icon-bg")).toBe(
      PROJECT_ICON_SWATCHES[defaultProjectIcon(agent.id).color].background,
    );
    expect(screen.getByRole("button", { name: "Draft 1" })).toBeTruthy();
  });

  it("does not ask for workflows without access to them", async () => {
    mocks.listAutomations.mockResolvedValue([createAutomationSummary()]);
    renderPage();
    await listLoaded();

    expect(mocks.listVisualWorkflows).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    await screen.findByRole("menuitem", { name: /^Project/ });
    expect(screen.queryByRole("menuitem", { name: /^Type/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Draft/ })).toBeNull();
  });

  it("opens on workflows alone when the address asks for them", async () => {
    mocks.listAutomations.mockResolvedValue([createAutomationSummary()]);
    mocks.listVisualWorkflows.mockResolvedValue([createVisualWorkflowSummary()]);
    renderPage({ canOpenVisualWorkflows: true, initialTypeFilter: "workflow" });

    expect(await screen.findByText("Release localisation check")).toBeTruthy();
    expect(screen.queryByText("Validate localisation on push")).toBeNull();
  });

  it("filters by status and by name, and clears the filters", async () => {
    const user = userEvent.setup();
    mocks.listAutomations.mockResolvedValue([
      createAutomationSummary(),
      createAutomationSummary({ id: "paused", name: "Weekly sync", status: "paused" }),
    ]);
    renderPage();
    await listLoaded();

    const paused = screen.getByRole("button", { name: "Paused 1" });
    await user.click(paused);
    expect(paused).toHaveAttribute("aria-pressed", "true");
    await user.click(paused);
    expect(paused).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Weekly sync")).toBeTruthy();
    expect(screen.queryByText("Validate localisation on push")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Search automations" }));
    await user.type(screen.getByRole("searchbox", { name: "Search automations" }), "release");
    expect(screen.getByText("No automations match “release”")).toBeTruthy();

    // The search has a match among the automations that aren't paused.
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.queryByText("Weekly sync")).toBeNull();
    expect(screen.getByRole("searchbox", { name: "Search automations" })).toHaveValue("release");
    await user.clear(screen.getByRole("searchbox", { name: "Search automations" }));
    expect(screen.getByText("Weekly sync")).toBeTruthy();
    expect(screen.getByText("Validate localisation on push")).toBeTruthy();
  });

  it("shows when the latest run failed", async () => {
    mocks.listAutomations.mockResolvedValue([
      createAutomationSummary({
        lastRunStatus: "failed",
        lastRunAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      }),
    ]);
    renderPage();

    const lastRun = await screen.findByText(/^Failed ·/);
    expect(lastRun).toHaveTextContent("Failed · 2h");
  });

  it("says Never when an agent has no recorded last run", async () => {
    mocks.listAutomations.mockResolvedValue([createAutomationSummary()]);
    renderPage();

    expect(await screen.findByText("Never")).toBeTruthy();
  });

  it("shows how long ago a successful agent run finished", async () => {
    mocks.listAutomations.mockResolvedValue([
      createAutomationSummary({
        lastRunStatus: "succeeded",
        lastRunAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      }),
    ]);
    renderPage();

    expect(await screen.findByText("2h")).toBeTruthy();
    expect(screen.queryByText("Never")).toBeNull();
  });

  it("explains automations and offers the prompt box to a workspace with none", async () => {
    const user = userEvent.setup();
    renderPage();
    await listLoaded();

    expect(
      screen.getByRole("heading", { name: "Put your localisation work on autopilot" }),
    ).toBeTruthy();
    expect(screen.queryByRole("searchbox", { name: "Search automations" })).toBeNull();
    expect(screen.getByRole("link", { name: "Browse templates" }).getAttribute("href")).toBe(
      "/org/acme/automations/create",
    );

    await user.type(promptBox(), "Post a weekly summary to Slack");
    await user.click(screen.getByRole("button", { name: "Set it up" }));

    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith("/org/acme/automations/new");
    });
    expect(takeAutomationAssistantHandoff()).toBe("Post a weekly summary to Slack");
    expect(promptBox().disabled).toBe(true);
  });

  it("sends a project's request to that project's setup page", async () => {
    const user = userEvent.setup();
    renderPage({ projectId: "proj_1" });
    await listLoaded();

    await user.type(promptBox(), "Translate new articles");
    await user.click(screen.getByRole("button", { name: "Set it up" }));

    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith("/org/acme/projects/proj_1/automations/new");
    });
  });

  it("keeps the list when it could not be loaded", async () => {
    mocks.listAutomations.mockRejectedValue(new Error("network down"));
    renderPage();

    expect(await screen.findByText("network down")).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Put your localisation work on autopilot" }),
    ).toBeNull();
  });

  it("leaves the prompt box out without the assistant", async () => {
    renderPage({ assistantEnabled: false });
    await listLoaded();

    expect(
      screen.getByRole("heading", { name: "Put your localisation work on autopilot" }),
    ).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Describe the automation" })).toBeNull();
  });
});
