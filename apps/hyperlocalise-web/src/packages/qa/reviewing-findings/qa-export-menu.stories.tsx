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

import { QaExportMenu } from "./qa-export-menu";

const meta = {
  title: "Packages/QA/Reviewing findings/QA Export Menu",
  component: QaExportMenu,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    label: "Export QA issues",
    exportingLabel: "Exporting QA issues",
    onExport: fn(),
  },
} satisfies Meta<typeof QaExportMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Choose CSV or Excel. */
export const Default: Story = {};

/** A big export reads the findings page by page first. */
export const Exporting: Story = {
  args: { isExporting: true, progress: { completed: 3000, total: 12_000 } },
};
