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
import { expect, fn, userEvent } from "storybook/test";

import { DEFAULT_MEMORY_IMPORT_OPTIONS } from "./memory-import-options";
import { MemoryImportOptionsFields } from "./memory-import-options-fields";

const meta = {
  title: "Packages/Memories/Importing entries/Options",
  component: MemoryImportOptionsFields,
  args: { value: DEFAULT_MEMORY_IMPORT_OPTIONS, onValueChange: fn() },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <MemoryImportOptionsFields {...args} value={value} onValueChange={setValue} />;
  },
} satisfies Meta<typeof MemoryImportOptionsFields>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const overwrite = canvas.getByRole("button", { name: "Overwrite" });
    await userEvent.click(overwrite);
    await expect(overwrite).toHaveAttribute("aria-pressed", "true");
  },
};

/** An empty memory has no entries to keep or overwrite. */
export const EmptyMemory: Story = { args: { showConflictMode: false } };
