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
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import { WorkspaceGoogleDriveFolderManagement } from "./workspace-google-drive-folder-management";
import {
  googleDriveFoldersFixture,
  googleDriveItemsFixture,
  googleDriveRootsFixture,
} from "./google-drive.fixture";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  listDrives: vi.fn(),
  listChildren: vi.fn(),
  listFolders: vi.fn(),
  addFolder: vi.fn(),
  deleteFolder: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    googleDrive: {
      listDrives: mocks.listDrives,
      listChildren: mocks.listChildren,
      listFolders: mocks.listFolders,
      addFolder: mocks.addFolder,
      deleteFolder: mocks.deleteFolder,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

vi.mock("sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
  },
}));

function renderManagement(viewOnly = false) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <ViewOnlyFields when={viewOnly}>
          <WorkspaceGoogleDriveFolderManagement organizationSlug="acme" />
        </ViewOnlyFields>
      </IntlProvider>
    </QueryClientProvider>,
  );
}

async function selectCampaigns(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Expand My Drive" }));
  await user.click(await screen.findByRole("checkbox", { name: "Campaigns" }));
}

describe("WorkspaceGoogleDriveFolderManagement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.loading = false;
    mocks.listDrives.mockResolvedValue(googleDriveRootsFixture);
    mocks.listChildren.mockResolvedValue({
      items: googleDriveItemsFixture,
      nextPageToken: null,
      truncated: false,
    });
    mocks.listFolders.mockResolvedValue(googleDriveFoldersFixture);
    mocks.addFolder.mockResolvedValue({ folder: null, alreadyExists: true });
    mocks.deleteFolder.mockResolvedValue(undefined);
  });

  it("does not call go-svc or show the empty state while the session loads", () => {
    mocks.session.loading = true;
    renderManagement();
    expect(mocks.listFolders).not.toHaveBeenCalled();
    expect(screen.queryByText(/Nothing connected yet/)).not.toBeInTheDocument();
  });

  it("lists connected folders with the drive each one is in", async () => {
    renderManagement();
    expect(await screen.findByText("My Drive/Docs")).toBeInTheDocument();
    expect(screen.getByText("Marketing/Landing pages")).toBeInTheDocument();
    expect(screen.getByText("Shared Drive")).toBeInTheDocument();
    expect(mocks.listFolders).toHaveBeenCalledWith("acme", expect.anything());
  });

  it("says when nothing is connected", async () => {
    mocks.listFolders.mockResolvedValue([]);
    renderManagement();
    expect(await screen.findByText(/Nothing connected yet/)).toBeInTheDocument();
  });

  it("shows an error rather than the empty state when folders do not load", async () => {
    mocks.listFolders.mockRejectedValue(new Error("boom"));
    renderManagement();
    expect(await screen.findByText("Couldn't load Google Drive folders.")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing connected yet/)).not.toBeInTheDocument();
  });

  it("adds the selected folder, then clears the selection and reloads", async () => {
    const user = userEvent.setup();
    renderManagement();
    expect(screen.getByRole("button", { name: "Add folders" })).toBeDisabled();
    await selectCampaigns(user);
    await user.click(screen.getByRole("button", { name: "Add folders" }));

    await waitFor(() =>
      expect(mocks.addFolder).toHaveBeenCalledWith("acme", {
        folderId: "folder-campaigns",
        name: "Campaigns",
        pathLabel: "My Drive/Campaigns",
        driveId: null,
      }),
    );
    await waitFor(() => expect(mocks.listFolders).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: "Add folders" })).toBeDisabled();
  });

  it("shows go-svc's message, keeps the selection and reloads when adding fails", async () => {
    mocks.addFolder.mockRejectedValue(
      new GoSvcClientError({
        code: "google_drive_folder_not_found",
        message: "That Google Drive folder was not found.",
      }),
    );
    const user = userEvent.setup();
    renderManagement();
    await selectCampaigns(user);
    await user.click(screen.getByRole("button", { name: "Add folders" }));

    expect(await screen.findByText("That Google Drive folder was not found.")).toBeVisible();
    await waitFor(() => expect(mocks.listFolders).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add folders" })).toBeEnabled());
  });

  it("carries on after an item fails and keeps only that one selected", async () => {
    mocks.addFolder.mockRejectedValueOnce(
      new GoSvcClientError({ code: "forbidden", message: "Insufficient permissions." }),
    );
    const user = userEvent.setup();
    renderManagement();
    await selectCampaigns(user);
    await user.click(screen.getByRole("checkbox", { name: "Launch brief" }));
    await user.click(screen.getByRole("button", { name: "Add folders" }));

    expect(
      await screen.findByText("Added 1 of 2 items. The rest are still selected."),
    ).toBeVisible();
    expect(screen.getByText("Insufficient permissions.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(mocks.addFolder).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("checkbox", { name: "Campaigns" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Launch brief" })).not.toBeChecked();
  });

  it("removes a folder", async () => {
    const user = userEvent.setup();
    renderManagement();
    await screen.findByText("My Drive/Docs");
    await user.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    await waitFor(() =>
      expect(mocks.deleteFolder).toHaveBeenCalledWith("acme", googleDriveFoldersFixture[0]!.id),
    );
    await waitFor(() => expect(mocks.listFolders).toHaveBeenCalledTimes(2));
  });

  it("says why a folder was not removed", async () => {
    mocks.deleteFolder.mockRejectedValue(
      new GoSvcClientError({ code: "forbidden", message: "Insufficient permissions" }),
    );
    const user = userEvent.setup();
    renderManagement();
    await screen.findByText("My Drive/Docs");
    await user.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Insufficient permissions"),
    );
  });

  it("lists only what is connected to people who can't change it", async () => {
    renderManagement(true);
    expect(await screen.findByText("My Drive/Docs")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(mocks.listDrives).not.toHaveBeenCalled();
  });

  it("doesn't tell people who can't change it to add folders", async () => {
    mocks.listFolders.mockResolvedValue([]);
    renderManagement(true);
    expect(await screen.findByText("No folders or files are connected.")).toBeInTheDocument();
  });
});
