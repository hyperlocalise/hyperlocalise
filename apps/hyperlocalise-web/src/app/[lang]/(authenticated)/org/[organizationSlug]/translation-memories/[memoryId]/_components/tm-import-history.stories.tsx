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
import { http, HttpResponse } from "msw";
import { expect, fn, screen, within } from "storybook/test";

import type { MemoryInterchangeAttempt } from "@/lib/go-svc/go-svc-client.types";

import { TmImportHistory } from "./tm-import-history";

const attempt: MemoryInterchangeAttempt = {
  id: "attempt_1",
  organizationId: "org_1",
  memoryId: "memory_1",
  createdByUserId: "user_1",
  actorDisplayName: "Ingrid Solberg",
  operation: "import",
  status: "completed",
  importBatchId: "batch_1",
  mode: "merge",
  format: "tmx",
  options: {},
  sourceFilename: "marketing-2026.tmx",
  sourceByteSize: 184_320,
  sourceSha256: null,
  counts: { created: 1240, updated: 86, failed: 0 },
  headerSrclang: "en-US",
  diagnosticsTruncated: false,
  diagnosticsAvailability: "available",
  diagnosticsExpiresAt: null,
  retentionPolicy: "indefinite",
  failureCode: null,
  resultFilename: null,
  resultReady: false,
  createdAt: "2026-12-20T09:12:00.000Z",
  completedAt: "2026-12-20T09:13:00.000Z",
};

function handlers(memoryImportAttempts: MemoryInterchangeAttempt[], nextCursor: string | null) {
  return [
    http.get("*/translation-memories/:memoryId/import-attempts", () =>
      HttpResponse.json({ memoryImportAttempts, nextCursor }),
    ),
  ];
}

const meta = {
  title: "App/Translation Memories/ImportHistory",
  component: TmImportHistory,
  parameters: {
    nextjs: { appDirectory: true },
    msw: {
      handlers: handlers(
        [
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
            resultFilename: null,
            counts: { entries: 1 },
          },
        ],
        "cursor_2",
      ),
    },
  },
  args: { organizationSlug: "acme", memoryId: "memory_1", open: true, onOpenChange: fn() },
} satisfies Meta<typeof TmImportHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(await dialog.findAllByText("marketing-2026.tmx")).not.toHaveLength(0);
  },
};

export const Empty: Story = { parameters: { msw: { handlers: handlers([], null) } } };
