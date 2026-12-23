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
import { FileMagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Button } from "./button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./empty";

const meta = {
  title: "UI/Empty",
  component: Empty,
} satisfies Meta<typeof Empty>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="grid max-w-5xl gap-4 p-6 md:grid-cols-2">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileMagnifyingGlassIcon />
          </EmptyMedia>
          <EmptyTitle>No source files yet</EmptyTitle>
          <EmptyDescription>
            Connect a provider or upload files to start reviewing strings.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button>Upload file</Button>
        </EmptyContent>
      </Empty>
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="default">
            <FileMagnifyingGlassIcon />
          </EmptyMedia>
          <EmptyTitle>No jobs match these filters</EmptyTitle>
          <EmptyDescription>Clear the filters to see all translation jobs.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No source files yet")).toHaveAttribute(
      "data-slot",
      "empty-title",
    );
  },
};

export const FramesAndSizes: Story = {
  render: () => (
    <div className="grid max-w-5xl gap-4 p-6 md:grid-cols-2">
      {(["default", "compact"] as const).map((size) =>
        (["dashed", "outline"] as const).map((frame) => (
          <Empty key={`${size}-${frame}`} size={size} frame={frame}>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileMagnifyingGlassIcon />
              </EmptyMedia>
              <EmptyTitle>No imports yet</EmptyTitle>
              <EmptyDescription>Files you import are listed here.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" variant="outline">
                Import a file
              </Button>
            </EmptyContent>
          </Empty>
        )),
      )}
      <Empty size="compact" frame="dashed">
        <EmptyDescription>No changes match these filters.</EmptyDescription>
      </Empty>
    </div>
  ),
};
