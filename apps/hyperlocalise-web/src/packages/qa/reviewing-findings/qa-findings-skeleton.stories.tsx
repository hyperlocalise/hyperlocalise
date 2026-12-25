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
import { fn } from "storybook/test";

import { QaFindingsSkeleton, QaNoMatches } from "./qa-findings-skeleton";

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

/** The filters leave nothing to show. */
export const NoMatches: Story = {
  render: () => <QaNoMatches message="No findings match these filters." onClear={fn()} />,
};
