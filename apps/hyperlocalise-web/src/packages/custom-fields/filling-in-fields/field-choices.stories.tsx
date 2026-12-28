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
import { useState } from "react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import {
  jobFieldsFixture,
  worstCaseFieldsFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { FieldChoices } from "./field-choices";

const [client, , channels] = jobFieldsFixture;

const meta = {
  title: "Packages/Custom fields/Filling in fields/Field Choices",
  component: FieldChoices,
  tags: ["autodocs"],
  args: { field: client!, value: undefined, empty: "Choose...", showCaret: true, onChange: fn() },
  render: function ChoicesStory(args) {
    const [value, setValue] = useState(args.value);
    return (
      <FieldChoices
        {...args}
        value={value}
        onChange={(next) => {
          args.onChange(next);
          setValue(next);
        }}
      />
    );
  },
} satisfies Meta<typeof FieldChoices>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Several: Story = {
  args: { field: channels!, value: channels!.options.slice(0, 2).map((option) => option.id) },
};

export const Disabled: Story = { args: { disabled: true } };

/** 64 choices, some of them long: typing finds one, and Clear takes it back. */
export const WorstCase: Story = {
  args: { field: worstCaseFieldsFixture[0]! },
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole("button");
    await userEvent.click(field);
    const list = within(await screen.findByRole("dialog"));
    await waitFor(() => expect(list.getAllByRole("option").length).toBeGreaterThan(9));
    await userEvent.type(list.getByRole("combobox"), "office 42");
    await userEvent.click(await list.findByRole("option", { name: /Office 42/ }));
    await expect(field).toHaveTextContent("Office 42");
    await userEvent.click(field);
    await userEvent.click(await screen.findByRole("option", { name: /Clear/ }));
    await expect(args.onChange).toHaveBeenLastCalledWith(null);
    await userEvent.click(field);
  },
};
