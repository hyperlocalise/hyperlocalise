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

import { AutomationPageSkeleton } from "./automation-page-skeleton";

const meta = {
  title: "Packages/Automations/Setting up automations/Page skeleton",
  component: AutomationPageSkeleton,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
} satisfies Meta<typeof AutomationPageSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
