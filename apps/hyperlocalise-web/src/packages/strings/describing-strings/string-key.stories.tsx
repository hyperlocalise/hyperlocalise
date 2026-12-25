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

import { ContentEditorSegmentKeyMeta } from "./string-key";

const meta = {
  title: "Packages/Strings/Describing strings/String Key",
  component: ContentEditorSegmentKeyMeta,
  args: { segmentKey: "checkout.summary.total", sourcePath: "locales/en/checkout.json" },
} satisfies Meta<typeof ContentEditorSegmentKeyMeta>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TwoLines: Story = {};

export const OneLine: Story = { args: { inline: true } };

/** The end of the key stays readable, because keys often differ only there. */
export const LongKey: Story = {
  args: {
    inline: true,
    className: "w-60",
    segmentKey: "marketing.landing.pricing.enterprise.table.row.description",
  },
};
