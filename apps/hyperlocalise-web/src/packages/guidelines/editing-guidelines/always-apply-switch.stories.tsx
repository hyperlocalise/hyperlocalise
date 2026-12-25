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

import { DoneMark } from "@/components/ui/done-mark";

import { GuidelineAlwaysApplySwitch } from "./always-apply-switch";

const meta = {
  title: "Packages/Guidelines/Editing guidelines/Always apply",
  component: GuidelineAlwaysApplySwitch,
  parameters: { layout: "padded" },
  args: {
    label: "Always apply",
    checked: true,
    disabled: false,
    mark: null,
    onCheckedChange: fn(),
  },
} satisfies Meta<typeof GuidelineAlwaysApplySwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Saved: Story = { args: { mark: <DoneMark>Saved</DoneMark> } };

export const Disabled: Story = { args: { checked: false, disabled: true } };
