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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type {
  TranslationAsSourceReceipt,
  TranslationAsSourceSend,
} from "@/packages/files/browsing-files/sent-files";

import {
  fetchTranslationAsSourceReceipts,
  fetchTranslationAsSourceSends,
  showsTranslationSourceMarks,
} from "./translation-as-source-sent-mark";

function send(overrides: Partial<TranslationAsSourceSend> = {}): TranslationAsSourceSend {
  return {
    sourcePath: "requests/report.docx",
    destinationProjectId: "project_en",
    destinationProjectName: "Requests (English)",
    locale: "en",
    sentAt: "2026-11-10T13:56:58.674Z",
    changedSinceSent: false,
    replacedInDestination: false,
    ...overrides,
  };
}

function receipt(overrides: Partial<TranslationAsSourceReceipt> = {}): TranslationAsSourceReceipt {
  return {
    sourcePath: "requests/report.docx",
    fromProjectName: "Requests (Chinese)",
    locale: "en",
    receivedAt: "2026-11-11T02:15:00.000Z",
    replaced: null,
    sentAutomatically: false,
    ...overrides,
  };
}

describe("translation as source sent mark", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the files sent here by path", async () => {
    const received = [receipt(), receipt({ sourcePath: "prices.xlsx", fromProjectName: null })];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ received })),
    );

    const receipts = await fetchTranslationAsSourceReceipts("acme", "project_en");

    expect(receipts.get("requests/report.docx")).toEqual(received[0]);
    expect(receipts.get("prices.xlsx")).toEqual(received[1]);
  });

  it("groups each file's sends by path", async () => {
    const sends = [
      send(),
      send({ destinationProjectId: "project_en_gb" }),
      send({ sourcePath: "prices.xlsx" }),
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ sends })),
    );

    const sendsByPath = await fetchTranslationAsSourceSends("acme", "project_zh");

    expect(sendsByPath.get("requests/report.docx")).toEqual([sends[0], sends[1]]);
    expect(sendsByPath.get("prices.xlsx")).toEqual([sends[2]]);
  });
});

describe("showsTranslationSourceMarks", () => {
  it("marks files only on the default branch of a project that stores its own files", () => {
    expect(showsTranslationSourceMarks("project_website", null)).toBe(true);
    expect(showsTranslationSourceMarks("project_website", "main")).toBe(true);
    expect(showsTranslationSourceMarks("project_website", "release/2.0")).toBe(false);
    expect(showsTranslationSourceMarks("ext:crowdin:42", null)).toBe(false);
  });
});
