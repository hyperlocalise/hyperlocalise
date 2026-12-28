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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  read: vi.fn(),
  pages: vi.fn(),
  content: vi.fn(),
}));
vi.mock("@/lib/projects/files/scanned-pdf-text", () => ({
  loadScannedPdfText: mocks.load,
  saveScannedPdfText: mocks.save,
}));
vi.mock("@/lib/agents/scanned-pdf-text", () => ({ readScannedPdfPages: mocks.read }));
vi.mock("@/lib/file-storage/records", () => ({ getStoredFileContent: mocks.content }));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ pdf: { pages: mocks.pages } }),
}));

import { AI_DISABLED_CODE } from "@/lib/ai/ai-disabled";
import {
  AI_CREDIT_EXHAUSTED_CODE,
  AI_FEATURES_CHECK_FAILED_CODE,
  AI_FEATURES_REQUIRED_CODE,
  type AiFeaturesError,
  AiFeaturesRequiredError,
} from "@/lib/billing/ai-features";

import { MAX_SCANNED_PDF_PAGES, readScannedPdf } from "./scanned-pdf";

const scan = { organizationId: "org", projectId: "project", storedFileId: "file" };

function scanOf(totalPages: number) {
  mocks.pages.mockResolvedValue({ content: new Uint8Array([1]), totalPages });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.load.mockResolvedValue(null);
  mocks.content.mockResolvedValue({ content: Buffer.from("scan") });
  mocks.save.mockImplementation(async ({ pages }: { pages: string[][] }) => pages);
  mocks.read.mockImplementation(
    async ({ firstPage, pageCount }: { firstPage: number; pageCount: number }) =>
      Array.from({ length: pageCount }, (_, index) => [`Page ${firstPage + index + 1}`]),
  );
});

describe("readScannedPdf", () => {
  it("uses the text saved earlier without asking the model", async () => {
    mocks.load.mockResolvedValue([["Saved"]]);

    await expect(readScannedPdf(scan)).resolves.toEqual({ ok: true, pages: [["Saved"]] });
    expect(mocks.pages).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("reads a long scan in parts and saves its pages in order", async () => {
    scanOf(27);
    const allPages = Array.from({ length: 27 }, (_, index) => [`Page ${index + 1}`]);

    await expect(readScannedPdf(scan)).resolves.toEqual({ ok: true, pages: allPages });

    expect(
      mocks.read.mock.calls.map(([{ firstPage, pageCount }]) => [firstPage, pageCount]),
    ).toEqual([
      [0, 5],
      [5, 5],
      [10, 5],
      [15, 5],
      [20, 5],
      [25, 2],
    ]);
    expect(mocks.save).toHaveBeenCalledWith({
      organizationId: "org",
      storedFileId: "file",
      pages: allPages,
    });
  });

  it("goes on with the text another run saved first", async () => {
    scanOf(1);
    mocks.save.mockResolvedValue([["Saved by the other run"]]);

    await expect(readScannedPdf(scan)).resolves.toEqual({
      ok: true,
      pages: [["Saved by the other run"]],
    });
  });

  it("refuses a scan with too many pages before it asks the model", async () => {
    scanOf(MAX_SCANNED_PDF_PAGES + 1);

    await expect(readScannedPdf(scan)).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining("a scan of 201 pages, and scans can have up to 200"),
    });
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("refuses a scan that is too large to cut into pages", async () => {
    mocks.content.mockResolvedValue({ content: Buffer.alloc(25 * 1024 * 1024 + 1) });

    await expect(readScannedPdf(scan)).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining("up to 25 MB"),
    });
    expect(mocks.pages).not.toHaveBeenCalled();
  });

  it("does not save a scan without any text", async () => {
    scanOf(2);
    mocks.read.mockResolvedValue([[], []]);

    await expect(readScannedPdf(scan)).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining("no text could be read in it"),
    });
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it.each<[AiFeaturesError["code"], string]>([
    [AI_DISABLED_CODE, "needs AI, which is switched off"],
    [AI_FEATURES_REQUIRED_CODE, "needs AI. "],
    [AI_CREDIT_EXHAUSTED_CODE, "needs AI. Your workspace has used all of its AI credit"],
  ])("says why when AI is refused (%s)", async (code, reason) => {
    scanOf(1);
    mocks.read.mockRejectedValue(new AiFeaturesRequiredError({ code, message: "No AI." }));

    await expect(readScannedPdf(scan)).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining(reason),
    });
  });

  it.each([
    [
      "the check of the plan fails",
      () =>
        new AiFeaturesRequiredError({ code: AI_FEATURES_CHECK_FAILED_CODE, message: "No answer" }),
    ],
    ["the model fails", () => new Error("model is busy")],
  ])("throws when %s, so the step runs again", async (_case, error) => {
    scanOf(1);
    mocks.read.mockRejectedValue(error());

    await expect(readScannedPdf(scan)).rejects.toThrow();
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
