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
import { CheckIcon, GitBranchIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { Badge } from "./badge";
import { Button } from "./button";
import { DropdownMenuItem } from "./dropdown-menu";
import { FailureNotice } from "./failure-notice";
import { RowMenuButton } from "./row-menu";
import { TreeList, TreeListItem, TreeListSkeleton } from "./tree-list";

const meta = {
  title: "UI/Tree list",
  component: TreeList,
  subcomponents: { TreeListItem },
  tags: ["autodocs"],
  args: { label: "Branches", children: null },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof TreeList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each thing hangs on the one it was made from. A finished one has a dashed line. */
export const Default: Story = {
  render: (args) => (
    <TreeList {...args}>
      <TreeListItem
        icon={<GitBranchIcon />}
        tone="main"
        name="main"
        mark={<Badge variant="outline">Default</Badge>}
        facts={["48 files", "2,316 strings"]}
      >
        <TreeListItem
          icon={<GitBranchIcon />}
          name={<a href="#ios">iOS 8.4</a>}
          secondName="release/ios-8.4"
          facts={["48 files", "Synced Dec 19"]}
          actions={
            <Button type="button" size="sm" variant="outline">
              Merge
            </Button>
          }
          menuButton={<RowMenuButton />}
          rowMenu={{
            label: "Actions for iOS 8.4",
            items: <DropdownMenuItem>Copy name</DropdownMenuItem>,
          }}
        >
          <TreeListItem icon={<GitBranchIcon />} name="Apple Pay" facts={["49 files"]} />
        </TreeListItem>
        <TreeListItem icon={<CheckIcon />} tone="done" name="Black Friday" facts={["Merged"]} />
      </TreeListItem>
    </TreeList>
  ),
  play: async ({ canvas }) => {
    const ios = canvas.getByRole("link", { name: "iOS 8.4" }).closest("li")!;
    await expect(within(ios).getAllByRole("listitem")).toHaveLength(1);
  },
};

/** `faint` ones are only there to show where a search result came from. */
export const Found: Story = {
  render: (args) => (
    <TreeList {...args}>
      <TreeListItem icon={<GitBranchIcon />} tone="main" name="main" faint>
        <TreeListItem icon={<GitBranchIcon />} name="Apple Pay" facts={["49 files"]} />
      </TreeListItem>
    </TreeList>
  ),
};

/** What went wrong shows under its row, and the lines go on past it. */
export const Failed: Story = {
  render: (args) => (
    <TreeList {...args}>
      <TreeListItem
        icon={<GitBranchIcon />}
        tone="main"
        name="main"
        facts={["48 files"]}
        failure={<FailureNotice title="Couldn't change the protection" reason="Try again." />}
      >
        <TreeListItem icon={<GitBranchIcon />} name="Apple Pay" facts={["49 files"]} />
      </TreeListItem>
    </TreeList>
  ),
};

export const Loading: Story = { render: () => <TreeListSkeleton rows={4} /> };
