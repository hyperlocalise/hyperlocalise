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
  jobFieldsFixture,
  worstCaseFieldsFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { FieldRows } from "./field-rows";

const meta = {
  title: "Packages/Custom fields/Filling in fields/Field Rows",
  component: FieldRows,
  tags: ["autodocs"],
  args: { fields: jobFieldsFixture, draft: {}, tried: 0, onChange: fn() },
  render: function RowsStory(args) {
    const [draft, setDraft] = useState(args.draft);
    return <FieldRows {...args} draft={draft} onChange={setDraft} />;
  },
} satisfies Meta<typeof FieldRows>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** What is wrong shows after people try to save. */
export const Tried: Story = {
  args: { tried: 1, draft: { [jobFieldsFixture[3]!.id]: "about 200" } },
};

export const Disabled: Story = { args: { disabled: true } };

/** Long names with a message under each. */
export const WorstCase: Story = {
  args: {
    fields: worstCaseFieldsFixture,
    tried: 1,
    draft: {
      [worstCaseFieldsFixture[2]!.id]: "1.284,50",
      [worstCaseFieldsFixture[5]!.id]: "brief",
    },
  },
};
