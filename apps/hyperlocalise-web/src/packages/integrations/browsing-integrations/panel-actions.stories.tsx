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

import { Button } from "@/components/ui/button";

import { PanelActions } from "./panel-actions";

const meta = {
  title: "Packages/Integrations/Browsing integrations/Panel actions",
  component: PanelActions,
  args: {
    disconnect: <Button variant="outline">Disconnect</Button>,
    children: <Button>Save</Button>,
  },
} satisfies Meta<typeof PanelActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NotConnected: Story = { args: { disconnect: null } };

export const NothingToSave: Story = { args: { children: null } };
