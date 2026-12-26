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
import { AiCreditByFeatureCard } from "./ai-credit-by-feature-card";

const meta = {
  title: "Packages/Workspace/Viewing billing/AI credit by feature",
  component: AiCreditByFeatureCard,
  parameters: { layout: "padded" },
  args: {
    rows: [
      { key: "translation", label: "Translation", charge: 41.2 },
      { key: "chat", label: "Assistant", charge: 9.75 },
      { key: "qa", label: "Quality checks of finished translations", charge: 0.04 },
    ],
    total: 50.99,
    isLoading: false,
    isUnavailable: false,
    renderReportLink: (props) => <a {...props} href="#report" />,
  },
} satisfies Meta<typeof AiCreditByFeatureCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = { args: { rows: [], total: 0 } };

export const Unavailable: Story = { args: { rows: [], isUnavailable: true } };
