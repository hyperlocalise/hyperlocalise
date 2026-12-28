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
import { expect } from "storybook/test";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";

import { SourceOutcomeBadge, SourceState } from "./source-state";
import { busyProject, unusualProject } from "./sources.fixture";

const everySource = [...busyProject.sources, ...unusualProject.sources];

const meta = {
  title: "Packages/Projects/Tracking syncs/Source State",
  component: SourceState,
  args: { source: busyProject.sources[0]! },
} satisfies Meta<typeof SourceState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Every state, as in the table. A sync that runs shows no time, and one that failed keeps it. */
export const States: Story = {
  render: () => (
    <Rows spacing="2u">
      {everySource.map((source) => (
        <SourceState key={source.id} source={source} />
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Not synced yet")).toBeVisible();
    await expect(canvas.getByText("Starts at the next push")).toBeVisible();
    await expect(canvas.getByText("Folder not found")).toBeVisible();
    await expect(canvas.getByText("Nothing synced yet")).toBeVisible();
    await expect(canvas.getByText("Partly synced")).toBeVisible();
  },
};

/** On one line, for the header of a sync's own page. */
export const Inline: Story = {
  render: () => (
    <Rows spacing="2u">
      {everySource.map((source) => (
        <SourceState key={source.id} source={source} layout="inline" />
      ))}
    </Rows>
  ),
};

/** One run in a list that shows its time already. */
export const Outcomes: Story = {
  render: () => (
    <Row spacing="2u" wrap="wrap">
      {everySource.map((source) => (
        <SourceOutcomeBadge key={source.id} outcome={source} />
      ))}
    </Row>
  ),
};
