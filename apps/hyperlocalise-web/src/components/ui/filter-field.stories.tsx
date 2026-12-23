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
import { Rows } from "./layout/rows";
import { Select, SelectContent, SelectItem, SelectValue } from "./select";

const meta = {
  title: "UI/Filter Field",
  component: FilterField,
  parameters: { layout: "padded" },
  args: { label: "Status", children: null },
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

export const Default: Story = {
  render: () => (
    <Rows spacing="2u">
      <StatusFilter label="Status" />
      <StatusFilter label="Synchronisierungsstatus der verbundenen Projekte" />
    </Rows>
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("combobox", { name: "Status" }),
    ).toBeInTheDocument();
  },
};
