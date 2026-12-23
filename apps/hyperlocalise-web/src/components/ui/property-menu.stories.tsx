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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { PropertyMenu, PropertyPill } from "./property-menu";
import { StatusIcon } from "./status-panel";

const STATUSES = [
  { value: "todo", label: "To do", icon: <StatusIcon status="waiting" size="small" /> },
  { value: "done", label: "Done", icon: <StatusIcon status="passed" size="small" /> },
  { value: "stopped", label: "Stopped", icon: <StatusIcon status="stopped" size="small" /> },
];

const meta = {
  title: "UI/Property Menu",
  component: PropertyMenu,
  subcomponents: { PropertyPill },
  tags: ["autodocs"],
  args: {
    name: "Status",
    value: "todo",
    searchPlaceholder: "Change status…",
    loading: false,
    disabled: false,
    groups: [],
    open: false,
    onOpenChange: fn(),
  },
  argTypes: {
    value: { control: false },
    empty: { control: false },
    icon: { control: false },
    hint: { control: false },
    groups: { control: false },
    open: { control: false },
    firstNumber: { control: "inline-radio", options: [0, 1] },
    shortcut: { control: "text" },
  },
  render: function StatusField(args) {
    const [open, setOpen] = useState(false);
    const [value, setValue] = useState(args.value);
    const status = STATUSES.find((option) => option.value === value);
    return (
      <PropertyMenu
        {...args}
        value={status?.label ?? "Set status"}
        icon={(status ?? STATUSES[0]!).icon}
        empty={!status}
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
      />
    );
  },
} satisfies Meta<typeof PropertyMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The value with its icon, without a label beside it. With nothing typed, a number chooses its row. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Status: To do" }));
    const search = await screen.findByRole("combobox", { name: "Change status…" });
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("2");
    await expect(await canvas.findByRole("button", { name: "Status: Done" })).toBeVisible();
  },
};

/** While nothing is chosen, `value` says what to do and `empty` makes it grey. */
export const Empty: Story = { args: { value: "" } };

/** `hint` is a card shown on hover, for what the value leaves out. */
export const WithHint: Story = {
  args: { hint: "In this status for 3 days" },
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByRole("button", { name: "Status: To do" }));
    await waitFor(() => expect(screen.getByText("In this status for 3 days")).toBeVisible());
  },
};
