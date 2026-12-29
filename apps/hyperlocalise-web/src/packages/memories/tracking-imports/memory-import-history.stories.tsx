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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import type { MemoryImportAttempt } from "./memory-import-attempt";
import { MemoryImportHistory } from "./memory-import-history";

const attempt: MemoryImportAttempt = {
  id: "attempt_1",
  actorDisplayName: "Ingrid Solberg",
  operation: "import",
  status: "completed",
  format: "tmx",
  sourceFilename: "marketing-2026.tmx",
  counts: { created: 1240, updated: 86, failed: 0 },
  resultFilename: null,
  createdAt: "2026-12-20T09:12:00.000Z",
};

const meta = {
  title: "Packages/Memories/Tracking imports/History",
  component: MemoryImportHistory,
  args: {
    open: true,
    attempts: [
      { ...attempt, id: "attempt_4", status: "running", counts: null },
      attempt,
      {
        ...attempt,
        id: "attempt_2",
        actorDisplayName: "Aleksandra Wiśniewska-Kowalczyk",
        status: "partially_successful",
        format: "csv",
        sourceFilename:
          "northwind_customer-support_knowledge-base_translations_approved_2026-12-18_final.csv",
        counts: { created: 98_112, updated: 4210, failed: 37 },
      },
      {
        ...attempt,
        id: "attempt_3",
        actorDisplayName: null,
        operation: "export",
        counts: { entries: 1 },
      },
    ],
    hasMore: true,
    isLoadingMore: false,
    renderReportLink: ({ id }) => <a href={`#${id}`} />,
    onRetry: fn(),
    onLoadMore: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof MemoryImportHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getAllByText("marketing-2026.tmx")).toHaveLength(2);
    await userEvent.click(dialog.getByRole("button", { name: /^Show( \d+)? more$/ }));
    await expect(args.onLoadMore).toHaveBeenCalled();
  },
};

export const Empty: Story = { args: { attempts: [], hasMore: false } };

export const Loading: Story = { args: { attempts: null, hasMore: false } };

export const NotLoaded: Story = { args: { attempts: null, failure: "failed", hasMore: false } };
