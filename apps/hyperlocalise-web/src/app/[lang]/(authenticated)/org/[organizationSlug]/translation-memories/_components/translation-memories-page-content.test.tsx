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
import { useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TranslationMemoriesPageContent } from "./translation-memories-page-content";

const mocks = vi.hoisted(() => ({
  listMemories: vi.fn(),
  createMemory: vi.fn(async () => ({ memory: { id: "memory-1" } })),
  createImportUpload: vi.fn(async () => ({
    attemptId: "attempt-1",
    upload: { url: "https://storage.test/upload", method: "PUT", headers: {} },
  })),
  cancelImport: vi.fn(),
  queueImport: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
  addressListeners: new Set<() => void>(),
}));

// Next.js updates useSearchParams when the address changes through window.history.
vi.mock("next/navigation", () => ({
  usePathname: () => "/en/org/acme/translation-memories",
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (listener) => {
          mocks.addressListeners.add(listener);
          return () => mocks.addressListeners.delete(listener);
        },
        () => window.location.search,
      ),
    ),
}));

vi.mock("@/lib/navigation/use-org-router", () => ({
  useOrgRouter: () => ({ push: mocks.push, replace: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));

vi.mock("../../_hooks/use-active-tms-provider", () => ({
  useActiveTmsProvider: () => ({ data: null }),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "external-tms-provider-credential": {
            $get: async () => Response.json({ externalTmsProviderCredentials: [] }),
          },
        },
      },
    },
  },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      memory: {
        list: mocks.listMemories,
        create: mocks.createMemory,
        entries: {
          createImportUpload: mocks.createImportUpload,
          cancelImport: mocks.cancelImport,
          queueImport: mocks.queueImport,
        },
      },
      project: { list: async () => ({ projects: [] }) },
    },
    loading: false,
  }),
}));

function renderPage(search: string) {
  window.history.replaceState(null, "", `/en/org/acme/translation-memories${search}`);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <TranslationMemoriesPageContent organizationSlug="acme" canCreateMemories />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const replaceState = window.history.replaceState.bind(window.history);

describe("TranslationMemoriesPageContent", () => {
  beforeEach(() => {
    mocks.listMemories.mockReset();
    mocks.listMemories.mockResolvedValue({ memories: [], total: 0 });
    window.history.replaceState = (...args) => {
      replaceState(...args);
      for (const listener of mocks.addressListeners) listener();
    };
    return () => {
      window.history.replaceState = replaceState;
    };
  });

  it("keeps the create dialog open once its request leaves the address", async () => {
    renderPage("?create=1");

    await waitFor(() => expect(window.location.search).toBe(""));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("lists only the source the address asks for", async () => {
    renderPage("?source=native");

    await waitFor(() => expect(mocks.listMemories).toHaveBeenCalled());
    const sources = mocks.listMemories.mock.calls.map(([, query]) => query.source);
    expect(new Set(sources)).toEqual(new Set(["native"]));
  });

  it("stays in the library when a failed upload also removed the new memory", async () => {
    mocks.cancelImport.mockResolvedValue({ memoryDeleted: true });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    renderPage("?create=1");
    fireEvent.click(await screen.findByRole("button", { name: "Import from a file instead" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a memory from a file" });
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, {
      target: { files: [new File(["en-US,fr-FR,Save,Enregistrer"], "product.csv")] },
    });
    await waitFor(() => expect(screen.getByDisplayValue("product")).toBeInTheDocument());
    fireEvent.click(within(dialog).getByRole("button", { name: "Create memory" }));

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        "The file could not be uploaded, so no memory was created. Try again.",
      ),
    );
    expect(mocks.createImportUpload).toHaveBeenCalledWith(
      "acme",
      "memory-1",
      expect.objectContaining({ newMemory: true }),
    );
    expect(mocks.cancelImport).toHaveBeenCalledWith("acme", "memory-1", { attemptId: "attempt-1" });
    expect(mocks.queueImport).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
