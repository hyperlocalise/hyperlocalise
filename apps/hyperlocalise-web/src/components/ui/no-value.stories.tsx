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
import { expect, fn } from "storybook/test";

import { NoValue, ValueLoadError } from "./no-value";
import { Skeleton } from "./skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "./table";

const meta = {
  title: "UI/NoValue",
  component: NoValue,
  tags: ["autodocs"],
} satisfies Meta<typeof NoValue>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "No value" })).toBeVisible();
  },
};

/** `label` tells screen readers what is missing. */
export const Named: Story = {
  args: { label: "No due date" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "No due date" })).toBeVisible();
  },
};

/** Zero, no value, still loading and not loaded are four different things. */
export const InATable: Story = {
  render: () => (
    <Table aria-label="Projects">
      <TableHeader>
        <TableRow>
          <TableHead>Project</TableHead>
          <TableHead numeric>Open jobs</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableRowHeader>Nothing open</TableRowHeader>
          <TableCell numeric>0</TableCell>
        </TableRow>
        <TableRow>
          <TableRowHeader>Has no jobs of its own</TableRowHeader>
          <TableCell numeric>
            <NoValue />
          </TableCell>
        </TableRow>
        <TableRow>
          <TableRowHeader>Loading</TableRowHeader>
          <TableCell>
            <Skeleton height={4} width={10} />
          </TableCell>
        </TableRow>
        <TableRow>
          <TableRowHeader>Did not load</TableRowHeader>
          <TableCell numeric>
            <ValueLoadError onRetry={fn()} />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
};

/** `ValueLoadError` with its button busy, and without one. */
export const NotLoaded: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <ValueLoadError onRetry={fn()} />
      <ValueLoadError onRetry={fn()} retrying />
      <ValueLoadError />
    </div>
  ),
};
