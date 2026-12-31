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
import { useEffect, useState } from "react";
import { expect, waitFor } from "storybook/test";

import { Button } from "./button";
import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { OperationProgress, OperationSlowHint } from "./operation-progress";

const meta = {
  title: "UI/OperationProgress",
  component: OperationProgress,
  subcomponents: { OperationSlowHint },
  tags: ["autodocs"],
  args: { label: "Deleting screenshots", layout: "block" },
  argTypes: { label: { control: "text" }, slowHint: { control: "text" } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof OperationProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each item or batch reports back, so the count and the bar are real. */
export const Default: Story = {
  args: { completed: 12, total: 50, onStop: () => undefined },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("progressbar", { name: "Deleting screenshots" }),
    ).toHaveAttribute("aria-valuenow", "24");
    await waitFor(() => expect(canvas.getByText("12 of 50")).toBeVisible());
    await expect(canvas.getByRole("button", { name: "Stop" })).toBeEnabled();
  },
};

/** An upload reports the bytes sent. */
export const Bytes: Story = {
  args: { label: "Uploading 3 files", completed: 7_864_320, total: 11_534_336, unit: "bytes" },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText("7.5 MB of 11 MB · 68%")).toBeVisible(),
    );
  },
};

/** `failed` counts what went wrong while the rest goes on. */
export const SomeFailed: Story = {
  args: { completed: 41, total: 50, failed: 2, onStop: () => undefined },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("2 failed")).toBeVisible());
  },
};

/** `isStopping` after someone presses Stop, until the last item ends. */
export const Stopping: Story = {
  args: { completed: 30, total: 50, onStop: () => undefined, isStopping: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Stopping…" })).toBeDisabled();
  },
};

/** One request for every item. The size goes in the label; there is no bar to invent. */
export const OneRequest: Story = {
  args: { label: "Updating 40 jobs" },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("progressbar")).toBeNull();
  },
};

/** Batches report back, but nothing knows how many are left. */
export const CountWithoutTotal: Story = {
  args: { label: "Approving entries", completed: 4000 },
};

/** Wait ten seconds for the second line. */
export const SlowOperation: Story = {
  args: {
    label: "Working out what would change…",
    slowHint: "Still comparing. A large glossary can take a few minutes.",
  },
};

/** `layout="inline"` fits the row of a toolbar. */
export const InToolbar: Story = {
  args: { layout: "inline", label: "Ignoring QA issues", completed: 300, total: 840, failed: 100 },
  render: (args) => (
    <Box border="standard" borderRadius="medium" background="surface" padding="1u">
      <Row spacing="1u" wrap="wrap" alignY="center">
        <OperationProgress {...args} />
        <Row spacing="1u" width="auto" pushToEnd>
          <Button size="sm" variant="outline" disabled>
            Ignore selected
          </Button>
        </Row>
      </Row>
    </Box>
  ),
};

function RunningProgress() {
  const [completed, setCompleted] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setCompleted((count) => (count >= 50 ? 0 : count + 1)), 150);
    return () => clearInterval(timer);
  }, []);
  return <OperationProgress label="Deleting screenshots" completed={completed} total={50} />;
}

/** How it looks as it counts. */
export const Running: Story = {
  render: () => <RunningProgress />,
};
