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

import { Box } from "@/components/ui/layout/box";
import { ContentEditorFailures, ContentEditorFailuresContext } from "../showing-failures/failures";

import { ContentEditorPageResult, ContentEditorStringResult } from "./result-notices";

const undo = fn();

const onString = new ContentEditorFailures();
onString.results.addPlace("title");

const onPage = new ContentEditorFailures();
onPage.results.addPlace();

const meta = {
  title: "Packages/Content editor/Showing results/Result Notices",
  component: ContentEditorStringResult,
  args: { segmentId: "title" },
} satisfies Meta<typeof ContentEditorStringResult>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Below the string, over the next one. It goes away by itself. */
export const OnString: Story = {
  beforeEach: () => onString.results.showOnString("title", { title: "Link copied" }),
  render: (args) => (
    <ContentEditorFailuresContext value={onString}>
      <Box position="relative" border="standard" padding="2u">
        Save changes
        <ContentEditorStringResult {...args} />
      </Box>
    </ContentEditorFailuresContext>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Link copied")).toBeInTheDocument();
  },
};

/** Under the toolbar. With Undo it stays until people close it. */
export const OnPage: Story = {
  beforeEach: () =>
    onPage.results.showOnPage({
      title: "Approved the source text of 12 strings",
      action: { label: "Undo", onClick: undo },
    }),
  render: () => (
    <ContentEditorFailuresContext value={onPage}>
      <ContentEditorPageResult />
    </ContentEditorFailuresContext>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Undo" })).toBeInTheDocument();
  },
};
