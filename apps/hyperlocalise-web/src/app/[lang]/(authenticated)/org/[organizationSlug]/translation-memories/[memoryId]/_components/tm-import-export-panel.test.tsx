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

const { createImportUploadMock, queueImportMock, cancelImportMock, createExportMock } = vi.hoisted(
  () => ({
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
  }),
);

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      memory: {
        entries: {
          createImportUpload: createImportUploadMock,
          queueImport: queueImportMock,
          cancelImport: cancelImportMock,
          createExport: createExportMock,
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
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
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
  const input = screen.getByLabelText("Import CSV or TMX file");
  const file = new File([importContent], "memory.tmx", {
    type: "application/xml",
  });
  fireEvent.change(input, { target: { files: [file] } });
}

describe("TmImportExportPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    expect(queueImportMock).not.toHaveBeenCalled();
    expect(screen.getByText("memory.tmx")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));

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
    expect(queueImportMock).not.toHaveBeenCalled();
    expect(screen.getByText("memory.tmx")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));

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
    });

    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("button", { name: "All, with status" }));
    fireEvent.click(screen.getByRole("button", { name: "Download all locales" }));
    await waitFor(() => expect(createExportMock).toHaveBeenCalledTimes(2));
    expect(createExportMock).toHaveBeenLastCalledWith("acme", "memory-1", {
      format: "tmx",
      reviewStatus: "all",
    });
  });
});
