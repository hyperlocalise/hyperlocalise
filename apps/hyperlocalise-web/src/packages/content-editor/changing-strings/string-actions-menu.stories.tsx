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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorSegmentActionsMenu } from "./string-actions-menu";

const meta = {
  title: "CAT/String actions menu",
  component: ContentEditorSegmentActionsMenu,
  args: {
    segment: {
      id: "checkout.pay",
      index: 1,
      key: "checkout.pay",
      sourceText: "Pay now",
      targetText: "Jetzt bezahlen",
      targetLocale: "de",
      status: "reviewed",
    } as ContentEditorSegment,
    segmentShareUrl: "https://example.com/strings/checkout.pay",
    onAddToIssueSheet: fn(),
    changesToggle: { shown: false, toggle: fn() },
  },
} satisfies Meta<typeof ContentEditorSegmentActionsMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    const items = await screen.findAllByRole("menuitem");
    await waitFor(() => expect(items[0]).toBeVisible());
    await expect(items).toHaveLength(3);
    await expect(args.onAddToIssueSheet).not.toHaveBeenCalled();
  },
};

/** Without anything to offer, there is no button either. */
export const NothingToOffer: Story = {
  args: { segmentShareUrl: null, onAddToIssueSheet: undefined, changesToggle: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};
