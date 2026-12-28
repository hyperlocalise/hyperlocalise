// @vitest-environment happy-dom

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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { VisualWorkflowsApi } from "../visual-workflows-api";
import { VisualWorkflowExecutionsPanel } from "./visual-workflow-executions-panel";

function renderPanel(
  api: Partial<VisualWorkflowsApi>,
  selectedRunId: string | null = null,
  onUseRunAsTestData?: () => number,
) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en">
        <VisualWorkflowExecutionsPanel
          organizationSlug="acme"
          visualWorkflowId="workflow_1"
          visualWorkflowsApi={api as VisualWorkflowsApi}
          selectedRunId={selectedRunId}
          onSelectRun={vi.fn()}
          onUseRunAsTestData={onUseRunAsTestData}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("VisualWorkflowExecutionsPanel", () => {
  it("doesn’t call a list of runs that failed to load empty", async () => {
    const listVisualWorkflowRuns = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue([]);
    renderPanel({ listVisualWorkflowRuns });

    expect(await screen.findByText("Couldn't load runs.")).toBeInTheDocument();
    expect(screen.queryByText(/No runs yet/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No runs yet/)).toBeInTheDocument();
  });

  it("says when the selected run failed to load", async () => {
    renderPanel(
      {
        listVisualWorkflowRuns: vi.fn().mockResolvedValue([]),
        getVisualWorkflowRun: vi.fn().mockRejectedValue(new Error("offline")),
      },
      "run_1",
    );

    expect(await screen.findByText("Couldn't load this run.")).toBeInTheDocument();
  });

  it("says beside the button how many steps got a run's values, or that none did", async () => {
    const run = {
      id: "run_1",
      status: "succeeded",
      triggerSource: "manual",
      mode: "test",
      definitionVersion: 1,
      createdAt: "2026-12-24T02:00:00.000Z",
      updatedAt: "2026-12-24T02:01:00.000Z",
      inputSnapshot: {},
      outputSummary: {},
      error: null,
      nodeRuns: [{ id: "node_run_1", nodeId: "http", status: "succeeded" }],
    } as never;
    const onUseRunAsTestData = vi.fn().mockReturnValueOnce(2).mockReturnValueOnce(0);
    renderPanel(
      {
        listVisualWorkflowRuns: vi.fn().mockResolvedValue([run]),
        getVisualWorkflowRun: vi.fn().mockResolvedValue(run),
      },
      "run_1",
      onUseRunAsTestData,
    );

    const button = await screen.findByRole("button", { name: "Use as test data" });
    await userEvent.click(button);
    expect(await screen.findByText("Copied to 2 steps")).toBeInTheDocument();

    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't use this run as test data",
    );
  });
});
