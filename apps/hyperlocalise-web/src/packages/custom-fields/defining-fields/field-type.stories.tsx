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

import { customFieldsFixture } from "./custom-fields.fixture";
import { FieldOptionDot } from "./field-type";

const [client] = customFieldsFixture;

const meta = {
  title: "Packages/Custom fields/Defining fields/Field Option Dot",
  component: FieldOptionDot,
  tags: ["autodocs"],
  args: { field: client!, optionId: client!.options[0]!.id },
} satisfies Meta<typeof FieldOptionDot>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The colour follows the place of the choice in the list, so it is the same everywhere. */
export const Default: Story = {};

export const SecondChoice: Story = { args: { optionId: client!.options[1]!.id } };
