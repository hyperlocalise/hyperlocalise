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

import { DownloadCsvButton } from "./download-csv-button";
import { failedDownload } from "./report-read.fixture";

const meta = {
  title: "Packages/Reports/Showing figures/Download Csv Button",
  component: DownloadCsvButton,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { download: failedDownload },
} satisfies Meta<typeof DownloadCsvButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Click it to see a download fail: the reason shows next to the button. */
export const Default: Story = {};
