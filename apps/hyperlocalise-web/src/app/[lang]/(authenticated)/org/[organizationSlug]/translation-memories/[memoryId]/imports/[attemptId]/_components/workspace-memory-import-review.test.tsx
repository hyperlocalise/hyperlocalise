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

import type { MemoryImport } from "@/packages/memories/reviewing-imports/memory-import";

import { previewedImport } from "@/packages/memories/reviewing-imports/memory-import.fixture";
import { goSvcImportAttempt } from "./memory-import-attempt.fixture";
import { WorkspaceMemoryImportReport } from "./workspace-memory-import-report";

const mocks = vi.hoisted(() => ({
  attempt: vi.fn(),
  queueImport: vi.fn(async (..._args: unknown[]) => ({ attemptId: "attempt-1", status: "queued" })),
  cancelImport: vi.fn(),
  getMemory: vi.fn(),
  push: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      memory: {
        get: mocks.getMemory,
        importAttempts: { get: mocks.attempt },
        entries: { queueImport: mocks.queueImport, cancelImport: mocks.cancelImport },
      },
    },
    loading: false,
  }),
}));
vi.mock("@/lib/navigation/use-org-router", () => ({
  useOrgRouter: () => ({ push: mocks.push, replace: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/en/org/acme/translation-memories/memory-1/imports/attempt-1",
}));

function renderAttempt(attempt: MemoryImport, localeCoverage = ["en-US", "fr-FR"]) {
  mocks.attempt.mockResolvedValue({
    memoryImportAttempt: goSvcImportAttempt(attempt),
    diagnostics: [],
  });
  mocks.getMemory.mockResolvedValue({
    memory: { name: "Product TM", status: "active", localeCoverage },
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <IntlProvider locale="en">
      <QueryClientProvider client={queryClient}>
        <WorkspaceMemoryImportReport
          organizationSlug="acme"
          memoryId="memory-1"
          attemptId="attempt-1"
          currentUserId="user-1"
          canWriteMemories
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const mapped = (options: Record<string, unknown> = {}) =>
  previewedImport({
    options: { localeMapping: { en: "en-US", "fr-FR": "fr-FR", ja: null }, ...options },
  });

describe("the steps of an import", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists the file's languages with the suggested locales, and previews with them", async () => {
    renderAttempt(previewedImport());
    const table = await screen.findByRole("table", { name: "Languages in this file" });
    expect(within(table).getByText("1,204")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Save English as" })).toHaveTextContent(
      "English (United States)",
    );

    fireEvent.click(screen.getByRole("button", { name: "Approved" }));
    fireEvent.click(screen.getByRole("button", { name: "Overwrite" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));

    await waitFor(() => expect(mocks.queueImport).toHaveBeenCalledTimes(1));
    expect(mocks.queueImport).toHaveBeenCalledWith("acme", "memory-1", {
      attemptId: "attempt-1",
      mode: "preview",
      reviewStatus: "approved",
      conflictMode: "overwrite",
      localeMapping: { en: "en-US", "fr-FR": "fr-FR", ja: "ja-JP" },
    });
  });

  it("asks nothing about duplicates for an empty memory", async () => {
    renderAttempt(previewedImport(), []);
    await screen.findByRole("button", { name: "Preview import" });
    expect(screen.queryByRole("button", { name: "Overwrite" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approved" })).toBeInTheDocument();
  });

  it("shows the counts with reasons, and confirms the preview that was shown", async () => {
    renderAttempt(mapped());
    expect(await screen.findByText("Why 12 units are skipped")).toBeInTheDocument();
    expect(screen.getByText("You chose to skip Japanese")).toBeInTheDocument();
    expect(screen.getByText("No source text or no translation")).toBeInTheDocument();
    expect(screen.getByText("Sauvegarder").tagName).toBe("DEL");
    expect(screen.getByRole("button", { name: "Download full report" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Import entries" }));
    await waitFor(() => expect(mocks.queueImport).toHaveBeenCalledTimes(1));
    // The options are the preview's own, so the request does not repeat them.
    expect(mocks.queueImport).toHaveBeenCalledWith("acme", "memory-1", {
      attemptId: "attempt-1",
      mode: "apply",
      previewedAt: "2026-10-06T00:01:00.000000Z",
    });
  });

  it("says on the step why the preview or the import did not start", async () => {
    mocks.queueImport.mockRejectedValueOnce(new Error("This memory is archived"));
    renderAttempt(previewedImport());
    fireEvent.click(await screen.findByRole("button", { name: "Preview import" }));

    const failure = await screen.findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't start the preview");
    expect(failure).toHaveTextContent("This memory is archived");
    expect(screen.getByRole("button", { name: "Preview import" })).toBeEnabled();
  });

  it("goes back to the languages with the earlier choices", async () => {
    renderAttempt(mapped({ reviewStatus: "approved" }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to languages" }));
    expect(screen.getByRole("combobox", { name: "Save Japanese as" })).toHaveTextContent(
      "Skip this language",
    );
    expect(screen.getByRole("button", { name: "Approved" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("offers no import when nothing in the file would be saved", async () => {
    const attempt = mapped();
    attempt.counts = {
      ...attempt.counts,
      summary: { new: 0, updated: 0, unchanged: 0, skipped: 3, skippedReasons: [] },
    };
    renderAttempt(attempt);
    expect(await screen.findByRole("button", { name: "Import entries" })).toBeDisabled();
  });

  it.each([
    [true, "/org/acme/translation-memories"],
    [false, "/org/acme/translation-memories/memory-1"],
  ])("cancels (memory deleted: %s) and leaves for %s", async (memoryDeleted, path) => {
    mocks.cancelImport.mockResolvedValue({ memoryDeleted });
    renderAttempt(mapped());
    fireEvent.click(await screen.findByRole("button", { name: "Cancel import" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(path));
    expect(mocks.cancelImport).toHaveBeenCalledWith("acme", "memory-1", { attemptId: "attempt-1" });
  });

  it("can cancel a running preview, but not a running import", async () => {
    renderAttempt(previewedImport({ status: "running", counts: null }));
    expect(await screen.findByRole("button", { name: "Cancel import" })).toBeInTheDocument();
  });

  it("shows no cancel button while entries are saved", async () => {
    renderAttempt(previewedImport({ status: "running", mode: "apply" }));
    await screen.findByText("Importing entries");
    expect(screen.queryByRole("button", { name: "Cancel import" })).not.toBeInTheDocument();
  });
});
