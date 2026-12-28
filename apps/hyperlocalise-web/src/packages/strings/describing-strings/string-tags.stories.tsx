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

import { ContentEditorSegmentTags } from "./string-tags";

const meta = {
  title: "Packages/Strings/Describing strings/String Tags",
  component: ContentEditorSegmentTags,
  args: { tags: ["checkout", "2 issues", "1 comments"] },
} satisfies Meta<typeof ContentEditorSegmentTags>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongTag: Story = {
  args: { tags: ["campaign-spring-2027-homepage-hero-banner-variant-b"], className: "w-40" },
};
