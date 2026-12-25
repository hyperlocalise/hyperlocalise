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

import { storyblokConnectionFixture, storyblokDiscoveryFixture } from "./cms.fixture";
import { WorkspaceStoryblokConnectionPanel } from "./workspace-storyblok-connection-panel";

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
      listStoryblokConnections: mocks.list,
      discoverStoryblok: mocks.discover,
      createStoryblokConnection: mocks.create,
      updateStoryblokConnection: mocks.update,
      deleteStoryblokConnection: mocks.remove,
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
  code: "invalid_storyblok_connection_payload",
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
        <WorkspaceStoryblokConnectionPanel organizationSlug="acme" disabled={disabled} />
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
  mocks.list.mockResolvedValue({ storyblokConnections: [] });
  const user = renderPanel();
  await user.click(await screen.findByRole("button", { name: "Connect" }));
  await user.type(await screen.findByLabelText("Personal access token"), " secret ");
  await user.click(screen.getByRole("button", { name: "Load spaces" }));
  await user.click(await screen.findByRole("button", { name: "Save connection" }));
}

describe("WorkspaceStoryblokConnectionPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.loading = false;
    mocks.list.mockResolvedValue({ storyblokConnections: [storyblokConnectionFixture] });
    mocks.discover.mockResolvedValue({ storyblokDiscovery: storyblokDiscoveryFixture });
    mocks.create.mockResolvedValue({ storyblokConnection: storyblokConnectionFixture });
    mocks.update.mockResolvedValue({ storyblokConnection: storyblokConnectionFixture });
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
    expect(screen.getByLabelText("Display name")).toHaveValue(
      storyblokConnectionFixture.displayName,
    );
  });

  it("offers Connect when connections do not load", async () => {
    mocks.list.mockRejectedValue(new Error("boom"));
    renderPanel();
    expect(await screen.findByRole("button", { name: "Connect" })).toBeInTheDocument();
  });

  it("says why a saved token no longer works", async () => {
    mocks.list.mockResolvedValue({
      storyblokConnections: [
        {
          ...storyblokConnectionFixture,
          validationStatus: "invalid",
          validationMessage: "Expired.",
        },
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
    expect(screen.queryByLabelText("Personal access token")).toBeNull();
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
  });

  it("sends members to an admin when nothing is connected", async () => {
    mocks.list.mockResolvedValue({ storyblokConnections: [] });
    renderPanel({ disabled: true });
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    expect(await screen.findByText("Admins can connect")).toBeInTheDocument();
  });

  it("connects a space under its own name", async () => {
    await connectWithToken();
    expect(
      await within(screen.getByTestId("integration-row")).findByText("Saved"),
    ).toBeInTheDocument();
    expect(mocks.discover).toHaveBeenCalledWith("acme", {
      region: "eu",
      accessToken: "secret",
      connectionId: undefined,
      spaceId: undefined,
    });
    expect(mocks.create).toHaveBeenCalledWith("acme", {
      displayName: "Acme space",
      spaceId: "101",
      region: "eu",
      folderSlugs: [],
      accessToken: "secret",
      enabled: true,
    });
  });

  it("updates folders and keeps the saved token", async () => {
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Load spaces" }));
    expect(await screen.findByText("Languages: French and German")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /News/ }));
    await user.click(screen.getByRole("button", { name: "Save connection" }));
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith("acme", storyblokConnectionFixture.id, {
        displayName: "Acme space",
        spaceId: "101",
        region: "eu",
        folderSlugs: ["blog", "news"],
      }),
    );
  });

  it("loads a space's folders when the space changes", async () => {
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Load spaces" }));
    await screen.findByText("Languages: French and German");
    await user.click(screen.getAllByRole("combobox").at(-1)!);
    await user.click(await screen.findByRole("option", { name: "Acme sandbox" }));
    await waitFor(() =>
      expect(mocks.discover).toHaveBeenLastCalledWith("acme", {
        region: "eu",
        accessToken: undefined,
        connectionId: storyblokConnectionFixture.id,
        spaceId: "102",
      }),
    );
  });

  it("forgets the space when the region changes", async () => {
    const user = await openConnected();
    await user.click(screen.getAllByRole("combobox")[0]!);
    await user.click(await screen.findByRole("option", { name: "Canada" }));
    await user.click(screen.getByRole("button", { name: "Load spaces" }));
    await waitFor(() =>
      expect(mocks.discover).toHaveBeenLastCalledWith("acme", {
        region: "ca",
        accessToken: undefined,
        connectionId: storyblokConnectionFixture.id,
        spaceId: undefined,
      }),
    );
  });

  it("cannot save a space whose plan has no translation export", async () => {
    mocks.discover.mockResolvedValue({
      storyblokDiscovery: {
        ...storyblokDiscoveryFixture,
        space: { ...storyblokDiscoveryFixture.space!, languages: [] },
        translationExportAvailable: false,
      },
    });
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Load spaces" }));
    expect(await screen.findByText(/plan doesn't include translation export/)).toBeInTheDocument();
    expect(screen.getByText(/no translation languages yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save connection" })).not.toBeInTheDocument();
  });

  it.each([
    [limitReached, limitReached.message],
    [noMessage, "Couldn't load Storyblok spaces for this token"],
  ])("says why spaces do not load (%#)", async (error, message) => {
    mocks.discover.mockRejectedValue(error);
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Load spaces" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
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
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save the Storyblok connection"),
    );
  });

  it("disconnects", async () => {
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Disconnect Storyblok" }));
    expect(
      await within(screen.getByTestId("integration-row")).findByText("Disconnected"),
    ).toBeInTheDocument();
    expect(mocks.remove).toHaveBeenCalledWith("acme", storyblokConnectionFixture.id);
  });

  it("says when disconnecting fails", async () => {
    mocks.remove.mockRejectedValue(limitReached);
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Disconnect Storyblok" }));
    await waitFor(() =>
      expect(within(screen.getByRole("alertdialog")).getByRole("alert")).toHaveTextContent(
        "Couldn't disconnect Acme space",
      ),
    );
  });
});
