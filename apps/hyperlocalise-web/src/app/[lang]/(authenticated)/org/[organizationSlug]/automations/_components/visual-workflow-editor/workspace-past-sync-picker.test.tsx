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
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import type { VisualWorkflowRfNode } from "@/lib/visual-workflows/schema/types";

import { WorkspacePastSyncPicker } from "./workspace-past-sync-picker";
import { WorkspaceTestDataPanel } from "./workspace-test-data-panel";

const apiMocks = vi.hoisted(() => ({ listBatches: vi.fn(), triggerData: vi.fn() }));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "visual-workflow-batches": {
            $get: (...args: unknown[]) => apiMocks.listBatches(...args),
            ":batchId": {
              "trigger-data": { $get: (...args: unknown[]) => apiMocks.triggerData(...args) },
            },
          },
        },
      },
    },
  },
}));

const BATCHES = [
  {
    id: "run_1",
    source: "content_sync",
    commit: "4f2a9c1d8e7b6a5f",
    branch: "main",
    createdAt: "2026-12-01T10:30:00.000Z",
    fileCount: 20,
  },
  {
    id: "version_2",
    source: "files_page",
    commit: null,
    branch: "main",
    createdAt: "2026-11-30T08:00:00.000Z",
    fileCount: 1,
  },
];

const TRIGGER_DATA = {
  projectId: "proj_web",
  batch: { id: "run_1", source: "content_sync", commit: "4f2a9c1d8e7b6a5f", branch: "main" },
  files: [{ sourceFileId: "f1", path: "a.json", name: "a.json" }],
  count: 1,
};

function wrap(children: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}} timeZone="UTC">
        {children}
      </IntlProvider>
    </QueryClientProvider>
  );
}

describe("WorkspacePastSyncPicker", () => {
  beforeEach(() => {
    apiMocks.listBatches.mockReset();
    apiMocks.triggerData.mockReset();
    apiMocks.listBatches.mockResolvedValue({
      status: 200,
      json: async () => ({ batches: BATCHES }),
    });
    apiMocks.triggerData.mockResolvedValue({
      status: 200,
      json: async () => ({ triggerData: TRIGGER_DATA }),
    });
  });

  it("lists recent syncs and uploads and loads the one picked as test data", async () => {
    const onLoad = vi.fn();
    const user = userEvent.setup();
    render(
      wrap(
        <WorkspacePastSyncPicker
          organizationSlug="acme"
          projectId="proj_web"
          visualWorkflowId="6f1f0a52-5e63-4d0b-9d0a-3d0c6b1b2a11"
          onLoad={onLoad}
        />,
      ),
    );
    expect(apiMocks.listBatches).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Try with a past sync" }));

    const sync = await screen.findByRole("button", { name: /^Use Repository sync, 20 files/ });
    expect(apiMocks.listBatches).toHaveBeenCalledWith(
      { param: { organizationSlug: "acme" }, query: { projectId: "proj_web" } },
      expect.anything(),
    );
    // Source, branch, short commit, file count and when.
    expect(within(sync).getByText("Repository sync")).toBeInTheDocument();
    expect(within(sync).getByText("main")).toBeInTheDocument();
    expect(within(sync).getByText("4f2a9c1")).toBeInTheDocument();
    expect(within(sync).getByText(/20 files · Dec 1, 2026, 10:30 AM/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Use Upload on the Files page, 1 file,/ }),
    ).toBeInTheDocument();

    await user.click(sync);

    expect(apiMocks.triggerData).toHaveBeenCalledWith({
      param: { organizationSlug: "acme", batchId: "run_1" },
      query: { projectId: "proj_web", workflowId: "6f1f0a52-5e63-4d0b-9d0a-3d0c6b1b2a11" },
    });
    expect(onLoad).toHaveBeenCalledWith(TRIGGER_DATA);
    expect(
      await screen.findByText("Test data now holds 1 file from that sync or upload."),
    ).toBeInTheDocument();
  });

  it("asks for a project before listing anything", async () => {
    const user = userEvent.setup();
    render(wrap(<WorkspacePastSyncPicker organizationSlug="acme" onLoad={vi.fn()} />));

    await user.click(screen.getByRole("button", { name: "Try with a past sync" }));

    expect(screen.getByText(/Choose a project first/)).toBeInTheDocument();
    expect(apiMocks.listBatches).not.toHaveBeenCalled();
  });

  it("says so when the list or the files cannot be loaded", async () => {
    apiMocks.triggerData.mockResolvedValue({ status: 404, json: async () => ({}) });
    const onLoad = vi.fn();
    const user = userEvent.setup();
    render(
      wrap(
        <WorkspacePastSyncPicker organizationSlug="acme" projectId="proj_web" onLoad={onLoad} />,
      ),
    );

    await user.click(screen.getByRole("button", { name: "Try with a past sync" }));
    await user.click(await screen.findByRole("button", { name: /^Use Repository sync/ }));

    expect(
      await screen.findByText("Couldn't load the files of that sync or upload. Try again."),
    ).toBeInTheDocument();
    expect(onLoad).not.toHaveBeenCalled();
  });

  it("says a project has no syncs or uploads yet", async () => {
    apiMocks.listBatches.mockResolvedValue({ status: 200, json: async () => ({ batches: [] }) });
    const user = userEvent.setup();
    render(
      wrap(
        <WorkspacePastSyncPicker organizationSlug="acme" projectId="proj_web" onLoad={vi.fn()} />,
      ),
    );

    await user.click(screen.getByRole("button", { name: "Try with a past sync" }));

    expect(
      await screen.findByText("This project has no syncs or uploads yet."),
    ).toBeInTheDocument();
  });
});

describe("WorkspaceTestDataPanel past syncs", () => {
  beforeEach(() => {
    apiMocks.listBatches.mockReset();
    apiMocks.triggerData.mockReset();
    apiMocks.listBatches.mockResolvedValue({
      status: 200,
      json: async () => ({ batches: BATCHES }),
    });
    apiMocks.triggerData.mockResolvedValue({
      status: 200,
      json: async () => ({ triggerData: TRIGGER_DATA }),
    });
  });

  function triggerNode(type: "trigger.source_upload" | "trigger.manual"): VisualWorkflowRfNode {
    return {
      id: "trigger",
      type,
      position: { x: 0, y: 0 },
      data: {
        catalogType: type,
        config:
          type === "trigger.source_upload"
            ? { kind: "trigger.source_upload", projectId: "proj_web" }
            : createDefaultConfig(type),
        runStatus: "idle",
      },
    };
  }

  it("offers a Source upload trigger a past sync and makes its files the test data", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      wrap(
        <WorkspaceTestDataPanel
          node={triggerNode("trigger.source_upload")}
          value={{}}
          missing={[]}
          projects={[]}
          onChange={onChange}
          organizationSlug="acme"
        />,
      ),
    );

    await user.click(screen.getByRole("button", { name: "Try with a past sync" }));
    await user.click(await screen.findByRole("button", { name: /^Use Repository sync/ }));

    expect(onChange).toHaveBeenCalledWith(TRIGGER_DATA);
    expect(apiMocks.triggerData).toHaveBeenCalledWith({
      param: { organizationSlug: "acme", batchId: "run_1" },
      query: { projectId: "proj_web" },
    });
  });

  it("offers it to no other trigger", () => {
    render(
      wrap(
        <WorkspaceTestDataPanel
          node={triggerNode("trigger.manual")}
          value={{}}
          missing={[]}
          projects={[]}
          onChange={vi.fn()}
          organizationSlug="acme"
        />,
      ),
    );

    expect(screen.queryByRole("button", { name: "Try with a past sync" })).toBeNull();
  });
});
