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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { MemoryInterchangeDiagnostic } from "@/lib/go-svc/go-svc-client.types";
import type { MemoryImport } from "@/packages/memories/reviewing-imports/memory-import";

import {
  emptyImport,
  failedImport,
  finishedImport,
} from "@/packages/memories/reviewing-imports/memory-import.fixture";
import { goSvcImportAttempt } from "./memory-import-attempt.fixture";
import { WorkspaceMemoryImportReport } from "./workspace-memory-import-report";

const mocks = vi.hoisted(() => ({
  attempt: vi.fn(),
  getMemory: vi.fn(),
  downloadUrl: vi.fn(async (..._args: unknown[]) => {
    throw new Error("no storage");
  }),
  startImport: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      memory: {
        get: mocks.getMemory,
        importAttempts: { get: mocks.attempt, downloadUrl: mocks.downloadUrl },
      },
    },
    loading: false,
  }),
}));
vi.mock("../../../_components/use-start-memory-import", () => ({
  useStartMemoryImport: () => mocks.startImport,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/en/org/acme/translation-memories/memory-1/imports/attempt-1",
  useSearchParams: () => new URLSearchParams(),
}));

function renderAttempt(
  attempt: MemoryImport,
  {
    diagnostics = [],
    canWrite = true,
  }: { diagnostics?: MemoryInterchangeDiagnostic[]; canWrite?: boolean } = {},
) {
  mocks.attempt.mockResolvedValue({
    memoryImportAttempt: goSvcImportAttempt(attempt),
    diagnostics,
  });
  mocks.getMemory.mockResolvedValue({
    memory: { name: "Product TM", status: "active", localeCoverage: ["en-US", "fr-FR"] },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <IntlProvider locale="en">
      <QueryClientProvider client={queryClient}>
        <WorkspaceMemoryImportReport
          organizationSlug="acme"
          memoryId="memory-1"
          attemptId="attempt-1"
          currentUserId="user-1"
          canWriteMemories={canWrite}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const pickCorrectedFile = (container: HTMLElement) => {
  const file = new File(["a,b"], "corrected.csv", { type: "text/csv" });
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  return file;
};

describe("a finished import", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists the skipped rows by problem, with the review state of what was saved", async () => {
    renderAttempt(finishedImport());
    const table = await screen.findByRole("table", { name: "What to fix" });
    expect(within(table).getByText("12, 48, 310")).toBeInTheDocument();
    expect(
      within(table).getByText("101, 102, 103, 104, 105, 106, 107, 108, 109, 110 and 4 more"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Entries from this file: 2,300 need review, 40 approved.", { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View affected entries" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Download skipped rows" }));
    await waitFor(() =>
      expect(mocks.downloadUrl).toHaveBeenCalledWith(
        "acme",
        "memory-1",
        "attempt-1",
        {},
        { report: "skipped" },
      ),
    );
  });

  it("says that nothing was imported, and takes a corrected file", async () => {
    const { container } = renderAttempt(emptyImport());
    expect((await screen.findAllByText("Nothing was imported")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "View affected entries" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Import/export history" })).toHaveAttribute(
      "href",
      expect.stringContaining("/translation-memories/memory-1?history=1"),
    );

    const file = pickCorrectedFile(container);
    await waitFor(() =>
      expect(mocks.startImport).toHaveBeenCalledWith(
        expect.objectContaining({ file, newMemory: false }),
      ),
    );
  });

  it("explains a file that could not be read, and still knows the memory is new", async () => {
    const { container } = renderAttempt(failedImport({ options: { newMemory: true } }), {
      diagnostics: [{ severity: "error", code: "invalid_csv", message: "Line 2 has a quote." }],
    });
    const table = await screen.findByRole("table", { name: "What to fix" });
    expect(within(table).getByText("Couldn't read the file")).toBeInTheDocument();
    expect(within(table).getByText("Whole file")).toBeInTheDocument();
    expect(within(table).getByText("Line 2 has a quote.")).toBeInTheDocument();

    const file = pickCorrectedFile(container);
    await waitFor(() =>
      expect(mocks.startImport).toHaveBeenCalledWith(
        expect.objectContaining({ file, newMemory: true }),
      ),
    );
  });

  it("offers no import to people who may not write to the memory", async () => {
    renderAttempt(emptyImport(), { canWrite: false });
    await screen.findByRole("table", { name: "What to fix" });
    expect(screen.queryByRole("button", { name: "Import corrected file" })).not.toBeInTheDocument();
  });

  it("does not call a cancelled import a failure", async () => {
    renderAttempt(failedImport({ failureCode: "memory_import_cancelled" }));
    expect(await screen.findByText("Nothing was saved.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import corrected file" })).not.toBeInTheDocument();
  });
});
