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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { googleDriveFoldersFixture } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/google-drive.fixture";
import { createDefaultWorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";

import { WorkspaceAutomationGoogleDriveSettings } from "./workspace-automation-google-drive-settings";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  listFolders: vi.fn(),
  onForm: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { googleDrive: { listFolders: mocks.listFolders } };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

function Harness({ error }: { error?: string }) {
  const [form, setForm] = useState(createDefaultWorkspaceAutomationFormState);
  return (
    <WorkspaceAutomationGoogleDriveSettings
      organizationSlug="acme"
      form={form}
      setForm={(next) => {
        mocks.onForm(next);
        setForm(next);
      }}
      fieldErrors={error ? { googleDrive: error } : {}}
    />
  );
}

function renderSettings(error?: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <Harness error={error} />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("WorkspaceAutomationGoogleDriveSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.loading = false;
    mocks.listFolders.mockResolvedValue(googleDriveFoldersFixture);
  });

  it("waits for the session, without saying nothing is connected", () => {
    mocks.session.loading = true;
    renderSettings();
    expect(mocks.listFolders).not.toHaveBeenCalled();
    expect(screen.queryByText(/Nothing connected yet/)).not.toBeInTheDocument();
  });

  it("selects a connected folder by its saved record id", async () => {
    const user = userEvent.setup();
    renderSettings();
    const checkbox = await screen.findByRole("checkbox", { name: "Docs" });
    await user.click(checkbox);
    expect(mocks.onForm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        googleDriveFolderIds: [googleDriveFoldersFixture[0]!.id],
        googleDriveFileIds: [],
      }),
    );
    await user.click(screen.getByRole("checkbox", { name: "Docs" }));
    expect(mocks.onForm).toHaveBeenLastCalledWith(
      expect.objectContaining({ googleDriveFolderIds: [] }),
    );
  });

  it("says when nothing is connected", async () => {
    mocks.listFolders.mockResolvedValue([]);
    renderSettings();
    expect(await screen.findByText(/Nothing connected yet/)).toBeInTheDocument();
  });

  it("shows an error when folders do not load", async () => {
    mocks.listFolders.mockRejectedValue(new Error("boom"));
    renderSettings();
    expect(await screen.findByText("Could not load Google Drive folders.")).toBeInTheDocument();
  });

  it("shows the field error and saves the translated files choice", async () => {
    const user = userEvent.setup();
    renderSettings("Choose a folder.");
    expect(screen.getByText("Choose a folder.")).toBeInTheDocument();
    await user.click(
      screen.getByRole("checkbox", { name: /Include existing translation output files/ }),
    );
    expect(mocks.onForm).toHaveBeenLastCalledWith(
      expect.objectContaining({ googleDriveIncludeTranslatedFiles: true }),
    );
  });
});
