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

import { zendeskBrandConnectionFixture, zendeskConnectionFixture } from "./cms.fixture";
import { WorkspaceZendeskConnectionPanel } from "./workspace-zendesk-connection-panel";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("./use-account-syncs", () => ({ useAccountSyncs: () => null }));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "zendesk-connections": {
            $get: mocks.list,
            $post: mocks.create,
            ":connectionId": { $patch: mocks.update, $delete: mocks.remove },
          },
        },
      },
    },
  },
}));

function renderPanel({ disabled = false }: { disabled?: boolean } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceZendeskConnectionPanel organizationSlug="acme" disabled={disabled} />
      </QueryClientProvider>
    </IntlProvider>,
  );
  return userEvent.setup();
}

const listed = (...connections: (typeof zendeskConnectionFixture)[]) =>
  mocks.list.mockImplementation(async () => Response.json({ zendeskConnections: connections }));

async function openConnected() {
  const user = renderPanel();
  await user.click(await screen.findByRole("button", { name: "Manage" }));
  return user;
}

async function fillNewConnection() {
  listed();
  const user = renderPanel();
  await user.click(await screen.findByRole("button", { name: "Connect" }));
  await user.type(await screen.findByLabelText("Zendesk subdomain"), "acme.zendesk.com");
  await user.type(screen.getByLabelText("OAuth client identifier"), " hyperlocalise ");
  return user;
}

const saveButton = () => screen.getByRole("button", { name: "Save connection" });

describe("WorkspaceZendeskConnectionPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    listed(zendeskConnectionFixture);
    const saved = async () => Response.json({ zendeskConnection: zendeskConnectionFixture });
    mocks.create.mockImplementation(saved);
    mocks.update.mockImplementation(saved);
    mocks.remove.mockImplementation(async () => new Response(null, { status: 204 }));
  });

  it("connects a help center once everything it needs is filled in", async () => {
    const user = await fillNewConnection();
    expect(saveButton()).toBeDisabled();
    await user.type(screen.getByLabelText("OAuth client secret"), "secret");
    listed(zendeskConnectionFixture);
    await user.click(saveButton());
    expect(
      await within(screen.getByTestId("integration-row")).findByText("Added"),
    ).toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledWith({
      param: { organizationSlug: "acme" },
      json: {
        displayName: "Zendesk",
        subdomain: "acme.zendesk.com",
        helpCenterSubdomain: undefined,
        clientId: "hyperlocalise",
        clientSecret: "secret",
      },
    });
  });

  it.each([
    ["zendesk_invalid_credentials", "refused the identifier or secret"],
    ["zendesk_account_not_found", "no account or help center at this subdomain"],
    ["something_else", "Couldn't save the Zendesk connection"],
  ])("says why it cannot connect: %s", async (error, message) => {
    mocks.create.mockImplementation(async () => Response.json({ error }, { status: 400 }));
    const user = await fillNewConnection();
    await user.type(screen.getByLabelText("OAuth client secret"), "secret");
    await user.click(saveButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
  });

  it("renames a connection and keeps its secret and address", async () => {
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Edit Acme Help" }));
    expect(screen.getByLabelText("Zendesk subdomain")).toBeDisabled();
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Support");
    await user.click(saveButton());
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith({
        param: { organizationSlug: "acme", connectionId: zendeskConnectionFixture.id },
        json: { displayName: "Support" },
      }),
    );
  });

  it("asks for the secret of another OAuth client", async () => {
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Edit Acme Help" }));
    await user.type(screen.getByLabelText("OAuth client identifier"), "-2");
    expect(saveButton()).toBeDisabled();
    await user.type(screen.getByLabelText("OAuth client secret"), "secret-2");
    await user.click(saveButton());
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          json: {
            displayName: "Acme Help",
            credentials: { clientId: "hyperlocalise-2", clientSecret: "secret-2" },
          },
        }),
      ),
    );
  });

  it("disconnects one of several help centers", async () => {
    listed(zendeskConnectionFixture, zendeskBrandConnectionFixture);
    const user = await openConnected();
    await user.click(await screen.findByRole("button", { name: "Disconnect Acme Shop Help" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Disconnect Zendesk" }));
    expect(
      await within(screen.getByTestId("integration-row")).findByText("Disconnected"),
    ).toBeInTheDocument();
    expect(mocks.remove).toHaveBeenCalledWith({
      param: { organizationSlug: "acme", connectionId: zendeskBrandConnectionFixture.id },
    });
  });

  it("lets members look at a connection but not change it", async () => {
    const user = renderPanel({ disabled: true });
    await user.click(await screen.findByRole("button", { name: "View only" }));
    expect(await screen.findByText("View only.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Edit Acme Help" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Disconnect Acme Help" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add another help center" })).toBeNull();
  });

  it("does not offer a new connection while the list has not loaded", async () => {
    mocks.list.mockImplementation(async () => Response.json({}, { status: 503 }));
    const user = renderPanel();
    await user.click(await screen.findByRole("button", { name: "Connect" }));
    expect(await screen.findByText("Couldn't load Zendesk connections.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Zendesk subdomain")).not.toBeInTheDocument();
  });
});
