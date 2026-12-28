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
import { fn } from "storybook/test";

import { customFieldsFixture, worstCaseFieldsFixture } from "./custom-fields.fixture";
import { FieldDialog } from "./field-dialog";

const meta = {
  title: "Packages/Custom fields/Defining fields/Field Dialog",
  component: FieldDialog,
  args: {
    open: true,
    field: null,
    usedOn: ["job"],
    otherNames: ["Client"],
    isSaving: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof FieldDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NewField: Story = {};

/** A field keeps its type, because its values would not fit another one. */
export const EditField: Story = { args: { field: customFieldsFixture[0]!, otherNames: [] } };

export const Saving: Story = { args: { field: customFieldsFixture[0]!, isSaving: true } };

/** A long name and description, and 64 choices. */
export const WorstCase: Story = {
  args: { field: worstCaseFieldsFixture[0]!, usedOn: ["job", "project"], otherNames: [] },
};
