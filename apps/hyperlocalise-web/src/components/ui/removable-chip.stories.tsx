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
import { expect, fn, userEvent, within } from "storybook/test";

import { Row } from "./layout/row";
import { RemovableChip } from "./removable-chip";

const meta = {
  title: "UI/RemovableChip",
  component: RemovableChip,
  tags: ["autodocs"],
  args: {
    label: "Language",
    children: "German",
    removeLabel: "Remove Language filter",
    onRemove: fn(),
    tone: "primary",
  },
} satisfies Meta<typeof RemovableChip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A filter that is on. */
export const Filter: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Remove Language filter" }),
    );
    await expect(args.onRemove).toHaveBeenCalledOnce();
  },
};

/** A value in a setting. Someone who can't change it sees no button. */
export const SettingValue: Story = {
  render: () => (
    <Row spacing="0.75u" wrap="wrap" constrainChildren={false}>
      <RemovableChip tone="neutral" removeLabel="Remove German" onRemove={fn()}>
        German
      </RemovableChip>
      <RemovableChip tone="neutral" removeLabel="Remove Japanese" onRemove={fn()} disabled>
        Japanese
      </RemovableChip>
      <RemovableChip tone="neutral" removeLabel="Remove Arabic">
        Arabic
      </RemovableChip>
    </Row>
  ),
};

/** Chips inside a field, in the text size of the form. */
export const InsideField: Story = {
  render: () => (
    <Row spacing="0.75u" wrap="wrap" constrainChildren={false}>
      <RemovableChip tone="secondary" size="large" removeLabel="Remove Germany" onRemove={fn()}>
        Germany
      </RemovableChip>
      <RemovableChip tone="secondary" size="large" removeLabel="Remove Japan">
        Japan
      </RemovableChip>
    </Row>
  ),
};

/** A long value is cut off, and pointing at it shows the whole text. */
export const LongValue: Story = {
  args: {
    label: "Zielsprachenvarianten",
    children: "marketing/kampagnen/2026/fruehling/newsletter-betreffzeilen-lang.json",
  },
};
