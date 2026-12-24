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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { JIRA_QA_FINDING_ISSUES_MAX } from "@/lib/jira/constants";

import { QaSendToJiraMenu } from "./qa-send-to-jira-menu";

const mocks = vi.hoisted(() => ({
  listJiraProjects: vi.fn(),
  createJiraQaFindingIssues: vi.fn(),
  authorizeUrl: vi.fn(),
  toastSuccess: vi.fn(),
  showFailure: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { devTools: mocks, pipes: mocks }, loading: false }),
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

const localization = {
  siteId: "s1",
  siteName: "acme",
  id: "10001",
  key: "LOC",
  name: "Localization",
};
const mobile = { siteId: "s1", siteName: "acme", id: "10002", key: "MOB", name: "Mobile app" };

function goSvcError(code: string, status: number, details?: unknown) {
  return new GoSvcClientError({ code, message: code, status, details });
}

const openPopover = () => userEvent.click(screen.getByRole("button", { name: "Send to Jira" }));

async function openMenu(findingIds: string[] = ["f1"]) {
  const onSent = vi.fn();
  renderWithProviders(
    <QaSendToJiraMenu
      organizationSlug="acme"
      findingIds={findingIds}
      disabled={false}
      failure={{ show: mocks.showFailure, clear: vi.fn() }}
      onSent={onSent}
    />,
  );
  await openPopover();
  return onSent;
}

const chooseProject = async () => userEvent.click(await screen.findByText("Localization"));

describe("QaSendToJiraMenu", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.listJiraProjects.mockResolvedValue({ projects: [localization, mobile] });
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["jira_not_connected", 400, "Connect your Jira account to send findings there."],
    ["jira_pipes_needs_reauthorization", 400, "Connect your Jira account to send findings there."],
    ["jira_credentials_invalid", 400, "Connect your Jira account to send findings there."],
    ["jira_request_failed", 503, "Couldn't load Jira projects."],
  ])("explains %s", async (code, status, text) => {
    mocks.listJiraProjects.mockRejectedValue(goSvcError(code, status));
    await openMenu();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(Boolean(screen.queryByRole("button", { name: "Connect Jira" }))).toBe(status === 400);
  });

  it("connects Jira in its own window, then shows the projects", async () => {
    const signInWindow = { closed: false, location: { href: "" }, close: vi.fn() };
    vi.stubGlobal("open", vi.fn().mockReturnValue(signInWindow));
    mocks.listJiraProjects.mockRejectedValueOnce(goSvcError("jira_not_connected", 400));
    mocks.authorizeUrl.mockResolvedValue({ url: "https://workos.test/authorize" });
    await openMenu();
    await userEvent.click(await screen.findByRole("button", { name: "Connect Jira" }));
    await waitFor(() => expect(signInWindow.location.href).toBe("https://workos.test/authorize"));
    expect(mocks.authorizeUrl).toHaveBeenCalledWith("acme", "jira");

    signInWindow.closed = true;
    expect(await screen.findByText("Localization", {}, { timeout: 3_000 })).toBeInTheDocument();
  });

  it("finds a project by its key", async () => {
    const projects = () => screen.queryAllByRole("option").map((option) => option.textContent);
    await openMenu();
    await screen.findByText("Localization");
    await userEvent.type(screen.getByPlaceholderText("Find a project…"), "MOB");
    await waitFor(() => expect(projects()).toEqual(["MOBMobile app"]));

    await userEvent.type(screen.getByPlaceholderText("Find a project…"), "zzz");
    expect(await screen.findByText("No projects found")).toBeInTheDocument();
  });

  it("names the site only when the account has several", async () => {
    mocks.listJiraProjects.mockResolvedValue({
      projects: [localization, { ...localization, siteId: "s2", siteName: "acme-eu" }],
    });
    await openMenu();
    expect(await screen.findByText("acme-eu")).toBeInTheDocument();
    expect(screen.getByText("acme")).toBeInTheDocument();
  });

  it("does not name the only site", async () => {
    await openMenu();
    await screen.findByText("Localization");
    expect(screen.queryByText("acme")).not.toBeInTheDocument();
  });

  it("says when there are no projects", async () => {
    mocks.listJiraProjects.mockResolvedValue({ projects: [] });
    await openMenu();
    expect(
      await screen.findByText("You can’t create issues in any Jira project."),
    ).toBeInTheDocument();
  });

  it("files the findings in the chosen project and links to the first issue", async () => {
    mocks.createJiraQaFindingIssues.mockResolvedValue({
      issues: [{ findingId: "f1", identifier: "LOC-1", url: "https://acme.test/browse/LOC-1" }],
      failedCount: 1,
      skippedCount: 0,
    });
    const onSent = await openMenu(["f1", "f2"]);
    await chooseProject();
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(["f1"]));
    expect(mocks.createJiraQaFindingIssues).toHaveBeenCalledWith("acme", {
      siteId: "s1",
      jiraProjectId: "10001",
      findingIds: ["f1", "f2"],
    });
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Created 1 of 2 Jira issues in Localization. The findings still selected have no issue.",
      expect.objectContaining({ action: expect.objectContaining({ label: "Open LOC-1" }) }),
    );
  });

  it("says when every finding had an issue already", async () => {
    mocks.createJiraQaFindingIssues.mockResolvedValue({
      issues: [],
      alreadySent: [{ findingId: "f1", identifier: "LOC-1", url: "https://acme.test/1" }],
      failedCount: 0,
      skippedCount: 0,
    });
    const onSent = await openMenu();
    await chooseProject();
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(["f1"]));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "This finding already has a Jira issue",
      expect.anything(),
    );
  });

  it.each([
    [
      goSvcError("jira_required_fields", 400, { fields: ["Team", "Cost center"] }),
      "This Jira project requires fields we can’t fill: Team and Cost center. Ask its admin to make them optional, or choose another project.",
    ],
    [goSvcError("jira_project_unavailable", 400), "You can’t create issues in this Jira project."],
    [
      goSvcError("jira_credentials_invalid", 400),
      "Connect your Jira account to send findings there.",
    ],
    [goSvcError("jira_request_failed", 503), undefined],
  ])("explains why nothing was sent: %s", async (error, text) => {
    mocks.createJiraQaFindingIssues.mockRejectedValue(error);
    const onSent = await openMenu();
    await chooseProject();
    await waitFor(() =>
      expect(mocks.showFailure).toHaveBeenCalledWith("Couldn't create Jira issues.", text),
    );
    expect(onSent).not.toHaveBeenCalled();
    expect(mocks.listJiraProjects).toHaveBeenCalledTimes(2);
  });

  it("refuses too many findings before asking Jira", async () => {
    await openMenu(Array.from({ length: JIRA_QA_FINDING_ISSUES_MAX + 1 }, (_, i) => `f${i}`));
    expect(
      await screen.findByText("Select 25 findings or fewer to send them to Jira."),
    ).toBeInTheDocument();
    expect(mocks.listJiraProjects).not.toHaveBeenCalled();
  });
});
