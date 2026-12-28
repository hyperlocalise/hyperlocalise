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

import { Text } from "@/components/ui/typography";

import { ReportEmailsButton } from "./report-emails-button";

const meta = {
  title: "Packages/Reports/Emailing reports/Report Emails Button",
  component: ReportEmailsButton,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { onOpen: () => undefined, renderDialog: () => <Text>The schedule</Text> },
} satisfies Meta<typeof ReportEmailsButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens the schedule for the open report. */
export const Default: Story = {};
