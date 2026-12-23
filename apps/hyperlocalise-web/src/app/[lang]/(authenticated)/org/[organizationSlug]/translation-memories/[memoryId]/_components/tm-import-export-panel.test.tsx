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
// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TmImportExportPanel } from "./tm-import-export-panel";

const {
  createImportUploadMock,
  queueImportMock,
  cancelImportMock,
  createExportMock,
  listEntriesMock,
} = vi.hoisted(() => ({
  listEntriesMock: vi.fn(async (_slug: string, _id: string, query: { sourceLocale?: string }) => ({
    memoryEntries: [],
    total: query.sourceLocale ? 1 : 1234,
  })),
  createImportUploadMock: vi.fn(async () => ({
    attemptId: "attempt-1",
    operation: "import",
    status: "upload_pending",
    upload: {
      url: "https://storage.example/upload.tmx",
      method: "PUT",
      headers: {},
      expiresAt: "2026-12-12T00:00:00.000Z",
    },
  })),
  queueImportMock: vi.fn(async () => ({ attemptId: "attempt-1", status: "queued" })),
  cancelImportMock: vi.fn(async () => ({ attemptId: "attempt-1", status: "failed" })),
  createExportMock: vi.fn(async () => ({ attemptId: "export-1", status: "queued" })),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      memory: {
        entries: {
          createImportUpload: createImportUploadMock,
          queueImport: queueImportMock,
          cancelImport: cancelImportMock,
          createExport: createExportMock,
          list: listEntriesMock,
        },
      },
    },
    loading: false,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" defaultLocale="en" onError={() => undefined}>
        <TmImportExportPanel
          organizationSlug="acme"
          memoryId="memory-1"
          localeCoverage={["en-US", "fr-FR"]}
          canEdit
          onImported={() => undefined}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

const importContent = '<tmx version="1.4"><body></body></tmx>';

function chooseImportFile() {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const file = new File([importContent], "memory.tmx", {
    type: "application/xml",
  });
  fireEvent.change(input, { target: { files: [file] } });
}

describe("TmImportExportPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listEntriesMock.mockImplementation(async (_slug, _id, query) => ({
      memoryEntries: [],
      total: query.sourceLocale ? 1 : 1234,
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("queues the import preview for review without overwriting by default", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    chooseImportFile();

    await waitFor(() => expect(queueImportMock).toHaveBeenCalledTimes(1));
    expect(createImportUploadMock).toHaveBeenCalledWith("acme", "memory-1", {
      format: "tmx",
      sourceFilename: "memory.tmx",
      contentType: "application/xml",
      byteSize: importContent.length,
    });
    expect(queueImportMock).toHaveBeenCalledWith("acme", "memory-1", {
      attemptId: "attempt-1",
      mode: "preview",
      reviewStatus: "pending",
      conflictMode: "add",
    });
  });

  it("sends the chosen review status and conflict mode", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    fireEvent.click(screen.getByRole("button", { name: "Approved" }));
    fireEvent.click(screen.getByRole("button", { name: "Overwrite" }));
    expect(screen.getByRole("button", { name: "Overwrite" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    chooseImportFile();

    await waitFor(() => expect(queueImportMock).toHaveBeenCalledTimes(1));
    expect(queueImportMock).toHaveBeenCalledWith("acme", "memory-1", {
      attemptId: "attempt-1",
      mode: "preview",
      reviewStatus: "approved",
      conflictMode: "overwrite",
    });
  });

  it("exports approved entries unless every status is chosen", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("button", { name: "Download all locales" }));
    await waitFor(() => expect(createExportMock).toHaveBeenCalledTimes(1));
    expect(createExportMock).toHaveBeenLastCalledWith("acme", "memory-1", {
      format: "tmx",
      reviewStatus: "approved",
      metadata: "keys,context,author,dates",
    });

    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("button", { name: "All, with status" }));
    fireEvent.click(screen.getByRole("button", { name: "Download all locales" }));
    await waitFor(() => expect(createExportMock).toHaveBeenCalledTimes(2));
    expect(createExportMock).toHaveBeenLastCalledWith("acme", "memory-1", {
      format: "tmx",
      reviewStatus: "all",
      metadata: "keys,context,author,dates",
    });
  });

  it("uploads XLSX bytes unchanged", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    const bytes = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe, 0x80]);
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, {
      target: { files: [new File([bytes], "memory.xlsx")] },
    });

    await waitFor(() => expect(queueImportMock).toHaveBeenCalledTimes(1));
    expect(createImportUploadMock).toHaveBeenCalledWith(
      "acme",
      "memory-1",
      expect.objectContaining({ format: "xlsx", byteSize: bytes.length }),
    );
    const body = vi.mocked(fetch).mock.calls[0]?.[1]?.body as ArrayBuffer;
    expect(new Uint8Array(body)).toEqual(bytes);
  });

  it("shows the enforced upload limit", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(screen.getByText("TMX, XLIFF, XLSX, or CSV · up to 100 MB")).toBeTruthy();
  });

  it("estimates the export and follows the review status", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await screen.findByText("en-US to fr-FR: about 1 entry")).toBeTruthy();
    expect(await screen.findByText("All locales: about 1,234 entries")).toBeTruthy();
    expect(listEntriesMock).toHaveBeenCalledWith(
      "acme",
      "memory-1",
      { limit: 1, sourceLocale: "en-US", targetLocale: "fr-FR", reviewStatus: "approved" },
      expect.anything(),
    );

    fireEvent.click(screen.getByRole("button", { name: "All, with status" }));
    await waitFor(() =>
      expect(listEntriesMock).toHaveBeenCalledWith(
        "acme",
        "memory-1",
        { limit: 1 },
        expect.anything(),
      ),
    );
  });

  it("still exports when the estimate fails", async () => {
    listEntriesMock.mockRejectedValue(new Error("offline"));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(
      (await screen.findAllByText("The entry count is not available. You can still export."))
        .length,
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Download locale pair" }));
    await waitFor(() => expect(createExportMock).toHaveBeenCalledTimes(1));
  });

  it("exports XLIFF for one locale pair with the chosen metadata", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("button", { name: "XLIFF" }));
    expect(
      screen.getByRole("button", { name: "Download all locales" }).hasAttribute("disabled"),
    ).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Project" }));
    for (const name of ["Keys", "Author", "Dates"]) {
      fireEvent.click(screen.getByRole("checkbox", { name }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Download locale pair" }));
    await waitFor(() => expect(createExportMock).toHaveBeenCalledTimes(1));
    expect(createExportMock).toHaveBeenLastCalledWith("acme", "memory-1", {
      format: "xliff",
      reviewStatus: "approved",
      metadata: "context,project",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
    });
  });
});
