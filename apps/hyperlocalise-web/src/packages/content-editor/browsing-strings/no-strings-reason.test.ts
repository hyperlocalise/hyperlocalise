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

import { resolveContentEditorQueueEmptyCopy } from "./no-strings-reason";

describe("resolveContentEditorQueueEmptyCopy", () => {
  it("shows extracting copy while ingest is pending or running", () => {
    expect(
      resolveContentEditorQueueEmptyCopy({
        ingestState: "pending",
      }).message.defaultMessage,
    ).toBe("Extracting strings…");
    expect(
      resolveContentEditorQueueEmptyCopy({
        ingestState: "ingesting",
      }).message.defaultMessage,
    ).toBe("Extracting strings…");
  });

  it("surfaces ingest errors instead of an empty queue", () => {
    expect(
      resolveContentEditorQueueEmptyCopy({
        ingestState: "failed",
        ingestError: "sandbox install failed",
      }),
    ).toMatchObject({
      message: { defaultMessage: "String extraction failed: {error}" },
      values: { error: "sandbox install failed" },
    });
    expect(
      resolveContentEditorQueueEmptyCopy({
        ingestState: "failed",
      }).message.defaultMessage,
    ).toBe("String extraction failed.");
  });

  it("keeps the empty-queue line after a successful ingest with no keys", () => {
    expect(
      resolveContentEditorQueueEmptyCopy({
        ingestState: "ingested",
      }).message.defaultMessage,
    ).toBe("No strings in queue.");
  });
});
