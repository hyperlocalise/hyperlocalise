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
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { IntlProvider } from "react-intl";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ProjectRepositoriesPanel } from "./project-repositories-panel";

const mocks = vi.hoisted(() => ({ loading: false, listBitbucketRepositories: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { devTools: { listBitbucketRepositories: mocks.listBitbucketRepositories } },
    loading: mocks.loading,
  }),
}));

const server = setupServer(
  http.get("*/api/orgs/:organizationSlug/projects/:projectId/repositories", () =>
    HttpResponse.json({
      projectRepositories: { source: "workspace", editable: true, repositories: [] },
    }),
  ),
  http.put("*/api/orgs/:organizationSlug/projects/:projectId/repositories", async ({ request }) => {
    const { repositories } = (await request.json()) as { repositories: unknown[] };
    return HttpResponse.json({
      projectRepositories: { source: "project", editable: true, repositories },
    });
  }),
  http.all("*", () => HttpResponse.json({ error: "unavailable" }, { status: 503 })),
);

function renderPanel() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <ProjectRepositoriesPanel organizationSlug="acme" projectId="project_1" canManage />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("ProjectRepositoriesPanel", () => {
  beforeAll(() => server.listen());
  afterAll(() => server.close());
  beforeEach(() => {
    mocks.loading = false;
    mocks.listBitbucketRepositories.mockReset();
  });

  it("offers Bitbucket repositories when the other providers fail", async () => {
    mocks.listBitbucketRepositories.mockResolvedValue({
      connected: true,
      repositories: [{ uuid: "{a}", fullName: "acme/web", mainBranch: "main" }],
    });
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Add repository" }));
    await userEvent.click(await screen.findByText("acme/web"));

    expect(await screen.findByRole("button", { name: "Remove acme/web" })).toBeInTheDocument();
  });

  it("says repositories could not be loaded when every provider fails", async () => {
    mocks.listBitbucketRepositories.mockRejectedValue(new Error("down"));
    renderPanel();

    const add = await screen.findByRole("button", { name: "Add repository" });
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);

    expect(await screen.findByText(/Couldn't load repositories/)).toBeInTheDocument();
  });

  it("waits for the access token", async () => {
    mocks.loading = true;
    renderPanel();

    expect(await screen.findByText("No repositories linked yet")).toBeInTheDocument();
    expect(mocks.listBitbucketRepositories).not.toHaveBeenCalled();
  });
});
