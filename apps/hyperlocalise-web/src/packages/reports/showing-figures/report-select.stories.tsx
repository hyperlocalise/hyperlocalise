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

import { ReportSelect } from "./report-select";

const meta = {
  title: "Packages/Reports/Showing figures/Report Select",
  component: ReportSelect,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <ReportSelect {...args} value={value} onChange={setValue} />;
  },
  args: {
    label: "Project",
    value: "all",
    options: [
      { value: "all", label: "All projects" },
      { value: "web", label: "Web app" },
    ],
    onChange: () => undefined,
  },
} satisfies Meta<typeof ReportSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A filter with a short list of choices. */
export const Default: Story = {};

/** Its choices don't apply right now. */
export const Disabled: Story = { args: { disabled: true } };
