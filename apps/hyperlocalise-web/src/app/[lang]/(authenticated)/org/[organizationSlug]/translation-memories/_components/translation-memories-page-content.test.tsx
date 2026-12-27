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

import { stubUploadRequests } from "@/test/mocks/stub-upload-requests";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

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
  totals: vi.fn(),
  listAccountMemories: vi.fn(),
  listProjectMemories: vi.fn(),
  projects: [] as Record<string, unknown>[],
  tms: null as { providerKind: string } | null,
  externalTmsEnabled: true,
  addressListeners: new Set<() => void>(),
}));

// Next.js updates useSearchParams when the address changes through window.history.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ prefetch: () => {} }),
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

vi.mock("@/components/app-shell/store/app-shell-store-context", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/components/app-shell/store/app-shell-store-context")
  >()),
  useExternalTmsEnabled: () => mocks.externalTmsEnabled,
}));

vi.mock("../../_hooks/use-active-tms-provider", () => ({
  useActiveTmsProvider: () => ({ data: mocks.tms, isLoading: false }),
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
        totals: mocks.totals,
        create: mocks.createMemory,
        entries: {
          createImportUpload: mocks.createImportUpload,
          cancelImport: mocks.cancelImport,
          queueImport: mocks.queueImport,
        },
      },
      project: { list: async () => ({ projects: mocks.projects }) },
      tms: {
        listAccountTranslationMemories: mocks.listAccountMemories,
        listTranslationMemories: mocks.listProjectMemories,
        listProjects: async () => ({ projects: [] }),
      },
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

const NO_MEMORIES = { memories: [], total: 0, sourceTotals: { native: 0, external_tms: 0 } };
const NO_TOTALS = {
  memories: { native: 0, external_tms: 0 },
  units: 0,
  uncountedMemories: 0,
  projects: 0,
};
const ONE_MEMORY = {
  memories: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Product UI",
      description: "",
      source: "native",
      localeCoverage: ["en-US"],
      segmentCount: 3,
    },
  ],
  total: 1,
  sourceTotals: { native: 1, external_tms: 0 },
};

function search(text: string) {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: text } });
}

describe("TranslationMemoriesPageContent", () => {
  beforeEach(() => {
    mocks.listMemories.mockReset();
    mocks.listMemories.mockResolvedValue(NO_MEMORIES);
    mocks.totals.mockReset().mockResolvedValue({ totals: NO_TOTALS });
    mocks.listAccountMemories.mockReset().mockResolvedValue({ memories: [] });
    mocks.listProjectMemories.mockReset().mockResolvedValue({ translationMemories: [] });
    mocks.projects = [];
    mocks.tms = null;
    mocks.externalTmsEnabled = true;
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

  it("lists only the workspace's own memories without external TMS access", async () => {
    mocks.externalTmsEnabled = false;
    renderPage("?source=external_tms");

    await waitFor(() => expect(mocks.listMemories).toHaveBeenCalled());
    const sources = mocks.listMemories.mock.calls.map(([, query]) => query.source);
    expect(new Set(sources)).toEqual(new Set(["native"]));
    expect(mocks.totals.mock.calls[0]?.[1]).toEqual({ source: "native" });
    expect(await screen.findByText("Translate each sentence once")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument();
  });

  it("stays in the library when a failed upload also removed the new memory", async () => {
    mocks.cancelImport.mockResolvedValue({ memoryDeleted: true });
    stubUploadRequests({ status: 500 });
    renderPage("?create=1");
    fireEvent.click(await screen.findByRole("button", { name: "Import from a file instead" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a memory from a file" });
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, {
      target: { files: [new File(["en-US,fr-FR,Save,Enregistrer"], "product.csv")] },
    });
    await waitFor(() => expect(screen.getByDisplayValue("product")).toBeInTheDocument());
    fireEvent.click(within(dialog).getByRole("button", { name: "Create memory" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't upload the file, so no memory was created. Try again.",
    );
    expect(screen.getByDisplayValue("product")).toBeInTheDocument();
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

  it("asks go-svc to search names, languages and projects, and says when nothing matches", async () => {
    mocks.listMemories.mockImplementation(async (_slug, query) =>
      query.search ? NO_MEMORIES : ONE_MEMORY,
    );
    renderPage("");
    await screen.findByText("Product UI");

    search("German");
    expect(await screen.findByText("No translation memories match your filters.")).toBeVisible();
    const query = mocks.listMemories.mock.lastCall![1];
    expect(query).toMatchObject({ search: "German", searchIn: "all" });
    expect(query.searchLocale).toContain("de-DE");

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("Product UI")).toBeInTheDocument();
  });

  it("lists the memories of the connected TMS with the workspace's own, and sums both up", async () => {
    mocks.tms = { providerKind: "crowdin" };
    mocks.listMemories.mockResolvedValue(ONE_MEMORY);
    mocks.totals.mockResolvedValue({
      totals: { ...NO_TOTALS, memories: { native: 1, external_tms: 0 }, units: 3, projects: 1 },
    });
    mocks.listAccountMemories.mockResolvedValue({
      memories: [
        {
          externalId: "7",
          name: "Shop",
          sourceLocale: "en",
          targetLocales: ["fr"],
          segmentCount: 9,
        },
        { externalId: "8", name: "Blog", sourceLocale: "en", targetLocales: ["de"] },
      ],
    });
    renderPage("");

    expect(await screen.findByText("Shop")).toBeInTheDocument();
    expect(screen.getByText("Product UI")).toBeInTheDocument();
    expect(await screen.findByText("1 workspace · 2 provider-managed")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("Without 1 memory that reports no count")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All sources (3)" })).toBeInTheDocument();
    // Stored copies of the TMS's memories would show them twice.
    expect(mocks.listMemories.mock.lastCall![1]).toMatchObject({ source: "native" });
    expect(mocks.totals).toHaveBeenCalledWith("acme", { source: "native" }, expect.anything());

    search("German");
    await waitFor(() => expect(screen.queryByText("Shop")).not.toBeInTheDocument());
    expect(screen.getByText("Blog")).toBeInTheDocument();
  });

  it("keeps the workspace's memories when the TMS does not answer, and tries it again", async () => {
    mocks.tms = { providerKind: "crowdin" };
    mocks.listMemories.mockResolvedValue(ONE_MEMORY);
    mocks.listAccountMemories.mockRejectedValueOnce(new Error("Crowdin did not answer."));
    renderPage("");

    expect(await screen.findByText("Crowdin did not answer.")).toBeInTheDocument();
    expect(screen.getByText("Product UI")).toBeInTheDocument();
    expect(await screen.findByText("Without the memories of Crowdin")).toBeInTheDocument();

    mocks.listAccountMemories.mockResolvedValue({
      memories: [{ externalId: "7", name: "Shop", sourceLocale: "en", targetLocales: ["fr"] }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Shop")).toBeInTheDocument();
  });

  it("asks for a TMS project when the provider lists memories by project only", async () => {
    mocks.tms = { providerKind: "lokalise" };
    mocks.listAccountMemories.mockRejectedValue(
      new GoSvcClientError({ code: "tms_provider_unsupported", message: "Not supported" }),
    );
    renderPage("");

    expect(await screen.findByText("Choose a TMS project")).toBeInTheDocument();
    expect(screen.queryByText("Not supported")).not.toBeInTheDocument();
  });
});
