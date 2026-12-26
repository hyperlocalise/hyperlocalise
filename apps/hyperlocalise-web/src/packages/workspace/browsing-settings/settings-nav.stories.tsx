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

import { Text } from "@/components/ui/typography";

import { SettingsLayoutFrame, SettingsPageBody } from "./settings-layout";
import { SettingsNav } from "./settings-nav";

const meta = {
  title: "Packages/Workspace/Browsing settings/Menu",
  component: SettingsNav,
  args: {
    groups: [
      {
        id: "personal",
        items: [
          { id: "account", href: "account" },
          { id: "preferences", href: "preferences" },
        ],
      },
      {
        id: "workspace",
        items: [
          { id: "general", href: "general" },
          { id: "members", href: "members" },
          { id: "billing", href: "billing" },
        ],
      },
      {
        id: "developer",
        items: [
          { id: "api-keys", href: "api-keys" },
          { id: "webhooks", href: "webhooks" },
        ],
      },
    ],
    activeItem: "members",
    renderItemLink: (href, props) => <a href={`#${href}`} {...props} />,
  },
} satisfies Meta<typeof SettingsNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { current: "page" })).toHaveTextContent("Members");
  },
};

/** Beside a page, as in the app. */
export const BesideAPage: Story = {
  render: (args) => (
    <SettingsLayoutFrame nav={<SettingsNav {...args} />}>
      <SettingsPageBody width="form">
        <Text>The page that people chose.</Text>
      </SettingsPageBody>
    </SettingsLayoutFrame>
  ),
};
