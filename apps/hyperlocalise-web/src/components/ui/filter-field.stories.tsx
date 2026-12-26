"use client";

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
import { expect, within } from "storybook/test";

import { FilterField, FilterSelectTrigger } from "./filter-field";
import { Select, SelectContent, SelectItem, SelectValue } from "./select";

const meta = {
  title: "UI/Filter Field",
  component: FilterField,
  tags: ["autodocs"],
  args: { label: "Status", children: null },
  argTypes: {
    label: { control: "text" },
    children: { control: false },
    renderControl: { control: false },
    controlId: { control: false },
    labelId: { control: false },
  },
} satisfies Meta<typeof FilterField>;

export default meta;
type Story = StoryObj<typeof meta>;

function StatusFilter({ label }: { label: string }) {
  return (
    <FilterField
      label={label}
      renderControl={(controlProps) => (
        <Select defaultValue="active">
          <FilterSelectTrigger {...controlProps}>
            <SelectValue>Active</SelectValue>
          </FilterSelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
      )}
    />
  );
}

/** Pass the props that `renderControl` gets on to the control, so the label names it. */
export const Default: Story = {
  render: ({ label }) => <StatusFilter label={label} />,
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("combobox", { name: "Status" }),
    ).toBeInTheDocument();
  },
};

/** A long name wraps above its control instead of widening the filter. */
export const LongLabel: Story = {
  render: () => <StatusFilter label="Synchronisierungsstatus der verbundenen Projekte" />,
};
