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
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { GoogleDriveFolderTree } from "./google-drive-folder-tree";
import { googleDriveItemsFixture, googleDriveRootsFixture } from "./google-drive.fixture";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  listDrives: vi.fn(),
  listChildren: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    googleDrive: { listDrives: mocks.listDrives, listChildren: mocks.listChildren },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

function renderTree(props: Partial<ComponentProps<typeof GoogleDriveFolderTree>> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onToggle = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <GoogleDriveFolderTree
          organizationSlug="acme"
          selectedDriveIds={new Set()}
          onToggle={onToggle}
          {...props}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { onToggle };
}

describe("GoogleDriveFolderTree", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.loading = false;
    mocks.listDrives.mockResolvedValue(googleDriveRootsFixture);
    mocks.listChildren.mockResolvedValue({
      items: googleDriveItemsFixture,
      nextPageToken: null,
      truncated: false,
    });
  });

  it("waits for the session before it asks for drives", () => {
    mocks.session.loading = true;
    renderTree();
    expect(screen.queryByText("My Drive")).not.toBeInTheDocument();
    expect(mocks.listDrives).not.toHaveBeenCalled();
  });

  it("opens a drive, and only offers items an import can take", async () => {
    const user = userEvent.setup();
    const { onToggle } = renderTree();

    await user.click(await screen.findByRole("button", { name: "Expand Marketing" }));

    expect(await screen.findByText("Campaigns")).toBeInTheDocument();
    expect(mocks.listChildren).toHaveBeenCalledWith("acme", {
      folderId: "drive-marketing",
      driveId: "drive-marketing",
      includeFiles: true,
      showTranslations: false,
      depth: 1,
      pageToken: undefined,
    });
    expect(screen.getByRole("checkbox", { name: "assets.zip" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    await user.click(screen.getByRole("checkbox", { name: "Launch brief" }));
    expect(onToggle).toHaveBeenCalledWith({
      select: [
        expect.objectContaining({
          pathLabel: "Marketing/Launch brief",
          node: expect.objectContaining({ id: "doc-brief", driveId: "drive-marketing" }),
        }),
      ],
      unselect: [],
    });
  });

  it("sends My Drive without a drive id, with translations shown, and reads every page", async () => {
    mocks.listChildren
      .mockResolvedValueOnce({
        items: googleDriveItemsFixture.slice(0, 1),
        nextPageToken: "page-2",
        truncated: false,
      })
      .mockResolvedValueOnce({
        items: googleDriveItemsFixture.slice(1),
        nextPageToken: null,
        truncated: false,
      });
    const user = userEvent.setup();
    renderTree({ showTranslations: true });

    await user.click(await screen.findByRole("button", { name: "Expand My Drive" }));

    expect(await screen.findByText("Launch brief")).toBeInTheDocument();
    expect(mocks.listChildren).toHaveBeenLastCalledWith(
      "acme",
      expect.objectContaining({
        folderId: "root",
        driveId: undefined,
        showTranslations: true,
        pageToken: "page-2",
      }),
    );
  });

  it("says when a folder is empty", async () => {
    mocks.listChildren.mockResolvedValue({ items: [], nextPageToken: null, truncated: false });
    const user = userEvent.setup();
    renderTree();
    await user.click(await screen.findByRole("button", { name: "Expand My Drive" }));
    expect(await screen.findByText("No items")).toBeInTheDocument();
  });

  it("shows go-svc's message when drives do not load", async () => {
    mocks.listDrives.mockRejectedValue(
      new GoSvcClientError({ code: "google_drive_api_error", message: "Google Drive said no." }),
    );
    renderTree();
    expect(await screen.findByText("Google Drive said no.")).toBeInTheDocument();
  });

  it("keeps the folder closed and shows a toast when its items do not load", async () => {
    mocks.listChildren.mockRejectedValue(
      new GoSvcClientError({ code: "network_error", message: "Unable to reach go-svc" }),
    );
    const user = userEvent.setup();
    renderTree();
    await user.click(await screen.findByRole("button", { name: "Expand My Drive" }));
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Could not load Google Drive folders."),
    );
    expect(screen.getByRole("button", { name: "Expand My Drive" })).toBeInTheDocument();
  });

  it("shows only connected items, without listing drives, when given them", async () => {
    renderTree({
      connectedItems: [
        {
          folderId: "doc-brief",
          name: "Launch brief",
          pathLabel: "My Drive/Launch brief",
          driveId: null,
          isFolder: false,
        },
      ],
    });
    expect(await screen.findByText("Launch brief")).toBeInTheDocument();
    expect(mocks.listDrives).not.toHaveBeenCalled();
  });
});
