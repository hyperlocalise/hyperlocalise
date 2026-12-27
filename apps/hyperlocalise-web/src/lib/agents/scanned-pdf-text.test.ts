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
import { generateText } from "ai";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { readScannedPdfPages } from "./scanned-pdf-text";

vi.mock("ai", () => ({ generateText: vi.fn(), Output: { object: vi.fn((input) => input) } }));
vi.mock("@/lib/providers/language-model", () => ({
  getManagedLanguageModel: () => "managed-model",
  hyperlocaliseManagedGatewayModelId: "openai/gpt-6-luna",
}));
const metering = vi.hoisted(() => vi.fn());
vi.mock("@/lib/billing/agent-runtime-usage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/agent-runtime-usage")>()),
  withAgentRuntimeUsageMetering: metering,
}));

const input = {
  content: new Uint8Array([1, 2, 3]),
  pageCount: 2,
  organizationId: "org",
  projectId: "project",
  fileId: "file",
  firstPage: 5,
};

function answer(pages: { page: number; blocks: string[] }[]) {
  vi.mocked(generateText).mockResolvedValue({ output: { pages }, usage: {} } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  metering.mockImplementation(async ({ run }: { run: () => Promise<unknown> }) => run());
});

describe("readScannedPdfPages", () => {
  it("sends the PDF and returns the blocks in page order", async () => {
    answer([
      { page: 2, blocks: ["Second"] },
      { page: 1, blocks: ["First", "More"] },
    ]);

    await expect(readScannedPdfPages(input)).resolves.toEqual([["First", "More"], ["Second"]]);

    const [message] = vi.mocked(generateText).mock.calls[0]![0].messages!;
    expect(message!.content).toEqual([
      { type: "text", text: "This PDF has 2 pages." },
      { type: "file", data: input.content, mediaType: "application/pdf", filename: "scan.pdf" },
    ]);
  });

  it("makes each block one clean line and drops empty ones", async () => {
    answer([
      { page: 1, blocks: [" Total\u0000\n  due\t", "\u0007 "] },
      { page: 2, blocks: [] },
    ]);

    await expect(readScannedPdfPages(input)).resolves.toEqual([["Total due"], []]);
  });

  it("fails when the model leaves out a page", async () => {
    answer([{ page: 1, blocks: ["First"] }]);

    await expect(readScannedPdfPages(input)).rejects.toThrow("page 7 of a scanned PDF");
  });

  it("asks the billing gate before the model, for this project", async () => {
    metering.mockRejectedValue(new Error("refused"));

    await expect(readScannedPdfPages(input)).rejects.toThrow("refused");

    expect(generateText).not.toHaveBeenCalled();
    expect(metering).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org",
        projectId: "project",
        source: "scanned_pdf_text",
        aiCreditSource: "scanned_pdf_text",
        meter: { lineItemId: "ai.agent.tokens" },
        aiCreditModelId: "openai/gpt-6-luna",
        aiCreditCredentialSource: "gateway",
      }),
    );
  });
});
