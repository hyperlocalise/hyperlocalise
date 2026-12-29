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

import { QaFindingsSkeleton, QaNoFindings } from "./qa-findings-skeleton";

const meta = {
  title: "Packages/QA/Reviewing findings/QA Findings Skeleton",
  component: QaFindingsSkeleton,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof QaFindingsSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** While the findings load. */
export const Loading: Story = {};

/** Nothing to list, although no filter hides anything. */
export const NoFindings: Story = {
  render: () => <QaNoFindings message="No findings." />,
};
