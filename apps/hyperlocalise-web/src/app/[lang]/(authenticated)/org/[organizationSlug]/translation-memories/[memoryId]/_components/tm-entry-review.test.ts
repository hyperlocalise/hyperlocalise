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
import { describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import { bulkDeleteTmEntries, TM_ENTRY_BULK_BATCH_SIZE } from "./tm-entry-review";

function clientWith(bulkDelete: ReturnType<typeof vi.fn>) {
  return { memory: { entries: { bulkDelete } } } as unknown as GoSvcClient;
}

const matching = { kind: "matching", filters: { reviewStatus: "rejected" } } as const;

describe("bulkDeleteTmEntries", () => {
  it("deletes matching entries one batch at a time and reports progress", async () => {
    const bulkDelete = vi
      .fn()
      .mockResolvedValueOnce({ bulkDelete: { deleted: 2000, hasMore: true } })
      .mockResolvedValueOnce({ bulkDelete: { deleted: 2000, hasMore: true } })
      .mockResolvedValueOnce({ bulkDelete: { deleted: 5, hasMore: false } });
    const onProgress = vi.fn();

    const result = await bulkDeleteTmEntries({
      client: clientWith(bulkDelete),
      organizationSlug: "acme",
      memoryId: "mem_1",
      target: matching,
      fallbackMessage: "failed",
      onProgress,
    });

    expect(result).toEqual({ deleted: 4005, stopped: false });
    expect(onProgress.mock.calls).toEqual([[2000], [4000], [4005]]);
    expect(bulkDelete).toHaveBeenCalledWith("acme", "mem_1", {
      filters: { reviewStatus: "rejected" },
      limit: TM_ENTRY_BULK_BATCH_SIZE,
    });
  });

  it("stops between batches when the signal aborts", async () => {
    const controller = new AbortController();
    const bulkDelete = vi.fn().mockImplementation(async () => {
      controller.abort();
      return { bulkDelete: { deleted: 2000, hasMore: true } };
    });

    const result = await bulkDeleteTmEntries({
      client: clientWith(bulkDelete),
      organizationSlug: "acme",
      memoryId: "mem_1",
      target: matching,
      fallbackMessage: "failed",
      signal: controller.signal,
    });

    expect(result).toEqual({ deleted: 2000, stopped: true });
    expect(bulkDelete).toHaveBeenCalledTimes(1);
  });

  it("ends when a batch deletes nothing, even if it reports more", async () => {
    const bulkDelete = vi.fn().mockResolvedValue({ bulkDelete: { deleted: 0, hasMore: true } });

    const result = await bulkDeleteTmEntries({
      client: clientWith(bulkDelete),
      organizationSlug: "acme",
      memoryId: "mem_1",
      target: matching,
      fallbackMessage: "failed",
    });

    expect(result).toEqual({ deleted: 0, stopped: false });
    expect(bulkDelete).toHaveBeenCalledTimes(1);
  });

  it("sends selected entry ids in one request", async () => {
    const bulkDelete = vi.fn().mockResolvedValue({ bulkDelete: { deleted: 1 } });

    const result = await bulkDeleteTmEntries({
      client: clientWith(bulkDelete),
      organizationSlug: "acme",
      memoryId: "mem_1",
      target: { kind: "entries", entries: [{ id: "entry_1", version: 1 }] },
      fallbackMessage: "failed",
    });

    expect(result).toEqual({ deleted: 1, stopped: false });
    expect(bulkDelete).toHaveBeenCalledWith("acme", "mem_1", { entryIds: ["entry_1"] });
  });
});
