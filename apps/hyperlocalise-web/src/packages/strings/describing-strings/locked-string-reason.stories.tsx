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

import { LockedStringReason } from "./locked-string-reason";

const meta = {
  title: "Packages/Strings/Describing strings/Locked String Reason",
  component: LockedStringReason,
} satisfies Meta<typeof LockedStringReason>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Someone locked the string, and we know who. */
export const LockedBySomeone: Story = {
  args: {
    segment: { isLocked: true, lockedBy: { name: "Ana Silva", at: "2026-12-03T09:00:00.000Z" } },
  },
};

/** Nobody knows who locked it, and an Unlock button stands beside the text. */
export const Locked: Story = { args: { segment: { isLocked: true }, canUnlock: true } };

/** Nobody knows who locked it, and the person can't unlock it. */
export const LockedForOthers: Story = { args: { segment: { isLocked: true } } };

export const WaitingForSourceReview: Story = { args: { segment: { sourceReviewPending: true } } };

export const OutsideTask: Story = { args: { segment: { outsideTask: true } } };
