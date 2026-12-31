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

import {
  customFieldValuesFixture,
  jobFieldsFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { FieldValue, FieldValueIcon } from "./field-value";

const [client, , channels, budget, , brief] = jobFieldsFixture;

const meta = {
  title: "Packages/Custom fields/Filling in fields/Field Value",
  component: FieldValue,
  tags: ["autodocs"],
  args: { field: client!, value: customFieldValuesFixture[client!.id] },
} satisfies Meta<typeof FieldValue>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneChoice: Story = {};

export const SeveralChoices: Story = {
  args: { field: channels!, value: customFieldValuesFixture[channels!.id] },
};

export const Amount: Story = {
  args: { field: budget!, value: customFieldValuesFixture[budget!.id] },
};

/** Opens in a new tab. */
export const Address: Story = {
  args: { field: brief!, value: customFieldValuesFixture[brief!.id] },
};

export const Empty: Story = { args: { value: undefined } };

/** The mark of a choice, for a control that shows the words itself. */
export const IconOnly: Story = { render: (args) => <FieldValueIcon {...args} /> };
