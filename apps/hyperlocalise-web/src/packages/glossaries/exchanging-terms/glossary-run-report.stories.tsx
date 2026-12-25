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
import { expect, fn } from "storybook/test";

import { previewReportFixture } from "./glossary-exchange.fixture";
import { GlossaryRunReport } from "./glossary-run-report";

const meta = {
  title: "Packages/Glossaries/Exchanging terms/Run report",
  component: GlossaryRunReport,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    run: {
      ...previewReportFixture.report,
      mode: "merge",
      backupReady: true,
      preview: undefined,
    },
    entries: [
      {
        id: "entry-1",
        severity: "warning",
        code: "missing_source_locale",
        message: "Row 5 has no term in the glossary's language.",
      },
      { id: "entry-2", severity: "error", code: "row_has_no_terms", message: "Row 9 is empty." },
    ],
    glossaryName: "Product terminology",
    backLink: <a href="/org/acme/glossaries/glossary-1/imports" />,
    onDownload: fn(async () => {}),
  },
} satisfies Meta<typeof GlossaryRunReport>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /backup/i }));
    await expect(args.onDownload).toHaveBeenCalledWith("backup");
  },
};

export const NotDownloaded: Story = {
  args: {
    onDownload: fn(async () => {
      throw new Error("download failed");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /backup/i }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/Couldn't/);
  },
};

export const WithoutProblems: Story = { args: { entries: [] } };
