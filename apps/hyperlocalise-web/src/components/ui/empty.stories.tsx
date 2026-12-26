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
import { Grid } from "./layout/grid";

const meta = {
  title: "UI/Empty",
  component: Empty,
  subcomponents: { EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription, EmptyContent },
  tags: ["autodocs"],
  args: { frame: "dashed", size: "default" },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof Empty>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What is missing, why it matters, and the one thing to do next. */
export const Default: Story = {
  render: (args) => (
    <Empty {...args}>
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
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No source files yet")).toHaveAttribute(
      "data-slot",
      "empty-title",
    );
  },
};

/** When a search or a filter finds nothing, say so and offer to clear it. */
export const NoResults: Story = {
  render: () => (
    <Empty frame="outline">
      <EmptyHeader>
        <EmptyTitle>No jobs match these filters</EmptyTitle>
        <EmptyDescription>Clear the filters to see all translation jobs.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" variant="outline">
          Clear filters
        </Button>
      </EmptyContent>
    </Empty>
  ),
};

/** `frame="card"` for a message that has the whole page to itself. The actions sit side by side when there is room. */
export const CardFrame: Story = {
  render: () => (
    <Empty frame="card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileMagnifyingGlassIcon />
        </EmptyMedia>
        <EmptyTitle typographyRole="page-title">Page not found</EmptyTitle>
        <EmptyDescription>
          The page may have moved, or you may not have access to its project.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button width="full-on-mobile">Go to overview</Button>
        <Button width="full-on-mobile" variant="outline">
          Contact support
        </Button>
      </EmptyContent>
    </Empty>
  ),
};

/** `size="compact"` for panels, tables and dialogs. A sentence can be enough. */
export const Compact: Story = {
  render: () => (
    <Grid columns={{ base: 1, small: 2 }} spacing="2u">
      <Empty size="compact" frame="dashed">
        <EmptyHeader>
          <EmptyTitle>No imports yet</EmptyTitle>
          <EmptyDescription>Files you import are listed here.</EmptyDescription>
        </EmptyHeader>
      </Empty>
      <Empty size="compact" frame="dashed">
        <EmptyDescription>No changes match these filters.</EmptyDescription>
      </Empty>
    </Grid>
  ),
};
