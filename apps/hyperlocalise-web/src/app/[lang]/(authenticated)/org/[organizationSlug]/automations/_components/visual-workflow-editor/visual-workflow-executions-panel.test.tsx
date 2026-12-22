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

function renderPanel(api: Partial<VisualWorkflowsApi>, selectedRunId: string | null = null) {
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

    expect(await screen.findByText("Runs couldn’t be loaded.")).toBeInTheDocument();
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

    expect(await screen.findByText("This run couldn’t be loaded.")).toBeInTheDocument();
  });
});
