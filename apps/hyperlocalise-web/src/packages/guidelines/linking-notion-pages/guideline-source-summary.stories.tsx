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

import { notionSource } from "@/packages/guidelines/editing-guidelines/guidelines.fixture";

import { GuidelineSourceSummary } from "./guideline-source-summary";

const meta = {
  title: "Packages/Guidelines/Linking notion pages/Source",
  component: GuidelineSourceSummary,
  parameters: { layout: "padded" },
  args: { source: notionSource },
} satisfies Meta<typeof GuidelineSourceSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const PageLost: Story = {
  args: { source: { ...notionSource, errorCode: "source_trashed" } },
};

export const Incomplete: Story = {
  args: { source: { ...notionSource, title: "", incomplete: true } },
};
