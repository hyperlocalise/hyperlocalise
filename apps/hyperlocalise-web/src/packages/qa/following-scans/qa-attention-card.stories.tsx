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

import { QaAttentionCard } from "./qa-attention-card";

const meta = {
  title: "Packages/QA/Following scans/QA Attention Card",
  component: QaAttentionCard,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    attention: { errors: 3, projectsWithErrors: 2, failedScans: 0 },
    scope: "workspace",
    reviewLink: <a href="#qa" />,
  },
} satisfies Meta<typeof QaAttentionCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The latest scans found errors. */
export const Errors: Story = {};

/** Errors, and a scan that didn't finish. */
export const ErrorsAndFailedScan: Story = {
  args: { attention: { errors: 3, projectsWithErrors: 2, failedScans: 1 } },
};

/** Only a scan failed, so the results may be old. */
export const FailedScan: Story = {
  args: { attention: { errors: 0, projectsWithErrors: 0, failedScans: 1 }, scope: "project" },
};
