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
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { BoundPort } from "@/packages/workflows/using-earlier-steps/bound-field";

import { WorkspaceStepIssueDestinationField } from "./workspace-step-issue-destination-field";

const mocks = vi.hoisted(() => ({
  listLinearTeams: vi.fn(),
  listJiraProjects: vi.fn(),
  authorizeUrl: vi.fn(),
  openWindow: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: {
      devTools: {
        listLinearTeams: mocks.listLinearTeams,
        listJiraProjects: mocks.listJiraProjects,
      },
      pipes: { authorizeUrl: mocks.authorizeUrl },
    },
  }),
}));

vi.mock("@/lib/pipes/sign-in-window", () => ({
  openPipesSignInWindow: mocks.openWindow,
  waitForSignInWindowToClose: async () => undefined,
}));

const TEAMS = [
  { id: "team-1", key: "LOC", name: "Localisation" },
  { id: "team-2", key: "WEB", name: "Website" },
];

const PORT: BoundPort = {
  id: "destination",
  type: "string",
  required: true,
  fields: [],
  stepTitle: (nodeId) => nodeId,
};

function renderField(tracker: "linear" | "jira", initial = "") {
  const onChange = vi.fn();
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <WorkspaceStepIssueDestinationField
        id="vw-issue-destination"
        tracker={tracker}
        organizationSlug="acme"
        value={value}
        port={PORT}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        <Harness />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { onChange, user: userEvent.setup() };
}

function notConnected(tracker: string) {
  return new GoSvcClientError({
    code: `${tracker}_not_connected`,
    status: 400,
    message: "Connect it first.",
  });
}

describe("WorkspaceStepIssueDestinationField", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("lists the person's Linear teams and stores the one picked by its ID", async () => {
    mocks.listLinearTeams.mockResolvedValue({ teams: TEAMS });
    const { onChange, user } = renderField("linear");

    await user.click(await screen.findByRole("combobox", { name: "Team" }));
    await user.type(screen.getByPlaceholderText("Find a team"), "web");
    expect(screen.queryByRole("option", { name: /Localisation/ })).toBeNull();
    await user.click(screen.getByRole("option", { name: /Website/ }));

    expect(onChange).toHaveBeenLastCalledWith("team-2");
    expect(screen.getByRole("combobox", { name: "Team" })).toHaveTextContent("Website");
  });

  it("names a team that was typed by its key", async () => {
    mocks.listLinearTeams.mockResolvedValue({ teams: TEAMS });
    renderField("linear", "loc");
    expect(await screen.findByRole("combobox", { name: "Team" })).toHaveTextContent("Localisation");
  });

  it("tells Jira projects of several sites apart", async () => {
    const project = { id: "10001", key: "LOC", name: "Localisation" };
    mocks.listJiraProjects.mockResolvedValue({
      projects: [
        { ...project, siteId: "site-1", siteName: "acme" },
        { ...project, siteId: "site-2", siteName: "acme-labs" },
      ],
    });
    const { onChange, user } = renderField("jira");

    await user.click(await screen.findByRole("combobox", { name: "Project" }));
    await user.click(screen.getByRole("option", { name: /acme-labs/ }));
    expect(onChange).toHaveBeenLastCalledWith("site-2:10001");
  });

  it("keeps a key typed when two sites have it", async () => {
    const project = { id: "10001", key: "LOC", name: "Localisation" };
    mocks.listJiraProjects.mockResolvedValue({
      projects: [
        { ...project, siteId: "site-1", siteName: "acme" },
        { ...project, siteId: "site-2", siteName: "acme-labs" },
      ],
    });
    renderField("jira", "LOC");
    await screen.findByRole("button", { name: "Choose from your Jira projects" });
    expect(screen.getByRole("textbox", { name: "Jira project key" })).toHaveTextContent("LOC");
  });

  it("connects Linear and then lists the teams", async () => {
    mocks.listLinearTeams
      .mockRejectedValueOnce(notConnected("linear"))
      .mockResolvedValue({ teams: TEAMS });
    mocks.openWindow.mockReturnValue({ location: { href: "" }, close: vi.fn() });
    mocks.authorizeUrl.mockResolvedValue({ url: "https://linear.test/oauth" });
    const { user } = renderField("linear");

    await user.click(await screen.findByRole("button", { name: "Connect Linear" }));

    expect(await screen.findByRole("combobox", { name: "Team" })).toBeInTheDocument();
    expect(mocks.authorizeUrl).toHaveBeenCalledWith("acme", "linear");
  });

  it("says when the browser blocks the sign-in window", async () => {
    mocks.listJiraProjects.mockRejectedValue(notConnected("jira"));
    mocks.openWindow.mockReturnValue(null);
    const { user } = renderField("jira");

    await user.click(await screen.findByRole("button", { name: "Connect Jira" }));
    expect(await screen.findByText("Allow pop-ups to connect Jira.")).toBeInTheDocument();
  });

  it("can still be typed when the list does not load", async () => {
    mocks.listLinearTeams.mockRejectedValue(new Error("down"));
    renderField("linear");
    expect(await screen.findByText(/Couldn't load your Linear teams/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Linear team key" })).toBeInTheDocument();
  });
});
