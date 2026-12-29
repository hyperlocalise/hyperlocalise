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

import { WebhooksSettingsPageContent } from "./webhooks-page-content";
import {
  webhookDeliveriesFixture,
  webhookEndpointsFixture,
} from "@/packages/workspace/sending-webhooks/webhooks.fixture";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  rotate: vi.fn(),
  deliveries: vi.fn(),
  redeliver: vi.fn(),
  sendTest: vi.fn(),
  projects: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    settings: {
      listWebhookEndpoints: mocks.list,
      createWebhookEndpoint: mocks.create,
      updateWebhookEndpoint: mocks.update,
      deleteWebhookEndpoint: mocks.remove,
      rotateWebhookSecret: mocks.rotate,
      listWebhookDeliveries: mocks.deliveries,
      redeliverWebhookDelivery: mocks.redeliver,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: { $get: mocks.projects },
          "webhook-endpoints": { ":endpointId": { test: { $post: mocks.sendTest } } },
        },
      },
    },
  },
}));

const [endpoint] = webhookEndpointsFixture;
const endpointId = endpoint!.id;

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <WebhooksSettingsPageContent organizationSlug="acme" />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

async function endpointRow() {
  const url = await screen.findByText(endpoint!.url);
  return within(url.closest("tr")!);
}

type User = ReturnType<typeof userEvent.setup>;

/** Picks something from the menu of the first endpoint. */
async function pickFromMenu(user: User, name: string) {
  await user.click(
    (await endpointRow()).getByRole("button", { name: `Actions for ${endpoint!.url}` }),
  );
  await user.click(await screen.findByRole("menuitem", { name }));
}

/** Answers the question that comes before a change that can't be taken back. */
async function confirmChange(user: User, title: string, confirm: string) {
  const question = within(await screen.findByRole("alertdialog", { name: title }));
  await user.click(question.getByRole("button", { name: confirm }));
}

describe("WebhooksSettingsPageContent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.loading = false;
    mocks.list.mockResolvedValue(webhookEndpointsFixture);
    mocks.update.mockResolvedValue(endpoint);
    mocks.remove.mockResolvedValue(undefined);
    mocks.rotate.mockResolvedValue({
      secret: "rotated-secret",
      previousSecretExpiresAt: "2026-12-16T09:00:00.000Z",
    });
    mocks.create.mockResolvedValue({ webhookEndpoint: endpoint, secret: "new-secret" });
    mocks.deliveries.mockResolvedValue(webhookDeliveriesFixture);
    mocks.redeliver.mockResolvedValue({ ...webhookDeliveriesFixture[0]!, status: "pending" });
    mocks.projects.mockImplementation(async () =>
      Response.json({ projects: [{ id: "proj_web", name: "Website" }] }),
    );
  });

  it("shows loading while the session is not ready", () => {
    mocks.session.loading = true;
    renderPage();
    expect(screen.getByText("Loading endpoints…")).toBeInTheDocument();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("lists endpoints with their status, project and events", async () => {
    renderPage();
    const row = await endpointRow();
    expect(row.getByText("On")).toBeInTheDocument();
    expect(await row.findByText("Website")).toBeInTheDocument();
    expect(row.getByText("Job created")).toBeInTheDocument();
    expect(screen.getByText("Too many failures")).toBeInTheDocument();
    expect(screen.getByText("All job changes")).toBeInTheDocument();
  });

  it("says when there are no endpoints", async () => {
    mocks.list.mockResolvedValue([]);
    renderPage();
    expect(
      await screen.findByText("Send localization events to your own tools"),
    ).toBeInTheDocument();
  });

  it("says when endpoints do not load", async () => {
    mocks.list.mockRejectedValue(new Error("boom"));
    renderPage();
    expect(await screen.findByText("Couldn't load webhook endpoints.")).toBeInTheDocument();
  });

  it("creates an endpoint and shows its secret once", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Add endpoint" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add webhook endpoint" }));
    await user.type(dialog.getByLabelText("Endpoint URL"), "https://hooks.example.com/new");
    await user.click(dialog.getByRole("button", { name: "Job changes: All job changes" }));
    await user.click(await screen.findByRole("option", { name: /^Clear/ }));
    await user.click(screen.getByRole("option", { name: "Status changed" }));
    await user.keyboard("{Escape}");
    await user.click(dialog.getByRole("button", { name: "Add endpoint" }));

    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith("acme", {
        url: "https://hooks.example.com/new",
        description: null,
        eventTypes: ["job.status_changed"],
        projectId: null,
      }),
    );
    expect(await screen.findByText("new-secret")).toBeInTheDocument();
  });

  it("shows go-svc's message and keeps the dialog open when creating fails", async () => {
    mocks.create.mockRejectedValue(
      new GoSvcClientError({
        code: "webhook_url_invalid",
        message: "Use an HTTPS URL on a public host.",
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Add endpoint" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add webhook endpoint" }));
    await user.type(dialog.getByLabelText("Endpoint URL"), "https://127.0.0.1/in");
    await user.click(dialog.getByRole("button", { name: "Add endpoint" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Use an HTTPS URL on a public host.",
    );
    expect(screen.getByRole("dialog", { name: "Add webhook endpoint" })).toBeInTheDocument();
  });

  it("turns an endpoint off", async () => {
    const user = userEvent.setup();
    renderPage();
    await pickFromMenu(user, "Turn off endpoint");
    expect(mocks.update).not.toHaveBeenCalled();
    await confirmChange(user, "Turn off this endpoint?", "Turn off endpoint");
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith("acme", endpointId, { enabled: false }),
    );
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
  });

  it("uses the generic message when go-svc cannot be reached", async () => {
    mocks.update.mockRejectedValue(
      new GoSvcClientError({ code: "network_error", message: "Unable to reach go-svc" }),
    );
    const user = userEvent.setup();
    renderPage();
    await pickFromMenu(user, "Turn off endpoint");
    expect(mocks.update).not.toHaveBeenCalled();
    await confirmChange(user, "Turn off this endpoint?", "Turn off endpoint");
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Try again."),
    );
  });

  it("rotates a secret and says how long the old one works", async () => {
    const user = userEvent.setup();
    renderPage();
    await pickFromMenu(user, "Rotate signing secret");
    expect(mocks.rotate).not.toHaveBeenCalled();
    await confirmChange(user, "Rotate the signing secret?", "Rotate signing secret");
    expect(await screen.findByText("rotated-secret")).toBeInTheDocument();
    expect(screen.getByText(/also signed with the old secret/)).toBeInTheDocument();
    expect(mocks.rotate).toHaveBeenCalledWith("acme", endpointId);
  });

  it("deletes an endpoint after a confirmation", async () => {
    const user = userEvent.setup();
    renderPage();
    await pickFromMenu(user, "Delete endpoint");
    expect(mocks.remove).not.toHaveBeenCalled();
    const dialog = within(
      await screen.findByRole("alertdialog", { name: "Delete this endpoint?" }),
    );
    await user.click(dialog.getByRole("button", { name: "Delete endpoint" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith("acme", endpointId));
    await waitFor(() =>
      expect(document.querySelector("[data-slot=done-mark]")).toHaveTextContent("Removed"),
    );
    // Nothing to press in a row that is gone.
    expect((await endpointRow()).queryAllByRole("button")).toHaveLength(0);
  });

  it("sends a test event through the web app", async () => {
    mocks.sendTest.mockImplementation(async () =>
      Response.json({ webhookDelivery: webhookDeliveriesFixture[1] }),
    );
    const user = userEvent.setup();
    renderPage();
    await pickFromMenu(user, "Send test");
    await waitFor(() =>
      expect(mocks.sendTest).toHaveBeenCalledWith({
        param: { organizationSlug: "acme", endpointId },
      }),
    );
    await waitFor(() =>
      expect(document.querySelector("[data-ui-sdk-announcer]")).toHaveTextContent("Delivered"),
    );
  });

  it("reports a test event that did not arrive", async () => {
    mocks.sendTest.mockImplementation(async () =>
      Response.json({ webhookDelivery: webhookDeliveriesFixture[0] }),
    );
    const user = userEvent.setup();
    renderPage();
    await pickFromMenu(user, "Send test");
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn't deliver the test eventReason: http_500",
      ),
    );
  });

  it("shows deliveries and resends one, but never a test event", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click((await endpointRow()).getByRole("button", { name: /^Recent deliveries to / }));
    expect(await screen.findByText("webhook.test")).toBeInTheDocument();
    const resend = screen.getAllByRole("button", { name: "Send again" });
    expect(resend).toHaveLength(1);
    await user.click(resend[0]!);
    await waitFor(() =>
      expect(mocks.redeliver).toHaveBeenCalledWith(
        "acme",
        endpointId,
        webhookDeliveriesFixture[0]!.id,
      ),
    );
    await waitFor(() => expect(mocks.deliveries).toHaveBeenCalledTimes(2));
  });

  it("tells no deliveries from deliveries that did not load", async () => {
    mocks.deliveries.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("boom"));
    const user = userEvent.setup();
    renderPage();
    await user.click((await endpointRow()).getByRole("button", { name: /^Recent deliveries to / }));
    expect(await screen.findByText("Nothing sent yet.")).toBeInTheDocument();

    const other = within(screen.getByText(webhookEndpointsFixture[1]!.url).closest("tr")!);
    await user.click(other.getByRole("button", { name: /^Recent deliveries to / }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing sent yet.")).not.toBeInTheDocument();
  });
});
