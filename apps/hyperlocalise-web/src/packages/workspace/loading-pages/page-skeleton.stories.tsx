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

import { SettingsLayoutFrame } from "@/packages/workspace/browsing-settings/settings-layout";

import { ListPageSkeleton, SettingsMenuSkeleton, SettingsPageSkeleton } from "./page-skeleton";

const meta = {
  title: "Packages/Workspace/Loading pages/Page skeleton",
  component: ListPageSkeleton,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
} satisfies Meta<typeof ListPageSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const List: Story = {};

export const Settings: Story = { render: () => <SettingsPageSkeleton /> };

/** Opening Settings from another page: its menu is not there yet either. */
export const SettingsWithMenu: Story = {
  render: () => (
    <div className="flex h-dvh flex-col">
      <SettingsLayoutFrame nav={<SettingsMenuSkeleton />}>
        <SettingsPageSkeleton />
      </SettingsLayoutFrame>
    </div>
  ),
};
