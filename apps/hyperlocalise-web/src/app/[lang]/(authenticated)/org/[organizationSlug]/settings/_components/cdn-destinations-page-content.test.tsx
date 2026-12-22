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
  update: vi.fn(),
  usage: vi.fn(),
  test: vi.fn(),
  replace: vi.fn(),
  search: "",
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    settings: {
      listCdnDestinations: mocks.list,
      createCdnDestination: mocks.create,
      deleteCdnDestination: mocks.remove,
      updateCdnDestination: mocks.update,
      getCdnDestinationUsage: mocks.usage,
      testCdnDestination: mocks.test,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}));

vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: vi.fn() } }));

function renderPage({ canManage = true, open = false } = {}) {
  if (open) {
    mocks.search = `destination=${cdnDestinationsFixture[0]!.id}`;
  }
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <CdnDestinationsPageContent organizationSlug="acme" canManage={canManage} />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

async function fillAndSave(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Add destination" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Add S3 destination" }));
  expect(dialog.getByRole("button", { name: "Verify and connect" })).toBeDisabled();
  await user.type(dialog.getByLabelText("Destination name"), "EU bucket");
  await user.type(dialog.getByLabelText("Bucket"), "acme-eu");
  await user.type(dialog.getByLabelText("Public base URL"), "https://eu.example.com");
  await user.type(dialog.getByLabelText("Access key ID"), "example-access-key");
  await user.type(dialog.getByLabelText("Secret access key"), "example-secret-key");
  await user.click(dialog.getByRole("button", { name: "Verify and connect" }));
}

describe("CdnDestinationsPageContent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.loading = false;
    mocks.search = "";
    mocks.test.mockResolvedValue(cdnDestinationsFixture[0]);
    mocks.list.mockResolvedValue(cdnDestinationsFixture);
    mocks.create.mockResolvedValue(cdnDestinationsFixture[0]);
    mocks.remove.mockResolvedValue(undefined);
    mocks.update.mockResolvedValue(cdnDestinationsFixture[0]);
    mocks.usage.mockResolvedValue({ distributions: [], leftoverLocationCount: 0 });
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
    expect(screen.getByText("Amazon S3 · acme-ota-prod · eu-west-1")).toBeInTheDocument();
    expect(screen.getByText("Bucket verified")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Customer CDN" })).toHaveAttribute(
      "href",
      `/org/acme/settings/integrations/storage?destination=${cdnDestinationsFixture[0]!.id}`,
    );
  });

  it("says when there are none", async () => {
    mocks.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No buckets connected")).toBeInTheDocument();
  });

  it("says when they do not load", async () => {
    mocks.list.mockRejectedValue(new Error("boom"));
    renderPage();
    expect(await screen.findByText("Could not load storage destinations.")).toBeInTheDocument();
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

  it("says why the bucket was refused and keeps what was typed for a retry", async () => {
    mocks.create.mockRejectedValueOnce(
      new GoSvcClientError({
        code: "destination_probe_failed",
        message: "Could not access the S3 bucket with these credentials.",
        details: { reason: "access_denied" },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await fillAndSave(user);
    expect(await screen.findByText(/do not have enough access to this bucket/)).toBeInTheDocument();
    const dialog = within(screen.getByRole("dialog", { name: "Add S3 destination" }));
    expect(dialog.getByLabelText("Secret access key")).toHaveValue("example-secret-key");
    await user.click(dialog.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it("tells invalid keys from a bucket the keys cannot reach", async () => {
    mocks.create.mockRejectedValue(
      new GoSvcClientError({
        code: "destination_probe_failed",
        message: "Could not access the S3 bucket with these credentials.",
        details: { reason: "invalid_credentials" },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await fillAndSave(user);
    expect(await screen.findByText(/does not accept these keys/)).toBeInTheDocument();
  });

  it("puts a save that failed after verification next to the field", async () => {
    mocks.create.mockRejectedValue(
      new GoSvcClientError({
        code: "destination_name_taken",
        message: "A destination with this name already exists.",
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await fillAndSave(user);
    const name = await screen.findByLabelText("Destination name");
    await waitFor(() => expect(name).toBeInvalid());
    expect(name).toHaveAccessibleDescription(/The bucket is fine/);
    expect(screen.getByLabelText("Bucket")).toHaveValue("acme-eu");
  });

  it("checks the format before it calls the server", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Add destination" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add S3 destination" }));
    await user.type(dialog.getByLabelText("Destination name"), "EU bucket");
    await user.type(dialog.getByLabelText("Bucket"), "Not A Bucket");
    await user.type(dialog.getByLabelText("Public base URL"), "http://eu.example.com");
    await user.type(dialog.getByLabelText("Access key ID"), "short");
    await user.type(dialog.getByLabelText("Secret access key"), "example-secret-key");
    await user.click(dialog.getByRole("button", { name: "Verify and connect" }));
    expect(dialog.getByLabelText("Bucket")).toBeInvalid();
    expect(dialog.getByLabelText("Public base URL")).toBeInvalid();
    expect(dialog.getByLabelText("Access key ID")).toBeInvalid();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("opens the form for compatible storage and asks for its endpoint", async () => {
    mocks.search = "add=compatible";
    const user = userEvent.setup();
    renderPage();
    const dialog = within(
      await screen.findByRole("dialog", { name: "Connect S3-compatible storage" }),
    );
    expect(dialog.getByLabelText("S3 endpoint URL")).toBeInTheDocument();
    expect(dialog.getByRole("switch", { name: "Use path-style URLs" })).toBeChecked();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(mocks.replace).toHaveBeenCalledWith("/org/acme/settings/integrations/storage");
  });

  it("only lets members who can change projects manage destinations", async () => {
    renderPage({ canManage: false });
    expect(await screen.findByText(/ask a workspace admin/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add destination" })).not.toBeInTheDocument();
  });

  it("shows a destination without actions to members who cannot change it", async () => {
    renderPage({ canManage: false, open: true });
    expect(await screen.findByRole("heading", { name: "Customer CDN" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(mocks.usage).not.toHaveBeenCalled();
  });

  it("tests the connection and retries after a failure", async () => {
    mocks.test.mockRejectedValueOnce(
      new GoSvcClientError({
        code: "destination_probe_failed",
        message: "Could not access the S3 bucket with these credentials.",
        details: { reason: "bucket_not_found" },
      }),
    );
    const user = userEvent.setup();
    renderPage({ open: true });
    await user.click(await screen.findByRole("button", { name: "Test connection" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText(/There is no bucket with this name/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Try again" }));
    expect(await dialog.findByText("Temporary object deleted")).toBeInTheDocument();
    expect(dialog.getByText(/The public URL was not tested/)).toBeInTheDocument();
  });

  it("replaces credentials and clears the old session token", async () => {
    mocks.update.mockRejectedValueOnce(
      new GoSvcClientError({
        code: "destination_probe_failed",
        message: "Could not access the S3 bucket with these credentials.",
        details: { reason: "invalid_credentials" },
      }),
    );
    const user = userEvent.setup();
    renderPage({ open: true });
    await user.click(await screen.findByRole("button", { name: "Replace credentials" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Replace credentials for Customer CDN?" }),
    );
    await user.type(dialog.getByLabelText("Access key ID"), "example-access-key");
    await user.type(dialog.getByLabelText("Secret access key"), "example-secret-key");
    await user.click(dialog.getByRole("button", { name: "Verify and replace" }));
    expect(await dialog.findByText(/does not accept these keys/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.update).toHaveBeenLastCalledWith("acme", cdnDestinationsFixture[0]!.id, {
      accessKeyId: "example-access-key",
      secretAccessKey: "example-secret-key",
      sessionToken: null,
    });
  });

  const usedDistribution = {
    id: "dist_1",
    name: "Mobile JSON",
    projectId: "project_1",
    projectName: "Mobile",
    revokedAt: null as string | null,
    lastReleaseSequence: 3 as number | null,
    lastReleasedAt: "2026-12-01T09:00:00.000Z" as string | null,
    publicHash: "a".repeat(32),
    experimentNames: ["Checkout copy"],
  };
  const revokedDistribution = {
    ...usedDistribution,
    id: "dist_2",
    name: "Old app",
    revokedAt: "2026-12-02T09:00:00.000Z",
    experimentNames: [],
  };

  async function openRemove(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Remove destination" }));
    return within(await screen.findByRole("dialog", { name: "Remove Customer CDN?" }));
  }

  it("removes an unused destination after a confirmation", async () => {
    const user = userEvent.setup();
    renderPage({ open: true });
    const dialog = await openRemove(user);
    expect(await dialog.findByText("No linked distributions")).toBeInTheDocument();
    expect(mocks.remove).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(mocks.remove).toHaveBeenCalledWith("acme", cdnDestinationsFixture[0]!.id),
    );
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith("Destination removed."));
  });

  it("lets a destination go when only revoked distributions reference it", async () => {
    mocks.usage.mockResolvedValue({
      distributions: [revokedDistribution],
      leftoverLocationCount: 1,
    });
    const user = userEvent.setup();
    renderPage({ open: true });
    const dialog = await openRemove(user);
    expect(await dialog.findByText("Revoked distributions")).toBeInTheDocument();
    expect(dialog.queryByText("Active distributions")).not.toBeInTheDocument();
    expect(dialog.getByText(/1 old copy of a distribution is still in this bucket/)).toBeVisible();
    expect(dialog.getByRole("button", { name: "Remove" })).toBeEnabled();
  });

  it("blocks removal while a distribution is active and links to it", async () => {
    mocks.list.mockResolvedValue([
      { ...cdnDestinationsFixture[0]!, activeDistributionCount: 1, revokedDistributionCount: 1 },
    ]);
    mocks.usage.mockResolvedValue({
      distributions: [usedDistribution, revokedDistribution],
      leftoverLocationCount: 0,
    });
    const user = userEvent.setup();
    renderPage({ open: true });
    expect(await screen.findByText("Used by 1 distribution")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "See what uses it" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Remove Customer CDN?" }));
    expect(await dialog.findByText("This destination is in use")).toBeInTheDocument();
    expect(dialog.getByRole("link", { name: "Open Mobile JSON" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project_1/releases?distribution=dist_1",
    );
    expect(dialog.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });

  it("shows a distribution that was linked while the dialog was open", async () => {
    mocks.remove.mockRejectedValue(
      new GoSvcClientError({
        code: "destination_in_use",
        message: "Move or revoke distributions that use this destination first.",
      }),
    );
    const user = userEvent.setup();
    renderPage({ open: true });
    const dialog = await openRemove(user);
    await dialog.findByText("No linked distributions");
    mocks.usage.mockResolvedValue({ distributions: [usedDistribution], leftoverLocationCount: 0 });
    await user.click(dialog.getByRole("button", { name: "Remove" }));
    expect(
      await dialog.findByText("Move or revoke distributions that use this destination first."),
    ).toBeInTheDocument();
    expect(await dialog.findByRole("link", { name: "Open Mobile JSON" })).toBeInTheDocument();
  });

  it("previews the URLs an edit changes and saves only the changed field", async () => {
    mocks.usage.mockResolvedValue({
      distributions: [usedDistribution],
      leftoverLocationCount: 0,
    });
    mocks.update.mockRejectedValueOnce(
      new GoSvcClientError({
        code: "public_url_unverified",
        message: "The new public URL does not serve every live release yet.",
        details: { distributions: ["Mobile JSON"] },
      }),
    );
    const user = userEvent.setup();
    renderPage({ open: true });
    await user.click(await screen.findByRole("button", { name: "Edit destination" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit S3 destination" }));
    expect(await dialog.findByText("Changes apply to 1 distribution")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Verify and save" })).toBeDisabled();
    const url = dialog.getByLabelText("Public base URL");
    await user.clear(url);
    await user.type(url, "https://new.example.com");
    expect(
      dialog.getByText(`https://cdn.example.com/${"a".repeat(32)}/manifest.json`),
    ).toBeInTheDocument();
    expect(
      dialog.getByText(`https://new.example.com/${"a".repeat(32)}/manifest.json`),
    ).toBeInTheDocument();
    expect(dialog.getByText("Experiments: Checkout copy")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Verify and save" }));
    expect(await dialog.findByText("Affected distributions: Mobile JSON")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(mocks.update).toHaveBeenLastCalledWith("acme", cdnDestinationsFixture[0]!.id, {
        publicBaseUrl: "https://new.example.com",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
