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

import { CdnDestinationsPageContent } from "./cdn-destinations-page-content";
import { cdnDestinationsFixture } from "./cdn-destinations-page-content.fixture";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  list: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    settings: {
      listCdnDestinations: mocks.list,
      createCdnDestination: mocks.create,
      deleteCdnDestination: mocks.remove,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <CdnDestinationsPageContent organizationSlug="acme" />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

async function fillAndSave(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Add destination" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Add S3 destination" }));
  expect(dialog.getByRole("button", { name: "Save destination" })).toBeDisabled();
  await user.type(dialog.getByLabelText("Name"), "EU bucket");
  await user.type(dialog.getByLabelText("Bucket"), "acme-eu");
  await user.type(dialog.getByLabelText("Public base URL"), "https://eu.example.com");
  await user.type(dialog.getByLabelText("Access key ID"), "example-access-key");
  await user.type(dialog.getByLabelText("Secret access key"), "example-secret-key");
  await user.click(dialog.getByRole("button", { name: "Save destination" }));
}

describe("CdnDestinationsPageContent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.loading = false;
    mocks.list.mockResolvedValue(cdnDestinationsFixture);
    mocks.create.mockResolvedValue(cdnDestinationsFixture[0]);
    mocks.remove.mockResolvedValue(undefined);
  });

  it("shows loading while the session is not ready", () => {
    mocks.session.loading = true;
    renderPage();
    expect(screen.getByText("Loading destinations…")).toBeInTheDocument();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("lists destinations", async () => {
    renderPage();
    expect(await screen.findByText("Customer CDN")).toBeInTheDocument();
    expect(screen.getByText("acme-ota-prod · eu-west-1 · path-style")).toBeInTheDocument();
    expect(screen.getByText("…••••MPLE")).toBeInTheDocument();
  });

  it("says when there are none", async () => {
    mocks.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No custom buckets yet")).toBeInTheDocument();
  });

  it("says when they do not load", async () => {
    mocks.list.mockRejectedValue(new Error("boom"));
    renderPage();
    expect(await screen.findByText("Could not load CDN destinations.")).toBeInTheDocument();
  });

  it("saves a destination and closes the dialog", async () => {
    const user = userEvent.setup();
    renderPage();
    await fillAndSave(user);
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith("acme", {
        name: "EU bucket",
        bucket: "acme-eu",
        region: "us-east-1",
        endpoint: null,
        publicBaseUrl: "https://eu.example.com",
        usePathStyle: false,
        accessKeyId: "example-access-key",
        secretAccessKey: "example-secret-key",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
  });

  it("shows why a destination was refused and keeps the dialog open", async () => {
    mocks.create.mockRejectedValue(
      new GoSvcClientError({
        code: "destination_probe_failed",
        message: "The bucket refused the keys.",
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await fillAndSave(user);
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("The bucket refused the keys."),
    );
    expect(screen.getByRole("dialog", { name: "Add S3 destination" })).toBeInTheDocument();
  });

  it("deletes a destination after a confirmation", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    const dialog = within(await screen.findByRole("dialog", { name: "Delete this destination?" }));
    await user.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(mocks.remove).toHaveBeenCalledWith("acme", cdnDestinationsFixture[0]!.id),
    );
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith("Destination removed."));
  });

  it("shows why a destination in use was not deleted", async () => {
    mocks.remove.mockRejectedValue(
      new GoSvcClientError({
        code: "destination_in_use",
        message: "Move or revoke distributions that use this destination first.",
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete this destination?" }));
    await user.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        "Move or revoke distributions that use this destination first.",
      ),
    );
  });
});
