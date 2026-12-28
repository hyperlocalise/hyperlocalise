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

import { Rows } from "@/components/ui/layout/rows";

import { MemoryEntryOrigin } from "./memory-entry-origin";

const meta = {
  title: "Packages/Memories/Describing entries/Origin",
  component: MemoryEntryOrigin,
  args: { origin: "manual" },
} satisfies Meta<typeof MemoryEntryOrigin>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each has an icon and a word. An origin nobody knows shows as it is. */
export const Default: Story = {
  render: () => (
    <Rows spacing="1u">
      {["manual", "import", "file_job", "sync", "approved_job", "legacy"].map((origin) => (
        <MemoryEntryOrigin key={origin} origin={origin} />
      ))}
    </Rows>
  ),
};
