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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import type { VisualWorkflowRunRecord } from "@/lib/visual-workflows/visual-workflow-run-types";

import { WorkflowRuns } from "./workflow-runs";

function run(
  id: string,
  status: VisualWorkflowRunRecord["status"],
  createdAt: string,
): VisualWorkflowRunRecord {
  return {
    id,
    traceId: `trace_${id}`,
    parentRunId: null,
    parentNodeId: null,
    visualWorkflowId: "digest",
    organizationId: "acme",
    triggerSource: "scheduled",
    status,
    idempotencyKey: null,
    definitionVersion: 3,
    inputSnapshot: {},
    outputSummary: {},
    error: status === "failed" ? { code: "http_error", message: "The CRM didn't answer" } : null,
    startedAt: createdAt,
    completedAt: createdAt,
    createdAt,
    updatedAt: createdAt,
    nodeRuns: [
      {
        id: `${id}_request`,
        runId: id,
        organizationId: "acme",
        nodeId: "request",
        nodeType: "action.http",
        status: status === "failed" ? "failed" : "succeeded",
        inputSnapshot: { url: "https://example.test/leads" },
        outputSnapshot: {},
        error: null,
        startedAt: createdAt,
        finishedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      },
    ],
  };
}

const RUNS = [
  run("run_2", "failed", "2026-12-21T09:00:00Z"),
  run("run_1", "succeeded", "2026-12-20T09:00:00Z"),
];

const onAct = fn(async () => {});

function RunsStory({
  runs,
  loadFailed,
}: {
  runs?: VisualWorkflowRunRecord[];
  loadFailed?: boolean;
}) {
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  return (
    <WorkflowRuns
      runs={runs}
      loadFailed={loadFailed}
      onRetryLoad={() => {}}
      selectedRunId={selectedRunId}
      onSelectRun={setSelectedRunId}
      selectedRun={runs?.find((entry) => entry.id === selectedRunId)}
      onRetryLoadRun={() => {}}
      onAct={onAct}
      onUseRunAsTestData={() => 1}
    />
  );
}

const meta = {
  title: "Packages/Workflows/Following workflow runs",
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <main className="flex h-[640px] flex-col">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A failed run can be run again, after a warning about what may happen twice. */
export const Runs: Story = {
  render: () => <RunsStory runs={RUNS} />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: /scheduled/ })[0]!);
    await userEvent.click(await canvas.findByRole("button", { name: "Retry remaining actions" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Retry with possible duplicates" }),
    );
    await waitFor(() => expect(onAct).toHaveBeenCalledWith("retry"));
  },
};

export const NoRuns: Story = {
  render: () => <RunsStory runs={[]} />,
};

export const CouldNotLoad: Story = {
  render: () => <RunsStory loadFailed />,
};
