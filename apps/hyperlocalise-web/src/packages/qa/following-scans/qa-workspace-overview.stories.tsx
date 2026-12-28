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

import { qaWorkspaceReports } from "./qa-reports.fixture";
import { QaWorkspaceOverview } from "./qa-workspace-overview";
import { summarizeWorkspaceQa } from "./qa-workspace-summary";

const meta = {
  title: "Packages/QA/Following scans/QA Workspace Overview",
  component: QaWorkspaceOverview,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    summary: summarizeWorkspaceQa(qaWorkspaceReports),
    isLoading: false,
    backdrop: null,
  },
} satisfies Meta<typeof QaWorkspaceOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The latest scan of every project together. */
export const Default: Story = {};

export const Loading: Story = { args: { isLoading: true } };
