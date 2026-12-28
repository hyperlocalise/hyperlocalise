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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import type { VisualWorkflowTestFailure } from "@/lib/visual-workflows/editor/visual-workflow-test-data";
import type { VisualCatalogType, VisualWorkflowRfNode } from "@/lib/visual-workflows/schema/types";

import { PastSyncPicker, type PastSyncBatch } from "./past-sync-picker";
import { TestDataPanel } from "./test-data-panel";

function node(type: VisualCatalogType): VisualWorkflowRfNode {
  return {
    id: "step",
    type,
    position: { x: 0, y: 0 },
    data: { catalogType: type, config: createDefaultConfig(type), runStatus: "idle" },
  };
}

const BATCHES: PastSyncBatch[] = [
  {
    id: "sync_1",
    source: "content_sync",
    commit: "9f3c2ab41d",
    branch: "main",
    createdAt: "2026-12-20T09:30:00Z",
    fileCount: 12,
  },
  {
    id: "upload_1",
    source: null,
    commit: null,
    branch: "main",
    createdAt: "2026-12-18T14:05:00Z",
    fileCount: 1,
  },
];

const meta = {
  title: "Packages/Workflows/Testing steps",
  decorators: [
    (Story) => (
      <main className="max-w-md p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const onLoad = fn();

function PastSyncStory({ failed = false }: { failed?: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <PastSyncPicker
      open={open}
      onOpenChange={setOpen}
      hasProject
      batches={failed ? undefined : BATCHES}
      loadFailed={failed}
      onLoadBatch={async () => ({ files: ["home.json"] })}
      onLoad={onLoad}
    />
  );
}

/** Tries a trigger with the files of a sync that really happened. */
export const PastSyncs: Story = {
  render: () => <PastSyncStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: /12 files/ })[0]!);
    await waitFor(() => expect(onLoad).toHaveBeenCalledWith({ files: ["home.json"] }));
    await expect(canvas.getByRole("status")).toBeVisible();
  },
};

export const PastSyncsCouldNotLoad: Story = {
  render: () => <PastSyncStory failed />,
};

function TestDataStory({ type }: { type: VisualCatalogType }) {
  const [value, setValue] = useState<Record<string, unknown>>({});
  const [real, setReal] = useState(false);
  const [failure, setFailure] = useState<VisualWorkflowTestFailure>();
  return (
    <TestDataPanel
      node={node(type)}
      value={value}
      missing={[]}
      projects={[{ id: "web", name: "Website" }]}
      onChange={setValue}
      runsForReal={real}
      onRunsForRealChange={setReal}
      failure={failure}
      onFailureChange={setFailure}
    />
  );
}

/** What a step returns in a test, in place of doing its work. */
export const TestData: Story = {
  render: () => <TestDataStory type="action.http" />,
  play: async ({ canvas }) => {
    const clear = canvas.getByRole("button", { name: "Clear" });
    await expect(clear).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: /example/i }));
    await expect(clear).toBeEnabled();
  },
};
