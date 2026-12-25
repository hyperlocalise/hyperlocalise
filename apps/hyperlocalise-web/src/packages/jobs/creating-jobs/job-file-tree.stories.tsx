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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";

import { JobFileTree } from "./job-file-tree";

const files = [
  { id: "home", label: "marketing/home.json" },
  { id: "pricing", label: "marketing/pricing.json" },
  { id: "spring", label: "marketing/campaigns/spring-sale-in-stores-and-online.json" },
  { id: "checkout", label: "app/checkout.json" },
  { id: "readme", label: "README.md" },
];

/** Keeps the picked files, as the dialog does. */
function JobFileTreeDemo(props: ComponentProps<typeof JobFileTree>) {
  const [selectedIds, setSelectedIds] = useState(props.selectedIds);
  return (
    <JobFileTree
      {...props}
      selectedIds={selectedIds}
      onSelectedIdsChange={(ids) => {
        setSelectedIds(ids);
        props.onSelectedIdsChange(ids);
      }}
    />
  );
}

const meta = {
  title: "Packages/Jobs/Creating jobs/Job File Tree",
  component: JobFileTree,
  tags: ["autodocs"],
  argTypes: { fileMeta: { control: false } },
  args: {
    files,
    selectedIds: ["home"],
    onSelectedIdsChange: fn(),
    onRetry: fn(),
    fileMeta: new Map([
      ["home", { strings: 128, inOpenJob: false }],
      ["pricing", { strings: 42, inOpenJob: true }],
      ["spring", { strings: 1_204, inOpenJob: false }],
      ["checkout", { strings: 0, inOpenJob: false }],
      ["readme", { strings: null, inOpenJob: false }],
    ]),
  },
  render: (args) => <JobFileTreeDemo {...args} />,
} satisfies Meta<typeof JobFileTree>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each file shows its number of strings, and whether an open job already has it. */
export const Default: Story = {};

/** A folder's checkbox picks every file in it. */
export const PickAFolder: Story = {
  args: { selectedIds: [] },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: /marketing$/ }));
    await expect(args.onSelectedIdsChange).toHaveBeenLastCalledWith(["home", "pricing", "spring"]);
    await expect(canvas.getByRole("checkbox", { name: "marketing/home.json" })).toBeChecked();
  },
};

/** The first time, while the files load. */
export const Loading: Story = { args: { files: [], isLoading: true } };

/** The reason, with a button to try again. */
export const CouldNotLoad: Story = {
  args: { files: [], loadError: "The server didn't answer in time." },
};

/** A project without files that can go in a job. */
export const NoFiles: Story = { args: { files: [], selectedIds: [] } };
