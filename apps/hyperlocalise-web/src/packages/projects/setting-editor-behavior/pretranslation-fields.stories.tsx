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

import { PretranslationOptions } from "./pretranslation-options";
import { PretranslationFields } from "./pretranslation-fields";

const meta = {
  title: "Packages/Projects/Setting editor behavior/Pre-translation fields",
  component: PretranslationFields,
  args: {
    idPrefix: "story",
    value: {
      memoryThreshold: 85,
      confirmExactMatches: true,
      lockExactMatches: false,
      aiFill: true,
      strictTerminology: false,
      memoryExamples: false,
    },
    onChange: fn(),
  },
} satisfies Meta<typeof PretranslationFields>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Not everyone may skip the review of exact matches for a job. */
export const WithoutApproval: Story = { args: { hideExactMatchApproval: true } };

/** The same settings as the rows of a dialog. */
export const InDialog: Story = {
  render: ({ value, onChange }) => (
    <div className="max-w-xl">
      <PretranslationOptions value={value} onChange={onChange} />
    </div>
  ),
};
