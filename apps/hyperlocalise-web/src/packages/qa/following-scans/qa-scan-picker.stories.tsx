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

import { qaFailedReport, qaOlderReport, qaWebsiteReport } from "./qa-reports.fixture";
import { QaScanPicker } from "./qa-scan-picker";

const meta = {
  title: "Packages/QA/Following scans/QA Scan Picker",
  component: QaScanPicker,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    reports: [qaWebsiteReport, qaFailedReport, qaOlderReport],
    selectedId: qaWebsiteReport.id,
    onSelect: fn(),
  },
} satisfies Meta<typeof QaScanPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The latest scan is chosen. */
export const Default: Story = {};

/** An older scan, to compare. */
export const OlderScan: Story = { args: { selectedId: qaOlderReport.id } };
