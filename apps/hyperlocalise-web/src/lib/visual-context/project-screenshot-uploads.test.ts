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
import { describe, expect, it } from "vite-plus/test";

import { createUploadRows, runProjectScreenshotUploads } from "./project-screenshot-uploads";
import type { ProjectScreenshotUploadRow } from "@/packages/screenshots/describing-screenshots/screenshot";

function png(name: string, size = 3) {
  return new File([new Uint8Array(size)], name, { type: "image/png" });
}

describe("createUploadRows", () => {
  it("queues images and rejects other files and oversized ones up front", () => {
    const rows = createUploadRows([
      png("a.png"),
      new File(["x"], "notes.txt", { type: "text/plain" }),
      png("huge.png", 10 * 1024 * 1024 + 1),
    ]);
    expect(rows.map((row) => [row.name, row.status, row.failure])).toEqual([
      ["a.png", "queued", undefined],
      ["notes.txt", "failed", "invalid_type"],
      ["huge.png", "failed", "too_large"],
    ]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(3);
  });
});

describe("runProjectScreenshotUploads", () => {
  it("uploads 50 files a few at a time and keeps going past a failure", async () => {
    const files = Array.from({ length: 50 }, (_, index) => png(`shot-${index}.png`));
    const rows = createUploadRows(files);
    const latest = new Map<string, ProjectScreenshotUploadRow>();
    let running = 0;
    let peak = 0;

    const results = await runProjectScreenshotUploads({
      rows,
      files,
      concurrency: 3,
      onRowChange: (row) => latest.set(row.id, row),
      errorMessage: (error) => (error instanceof Error ? error.message : undefined),
      upload: async (file) => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        if (file.name === "shot-7.png") {
          throw new Error("storage refused");
        }
        return { screenshotId: file.name };
      },
    });

    expect(results).toHaveLength(49);
    expect(peak).toBeLessThanOrEqual(3);
    const statuses = [...latest.values()];
    expect(statuses.filter((row) => row.status === "done")).toHaveLength(49);
    expect(statuses.find((row) => row.name === "shot-7.png")).toMatchObject({
      status: "failed",
      failure: "failed",
      message: "storage refused",
    });
  });

  it("skips rows that were rejected before upload", async () => {
    const files = [png("a.png"), new File(["x"], "b.gif", { type: "image/gif" })];
    const uploaded: string[] = [];
    await runProjectScreenshotUploads({
      rows: createUploadRows(files),
      files,
      onRowChange: () => undefined,
      upload: async (file) => {
        uploaded.push(file.name);
        return { screenshotId: file.name };
      },
    });
    expect(uploaded).toEqual(["a.png"]);
  });

  it("says how much of a file was sent", async () => {
    const files = [png("a.png", 1000)];
    const changes: ProjectScreenshotUploadRow[] = [];
    await runProjectScreenshotUploads({
      rows: createUploadRows(files),
      files,
      onRowChange: (row) => changes.push(row),
      upload: async (file, onSent) => {
        onSent(250, 1000);
        return { screenshotId: file.name };
      },
    });
    expect(changes.map(({ status, sent }) => [status, sent])).toEqual([
      ["uploading", undefined],
      ["uploading", 250],
      ["done", undefined],
    ]);
  });
});
