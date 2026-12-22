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
import { SAMPLE_GUIDELINE_DOCUMENTS } from "@/lib/sample-workspace/sample-workspace-content";

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  remove: vi.fn(),
  listDocuments: vi.fn(),
  deleteDocument: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "sample-workspace": { $get: mocks.status, $delete: mocks.remove },
        },
      },
    },
  },
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      guidelines: { listDocuments: mocks.listDocuments, deleteDocument: mocks.deleteDocument },
    },
  }),
}));
vi.mock("@/components/app-shell/org-nav-link", () => ({
  OrgNavLink: ({ href }: { href: string }) => <a href={href}>project</a>,
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

import { SampleWorkspaceSection } from "./sample-workspace-section";

const samples = SAMPLE_GUIDELINE_DOCUMENTS.map(({ filename, title }, index) => ({
  id: `sample-${index}`,
  filename,
  title,
}));

async function confirmRemoval() {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <SampleWorkspaceSection organizationSlug="acme" />
      </IntlProvider>
    </QueryClientProvider>,
  );
  await user.click(await screen.findByRole("button", { name: "Remove sample data" }));
  const dialog = await screen.findByRole("alertdialog");
  await user.click(within(dialog).getByRole("button", { name: "Remove" }));
}

describe("SampleWorkspaceSection removal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.status.mockImplementation(async () =>
      Response.json({
        sampleWorkspace: { loaded: true, projects: [{ id: "project_1", name: "Sample" }] },
      }),
    );
    mocks.remove.mockImplementation(async () => new Response(null, { status: 204 }));
    mocks.listDocuments.mockResolvedValue(samples);
    mocks.deleteDocument.mockResolvedValue(undefined);
  });

  it("keeps a person's own guideline that has a sample's file name", async () => {
    const { filename } = samples[0]!;
    mocks.listDocuments.mockResolvedValue([{ id: "own", filename, title: filename }, ...samples]);

    await confirmRemoval();

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith("Sample data removed"));
    expect(mocks.deleteDocument.mock.calls).toEqual(samples.map(({ id }) => ["acme", id]));
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });

  it("keeps the sample projects when a sample guideline cannot be deleted", async () => {
    mocks.deleteDocument.mockRejectedValue(
      new GoSvcClientError({
        code: "internal_error",
        message: "Internal server error",
        status: 500,
      }),
    );

    await confirmRemoval();

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Couldn't remove sample data"),
    );
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("removes the rest on a plan without guidelines", async () => {
    mocks.listDocuments.mockRejectedValue(
      new GoSvcClientError({
        code: "feature_unavailable",
        message: "Guidelines are not enabled for this organization",
        status: 403,
      }),
    );

    await confirmRemoval();

    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Sample data removed");
  });
});
