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

import {
  ContentEditorSegmentDiscardDialog,
  ContentEditorSegmentSplitDialog,
} from "./content-editor-segment-edits";

const RS = String.fromCharCode(0x1e);
const US = String.fromCharCode(0x1f);
const bold = (index: number) => `${RS}HLOXPH_6F30_${index}${US}`;
const joinPoint = (index: number) => `${RS}HLJNPH_0_${index}${US}`;

const meta = {
  title: "CAT/Segment Split and Join",
  component: ContentEditorSegmentSplitDialog,
  args: {
    sourceText: `Our ${bold(1)}spring collection${bold(2)} arrives in stores on Monday. Order online to get free delivery anywhere in the country.`,
    isPending: false,
    onCancel: fn(),
    onSplit: fn(),
  },
} satisfies Meta<typeof ContentEditorSegmentSplitDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SplitAtAWord: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    const points = await body.findByRole("listbox", { name: "Where to split" });
    await userEvent.click(body.getByText("Order", { exact: false }));
    await userEvent.click(body.getByRole("button", { name: "Split" }));
    await expect(args.onSplit).toHaveBeenCalledWith(args.sourceText.indexOf("Order"));
    await expect(points).toBeInTheDocument();
  },
};

export const SplitAJoinedSegment: Story = {
  args: {
    sourceText: `Spring collection${joinPoint(1)}Arrives in stores on Monday.${joinPoint(2)}Order online for free delivery.`,
  },
};

export const DiscardWork: StoryObj<typeof ContentEditorSegmentDiscardDialog> = {
  render: () => (
    <ContentEditorSegmentDiscardDialog
      discards={{ translatedLocales: ["fr-FR", "de-DE", "ja-JP"], commentCount: 2 }}
      isPending={false}
      onCancel={fn()}
      onConfirm={fn()}
    />
  ),
};
