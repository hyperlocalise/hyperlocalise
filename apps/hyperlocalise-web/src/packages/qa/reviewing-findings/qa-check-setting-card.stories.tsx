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

import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { QaCheckSettingCard } from "./qa-check-setting-card";

const checks = {
  ...DEFAULT_QA_POLICY,
  spelling: {
    enabled: true,
    severity: "warning" as const,
    locales: { "ja-jp": { enabled: false, severity: "warning" as const } },
  },
};

const meta = {
  title: "Packages/QA/Reviewing findings/QA Check Setting Card",
  component: QaCheckSettingCard,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    checks,
    checkType: "spelling",
    locale: "fr-FR",
    settingsLink: <a href="#settings" />,
  },
} satisfies Meta<typeof QaCheckSettingCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The level that every language has. */
export const Default: Story = {};

/** Japanese has a level of its own. */
export const OwnLevel: Story = { args: { locale: "ja-JP" } };

/** On the project's page the settings open at once. */
export const OpensSettings: Story = { args: { onOpen: fn() } };
