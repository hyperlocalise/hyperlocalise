// @vitest-environment happy-dom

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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { WorkspaceAlignFilesPage } from "./workspace-align-files-page";

const { getMock, alignMock, createImportUploadMock, queueImportMock, pushMock, fetchMock } =
  vi.hoisted(() => ({
    getMock: vi.fn(),
    alignMock: vi.fn(),
    createImportUploadMock: vi.fn(async () => ({
      attemptId: "attempt-1",
      upload: { url: "https://storage.example/upload.csv", method: "PUT", headers: {} },
    })),
    queueImportMock: vi.fn(async () => ({ attemptId: "attempt-1", status: "queued" })),
    pushMock: vi.fn(),
    fetchMock: vi.fn(async (_url: string, _init: { body: ArrayBuffer }) => new Response(null)),
  }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    memory: {
      get: getMock,
      entries: {
        align: alignMock,
        createImportUpload: createImportUploadMock,
        queueImport: queueImportMock,
      },
    },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock }) }));

vi.mock("@/components/app-shell/org-nav-link", () => ({
  OrgNavLink: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

function memory(edit: boolean) {
  return {
    memory: {
      id: "memory-1",
      name: "Product UI",
      localeCoverage: ["en-US", "fr-FR"],
      capabilities: { edit: { allowed: edit, reason: null } },
    },
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" defaultLocale="en" onError={() => undefined}>
        <WorkspaceAlignFilesPage organizationSlug="acme" memoryId="memory-1" />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

async function chooseFiles() {
  await screen.findByText("Source file");
  for (const name of ["manual-en.docx", "manual-fr.docx"]) {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [new File(["text"], name)] } });
    await screen.findByText(name);
  }
}

describe("WorkspaceAlignFilesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getMock.mockResolvedValue(memory(true));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("imports the pairs that a person kept", async () => {
    alignMock.mockResolvedValue({
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      rows: [
        { source: "Open the door", target: "Ouvrez la porte", check: false },
        { source: "Warning", target: "", check: true },
        { source: "Close it", target: "Fermez-la vite", check: false },
      ],
    });
    renderPage();
    await chooseFiles();
    fireEvent.click(screen.getByRole("button", { name: "Align files" }));

    expect(await screen.findByRole("button", { name: "Import 2 entries" })).toBeEnabled();
    expect(alignMock).toHaveBeenCalledWith(
      "acme",
      "memory-1",
      expect.objectContaining({
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        segmentation: "paragraph",
      }),
    );

    fireEvent.change(screen.getByLabelText("Translation of pair 2"), {
      target: { value: "Attention" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Select pair 3" }));
    fireEvent.click(screen.getByRole("button", { name: "Import 2 entries" }));

    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(
        "/org/acme/translation-memories/memory-1/imports/attempt-1",
      ),
    );
    expect(new TextDecoder().decode(fetchMock.mock.calls[0]![1].body)).toBe(
      '"source_locale","target_locale","source_text","target_text"\r\n' +
        '"en-US","fr-FR","Open the door","Ouvrez la porte"\r\n' +
        '"en-US","fr-FR","Warning","Attention"\r\n',
    );
    expect(queueImportMock).toHaveBeenCalledWith("acme", "memory-1", {
      attemptId: "attempt-1",
      mode: "preview",
      reviewStatus: "pending",
      conflictMode: "add",
      // Both locales are known, so the report page goes straight to the review.
      localeMapping: {},
    });
  });

  it("says why files can't be aligned, and keeps them chosen", async () => {
    alignMock.mockRejectedValue(new Error("The translated file has no text."));
    renderPage();
    await chooseFiles();
    fireEvent.click(screen.getByRole("button", { name: "Align files" }));

    expect(await screen.findByText("The translated file has no text.")).toBeInTheDocument();
    expect(screen.getByText("manual-fr.docx")).toBeInTheDocument();
  });

  it("offers no upload to someone who may not edit the memory", async () => {
    getMock.mockResolvedValue(memory(false));
    renderPage();
    expect(await screen.findByText("You can’t add entries to this memory")).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });
});
