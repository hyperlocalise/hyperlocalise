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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { webflowConnectionFixture, webflowDiscoveryFixture } from "./cms.fixture";
import { WorkspaceWebflowConnectionPanel } from "./workspace-webflow-connection-panel";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  list: vi.fn(),
  discover: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("./use-account-syncs", () => ({ useAccountSyncs: () => null }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    cms: {
      listWebflowConnections: mocks.list,
      discoverWebflow: mocks.discover,
      createWebflowConnection: mocks.create,
      updateWebflowConnection: mocks.update,
      deleteWebflowConnection: mocks.remove,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

const limitReached = new GoSvcClientError({
  code: "workspace_resource_limit_reached",
  message: "Your plan includes 2 integrations.",
  status: 403,
});

/** go-svc answers validation errors with a code and no message. */
const noMessage = new GoSvcClientError({
  code: "invalid_webflow_connection_payload",
  message: "go-svc request failed with status 400",
  status: 400,
});

function renderPanel({ disabled = false }: { disabled?: boolean } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceWebflowConnectionPanel organizationSlug="acme" disabled={disabled} />
      </QueryClientProvider>
    </IntlProvider>,
  );
  return userEvent.setup();
}

async function openConnected() {
  const user = renderPanel();
  await user.click(await screen.findByRole("button", { name: "Manage" }));
  return user;
}

async function connectWithToken() {
  mocks.list.mockResolvedValue({ webflowConnections: [] });
  const user = renderPanel();
  await user.click(await screen.findByRole("button", { name: "Connect" }));
  await user.type(await screen.findByLabelText("Site API token"), " secret ");
  await user.click(screen.getByRole("button", { name: "Test token" }));
  await user.click(await screen.findByRole("button", { name: "Save connection" }));
}

describe("WorkspaceWebflowConnectionPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.loading = false;
    mocks.list.mockResolvedValue({ webflowConnections: [webflowConnectionFixture] });
    mocks.discover.mockResolvedValue({ webflowDiscovery: webflowDiscoveryFixture });
    mocks.create.mockResolvedValue({ webflowConnection: webflowConnectionFixture });
    mocks.update.mockResolvedValue({ webflowConnection: webflowConnectionFixture });
    mocks.remove.mockResolvedValue(undefined);
  });

  it("waits for the session before it loads connections", () => {
    mocks.session.loading = true;
    renderPanel();
    expect(mocks.list).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
  });

  it("shows the saved connection", async () => {
    await openConnected();
    expect(mocks.list).toHaveBeenCalledWith("acme", { signal: expect.any(AbortSignal) });
    expect(await screen.findByText("Token …wxyz")).toBeInTheDocument();
    expect(screen.getByLabelText("Display name")).toHaveValue(webflowConnectionFixture.displayName);
  });

  it("names the button that shows and hides the token", async () => {
    const user = await openConnected();
    const field = await screen.findByLabelText("Site API token");
    expect(field).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show token" }));
    expect(field).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide token" })).toBeInTheDocument();
  });

  it("offers Connect when connections do not load", async () => {
    mocks.list.mockRejectedValue(new Error("boom"));
    renderPanel();
    expect(await screen.findByRole("button", { name: "Connect" })).toBeInTheDocument();
  });

  it("says why a saved token no longer works", async () => {
    mocks.list.mockResolvedValue({
      webflowConnections: [
        { ...webflowConnectionFixture, validationStatus: "invalid", validationMessage: "Expired." },
      ],
    });
    const user = renderPanel();
    await user.click(await screen.findByRole("button", { name: "Reconnect" }));
    expect(await screen.findByText("Expired.")).toBeInTheDocument();
  });

  it("lets members look at a connection but not change it", async () => {
    const user = renderPanel({ disabled: true });
    await user.click(await screen.findByRole("button", { name: "View only" }));
    expect(await screen.findByText("View only.")).toBeVisible();
    expect(screen.queryByLabelText("Site API token")).toBeNull();
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
  });

  it("sends members to an admin when nothing is connected", async () => {
    mocks.list.mockResolvedValue({ webflowConnections: [] });
    renderPanel({ disabled: true });
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    expect(await screen.findByText("Admins can connect")).toBeInTheDocument();
  });

  it("connects a site with every collection it found", async () => {
    await connectWithToken();
    expect(
      await within(screen.getByTestId("integration-row")).findByText("Saved"),
    ).toBeInTheDocument();
    expect(mocks.discover).toHaveBeenCalledWith("acme", {
      siteToken: "secret",
      connectionId: undefined,
      siteId: undefined,
    });
    expect(mocks.create).toHaveBeenCalledWith("acme", {
      displayName: "Webflow",
      siteId: "site_acme",
      collectionIds: ["collection_blog", "collection_help"],
      siteToken: "secret",
      enabled: true,
    });
  });

  it("updates collections and keeps the saved token", async () => {
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Test token" }));
    await user.click(await screen.findByRole("checkbox", { name: /Help articles/ }));
    await user.click(screen.getByRole("button", { name: "Save connection" }));
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith("acme", webflowConnectionFixture.id, {
        displayName: webflowConnectionFixture.displayName,
        siteId: "site_acme",
        collectionIds: ["collection_blog", "collection_help"],
      }),
    );
    expect(mocks.discover).toHaveBeenCalledWith("acme", {
      siteToken: undefined,
      connectionId: webflowConnectionFixture.id,
      siteId: "site_acme",
    });
  });

  it("asks for a new check after the site changes", async () => {
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Test token" }));
    await user.click(await screen.findByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Acme Docs" }));
    expect(screen.queryByRole("button", { name: "Save connection" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("says when a token finds no sites", async () => {
    mocks.discover.mockRejectedValue(limitReached);
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Test token" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn't find Webflow sites for this token",
      ),
    );
  });

  it("says when Webflow rejects the token, and offers nothing to save", async () => {
    mocks.discover.mockResolvedValue({
      webflowDiscovery: {
        ...webflowDiscoveryFixture,
        sites: [],
        site: null,
        collections: [],
        scopes: { sitesRead: false, cmsRead: false, cmsWrite: false, componentsRead: false },
      },
    });
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Test token" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Webflow rejected the token.");
    expect(screen.queryByRole("button", { name: "Save connection" })).not.toBeInTheDocument();
  });

  it("shows why the server refused a token", async () => {
    mocks.create.mockRejectedValue(
      new GoSvcClientError({
        code: "webflow_validation_failed",
        message: "Missing cms:read scope. Add CMS read access to the site token.",
        status: 400,
      }),
    );
    await connectWithToken();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Missing cms:read scope. Add CMS read access to the site token.",
      ),
    );
  });

  it("shows the plan limit in the server's words", async () => {
    mocks.create.mockRejectedValue(limitReached);
    await connectWithToken();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(limitReached.message));
  });

  it("shows its own message when saving fails without one", async () => {
    mocks.create.mockRejectedValue(noMessage);
    await connectWithToken();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save the Webflow connection"),
    );
  });

  it("disconnects", async () => {
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Disconnect Webflow" }));
    expect(
      await within(screen.getByTestId("integration-row")).findByText("Disconnected"),
    ).toBeInTheDocument();
    expect(mocks.remove).toHaveBeenCalledWith("acme", webflowConnectionFixture.id);
  });

  it("says when disconnecting fails", async () => {
    mocks.remove.mockRejectedValue(limitReached);
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Disconnect Webflow" }));
    await waitFor(() =>
      expect(within(screen.getByRole("alertdialog")).getByRole("alert")).toHaveTextContent(
        "Couldn't disconnect Acme marketing site",
      ),
    );
  });
});
