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

import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { WorkspaceMemoryImportReport } from "./workspace-memory-import-report";

const { getAttemptMock, queueImportMock, memoryGetMock, reportMock } = vi.hoisted(() => ({
  getAttemptMock: vi.fn(),
  reportMock: vi.fn(),
  queueImportMock: vi.fn(async () => ({ attemptId: "attempt-1", status: "queued" })),
  memoryGetMock: vi.fn(async () => ({ memory: { name: "Product TM", status: "active" } })),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      memory: {
        get: memoryGetMock,
        importAttempts: { get: getAttemptMock, report: reportMock },
        entries: { queueImport: queueImportMock },
      },
    },
    loading: false,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/en/org/acme/translation-memories/memory-1/imports/attempt-1",
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

function importAttemptResponse(status: string, createdByUserId: string | null = "user-1") {
  return {
    memoryImportAttempt: {
      id: "attempt-1",
      organizationId: "org-1",
      memoryId: "memory-1",
      createdByUserId,
      actorDisplayName: "Ada",
      operation: "import",
      status,
      importBatchId: "attempt-1",
      mode: "apply",
      format: "tmx",
      options: {},
      sourceFilename: "memory.tmx",
      sourceByteSize: 42,
      sourceSha256: "abc",
      counts: {
        totalRead: 3,
        created: 0,
        updated: 0,
        variantCreated: 0,
        skipped: 0,
        warned: 0,
        failed: 0,
      },
      headerSrclang: "en",
      diagnosticsTruncated: false,
      diagnosticsAvailability: "available",
      diagnosticsExpiresAt: null,
      retentionPolicy: "indefinite",
      failureCode: null,
      resultFilename: null,
      resultReady: false,
      createdAt: "2026-10-06T00:00:00.000000Z",
      completedAt: null,
    },
    diagnostics: [],
  };
}

function renderDetail(props?: { currentUserId?: string; canWriteMemories?: boolean }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <IntlProvider locale="en">
      <QueryClientProvider client={queryClient}>
        <WorkspaceMemoryImportReport
          organizationSlug="acme"
          memoryId="memory-1"
          attemptId="attempt-1"
          currentUserId={props?.currentUserId ?? "user-1"}
          canWriteMemories={props?.canWriteMemories ?? true}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("WorkspaceMemoryImportReport import actions", () => {
  beforeEach(() => {
    memoryGetMock.mockResolvedValue({ memory: { name: "Product TM", status: "active" } });
  });

  it("does not offer Import entries while preview is running", async () => {
    getAttemptMock.mockResolvedValue(importAttemptResponse("running"));
    renderDetail();

    await screen.findByText("memory.tmx");

    expect(screen.queryByRole("button", { name: "Import entries" })).not.toBeInTheDocument();
    expect(queueImportMock).not.toHaveBeenCalled();
  });

  it("shows Import entries when preview completes", async () => {
    getAttemptMock.mockResolvedValue(importAttemptResponse("preview_completed"));
    renderDetail();

    expect(await screen.findByRole("button", { name: "Import entries" })).toBeInTheDocument();
  });

  it("hides Import entries for another editor's preview", async () => {
    getAttemptMock.mockResolvedValue(importAttemptResponse("preview_completed", "user-2"));
    renderDetail({ currentUserId: "user-1" });

    await screen.findByText("Import report");
    expect(screen.queryByRole("button", { name: "Import entries" })).not.toBeInTheDocument();
  });

  it("hides Import entries while memory status is loading", async () => {
    let resolveMemory: (value: { memory: { name: string; status: string } }) => void = () => {};
    memoryGetMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveMemory = resolve;
        }),
    );
    getAttemptMock.mockResolvedValue(importAttemptResponse("preview_completed"));
    renderDetail();

    await screen.findByText("memory.tmx");
    expect(screen.queryByRole("button", { name: "Import entries" })).not.toBeInTheDocument();

    resolveMemory({ memory: { name: "Product TM", status: "active" } });
    expect(await screen.findByRole("button", { name: "Import entries" })).toBeInTheDocument();
  });

  it("hides Import entries when the memory is archived", async () => {
    memoryGetMock.mockResolvedValue({ memory: { name: "Product TM", status: "archived" } });
    getAttemptMock.mockResolvedValue(importAttemptResponse("preview_completed"));
    renderDetail();

    await screen.findByText("memory.tmx");
    expect(screen.queryByRole("button", { name: "Import entries" })).not.toBeInTheDocument();
  });

  it("hides Import entries when memory metadata cannot be loaded", async () => {
    memoryGetMock.mockRejectedValue(new Error("memory_not_found"));
    getAttemptMock.mockResolvedValue(importAttemptResponse("preview_completed"));
    renderDetail();

    await screen.findByText("memory.tmx");
    expect(screen.queryByRole("button", { name: "Import entries" })).not.toBeInTheDocument();
  });

  it("shows View affected entries when the import completes", async () => {
    getAttemptMock.mockResolvedValue(importAttemptResponse("completed"));
    renderDetail();

    expect(await screen.findByRole("link", { name: "View affected entries" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import entries" })).not.toBeInTheDocument();
  });
});

describe("WorkspaceMemoryImportReport report download", () => {
  beforeEach(() => {
    memoryGetMock.mockResolvedValue({ memory: { name: "Product TM", status: "active" } });
  });

  it("downloads the JSON report through go-svc", async () => {
    getAttemptMock.mockResolvedValue(importAttemptResponse("completed"));
    reportMock.mockResolvedValue({
      blob: new Blob(["{}"], { type: "application/json" }),
      contentType: "application/json",
      filename: "report.json",
      extension: "json",
      warningCount: 0,
    });
    const createObjectURL = vi.fn(() => "blob:report");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderDetail();

    const button = await screen.findByRole("button", { name: "Download JSON report" });
    fireEvent.click(button);

    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(reportMock).toHaveBeenCalledWith("acme", "memory-1", "attempt-1");
    expect(createObjectURL).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");
    expect(screen.queryByRole("link", { name: "Download JSON report" })).not.toBeInTheDocument();
    click.mockRestore();
    vi.unstubAllGlobals();
  });
});

describe("WorkspaceMemoryImportReport report samples", () => {
  it("shows sample rows after the import completes", async () => {
    const response = importAttemptResponse("completed");
    (response.memoryImportAttempt.counts as Record<string, unknown>).samples = [
      { sourceLocale: "en", targetLocale: "ms", sourceText: "Hello", targetText: "Helo" },
      {
        sourceLocale: "en",
        targetLocale: "ms",
        sourceText: "Goodbye",
        targetText: "Selamat tinggal",
      },
    ];
    getAttemptMock.mockResolvedValue(response);
    renderDetail();

    expect(await screen.findByText("Sample entries")).toBeInTheDocument();
    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(screen.getByText("Selamat tinggal")).toBeInTheDocument();
  });

  it("omits sample rows when the report has no samples", async () => {
    getAttemptMock.mockResolvedValue(importAttemptResponse("completed"));
    renderDetail();

    await screen.findByText("View affected entries");

    expect(screen.queryByText("Sample entries")).not.toBeInTheDocument();
  });
});
