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
import { GlossaryRunHistory } from "./glossary-run-history";

const meta = {
  title: "Packages/Glossaries/Exchanging terms/Run history",
  component: GlossaryRunHistory,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    runs: [
      { ...previewReportFixture.report, id: "run-3", mode: "merge", status: "running" },
      previewReportFixture.report,
      {
        ...previewReportFixture.report,
        id: "run-1",
        operation: "export",
        mode: "complete",
        format: "tbx",
        status: "failed",
        sourceFilename: null,
        errorMessage: "The export took too long.",
      },
    ],
    status: "ready",
    onRetry: fn(),
    glossaryName: "Product terminology",
    backLink: <a href="/org/acme/glossaries/glossary-1" />,
    reportLink: (runId) => <a href={`/org/acme/glossaries/glossary-1/imports/${runId}`} />,
    hasMore: true,
    loadingMore: false,
    onLoadMore: fn(),
  },
} satisfies Meta<typeof GlossaryRunHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Load more" }));
    await expect(args.onLoadMore).toHaveBeenCalledOnce();
  },
};

export const Empty: Story = { args: { runs: [], hasMore: false } };

export const NotLoaded: Story = { args: { runs: [], hasMore: false, status: "failed" } };
