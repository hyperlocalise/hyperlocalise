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
import { fn } from "storybook/test";

import {
  customFieldValuesFixture,
  jobFieldsFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { FieldControl } from "./field-control";

const [client, order, channels, budget, launch, brief, legal] = jobFieldsFixture;

const meta = {
  title: "Packages/Custom fields/Filling in fields/Field Control",
  component: FieldControl,
  tags: ["autodocs"],
  args: { field: client!, value: customFieldValuesFixture[client!.id], onChange: fn() },
  render: function ControlStory(args) {
    const [value, setValue] = useState(args.value);
    return <FieldControl {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof FieldControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneChoice: Story = {};

/** Managers can add a choice that is missing. */
export const WithNewChoices: Story = { args: { onAddOption: fn() } };

export const SeveralChoices: Story = {
  args: { field: channels!, value: customFieldValuesFixture[channels!.id] },
};

export const Words: Story = {
  args: { field: order!, value: customFieldValuesFixture[order!.id] },
};

export const Amount: Story = {
  args: { field: budget!, value: customFieldValuesFixture[budget!.id] },
};

export const Day: Story = {
  args: { field: launch!, value: customFieldValuesFixture[launch!.id] },
};

export const Address: Story = {
  args: { field: brief!, value: customFieldValuesFixture[brief!.id] },
};

export const YesOrNo: Story = { args: { field: legal!, value: true } };

export const Empty: Story = { args: { value: undefined } };

export const ReadOnly: Story = { args: { editable: false } };
