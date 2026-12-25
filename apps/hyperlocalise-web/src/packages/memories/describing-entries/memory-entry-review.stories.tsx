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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Row } from "@/components/ui/layout/row";

import { MEMORY_ENTRY_REVIEW_STATUSES, type MemoryEntryReviewStatus } from "./memory-entry";
import { MemoryEntryReviewBadge, MemoryEntryReviewField } from "./memory-entry-review";

const meta = {
  title: "Packages/Memories/Describing entries/Review",
  component: MemoryEntryReviewBadge,
  args: { status: "approved" },
} satisfies Meta<typeof MemoryEntryReviewBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Badges: Story = {
  render: () => (
    <Row spacing="1u" width="auto">
      {MEMORY_ENTRY_REVIEW_STATUSES.map((status) => (
        <MemoryEntryReviewBadge key={status} status={status} />
      ))}
    </Row>
  ),
};

function ReviewField() {
  const [status, setStatus] = useState<MemoryEntryReviewStatus>("approved");
  return (
    <MemoryEntryReviewField
      value={status}
      options={["pending", "approved", "rejected"]}
      savedStatus="approved"
      onValueChange={setStatus}
    />
  );
}

/** Says what saving the entry in that state does. */
export const Field: Story = {
  render: () => <ReviewField />,
  play: async ({ canvas, userEvent }) => {
    const draft = canvas.getByRole("radio", { name: "Draft" });
    const before = canvas.getByRole("radiogroup").getAttribute("aria-describedby");
    const effect = document.getElementById(before!)?.textContent;
    await userEvent.click(draft);
    await expect(draft).toBeChecked();
    await expect(document.getElementById(before!)?.textContent).not.toBe(effect);
  },
};
