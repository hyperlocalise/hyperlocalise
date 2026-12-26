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
import { DeleteFieldDialog } from "./delete-field-dialog";

const meta = {
  title: "Packages/Custom fields/Defining fields/Delete Field Dialog",
  component: DeleteFieldDialog,
  args: {
    field: customFieldsFixture[0]!,
    usage: { jobCount: 128, projectCount: 4 },
    isDeleting: false,
    onClose: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof DeleteFieldDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NeverFilledIn: Story = { args: { usage: { jobCount: 0, projectCount: 0 } } };

/** The count takes a moment, or did not load. The question is right without it. */
export const WithoutCount: Story = { args: { usage: null } };

export const WorstCase: Story = {
  args: { field: worstCaseFieldsFixture[0]!, usage: { jobCount: 1_284_000, projectCount: 1 } },
};
