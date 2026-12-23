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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { PropertyMenu } from "./property-menu";
import { StatusIcon } from "./status-panel";

const STATUSES = [
  { value: "todo", label: "To do", icon: <StatusIcon status="waiting" size="small" /> },
  { value: "done", label: "Done", icon: <StatusIcon status="passed" size="small" /> },
  { value: "stopped", label: "Stopped", icon: <StatusIcon status="stopped" size="small" /> },
];

function StatusField({ initial }: { initial: string | null }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(initial);
  const status = STATUSES.find((option) => option.value === value);
  return (
    <PropertyMenu
      name="Status"
      value={status?.label ?? "None"}
      icon={(status ?? STATUSES[0]!).icon}
      empty={!status}
      searchPlaceholder="Change status…"
      open={open}
      onOpenChange={setOpen}
      groups={[
        {
          id: "statuses",
          options: STATUSES.map((option) => ({
            ...option,
            checked: option.value === value,
            onSelect: () => setValue(option.value),
          })),
        },
      ]}
    >
      {status?.label ?? "Set status"}
    </PropertyMenu>
  );
}

const meta = {
  title: "UI/Property Menu",
  component: StatusField,
} satisfies Meta<typeof StatusField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { args: { initial: null } };

/** With nothing typed, a number chooses its row. */
export const ChosenByNumber: Story = {
  args: { initial: "todo" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Status: To do" }));
    const search = await screen.findByRole("combobox", { name: "Change status…" });
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("2");
    await expect(await canvas.findByRole("button", { name: "Status: Done" })).toBeVisible();
  },
};
