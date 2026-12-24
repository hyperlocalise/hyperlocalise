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

import { TranslationMemoryDetailPageContent } from "./translation-memory-detail-page-content";

const PROJECTS = [
  { id: "project-docs", name: "Docs" },
  { id: "project-site", name: "Site" },
];
const LIST_QUERY_KEY = ["translation-memories", "acme", "native", "all"];

const { attached, attachMock, detachMock } = vi.hoisted(() => ({
  attached: new Set<string>(),
  attachMock: vi.fn(),
  detachMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    memory: {
      projects: {
        list: async () => ({
          projects: PROJECTS.filter(({ id }) => attached.has(id)).map(({ id, name }) => ({
            projectId: id,
            projectName: name,
            role: "reference",
            autoPromote: false,
          })),
        }),
        attach: attachMock,
        detach: detachMock,
      },
    },
    project: { list: async () => ({ projects: PROJECTS }) },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

vi.mock("@/lib/memory/translation-memory-query", () => ({
  translationMemoryQueryKey: (slug: string, id: string) => ["translation-memory", slug, id],
  fetchTranslationMemory: async () => ({
    id: "memory-1",
    name: "Product",
    description: "",
    source: "native",
    status: "active",
    segmentCount: 0,
    projectCount: 0,
    localeCoverage: [],
    capabilities: {
      edit: { allowed: true },
      review: { allowed: true },
      delete: { allowed: true },
    },
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/app-shell/org-nav-link", () => ({
  OrgNavLink: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("./tm-entry-explorer", () => ({ TmEntryExplorer: () => null }));
vi.mock("./tm-import-export-panel", () => ({ TmImportExportPanel: () => null }));
vi.mock("./tm-import-history", () => ({
  TmImportHistory: ({ open }: { open: boolean }) => (open ? <p>Import history is open</p> : null),
  tmImportAttemptsQueryKey: () => ["imports"],
}));

/** Renders the page, with a freshly loaded memories list in the cache. */
function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false, staleTime: 30_000 },
    },
  });
  queryClient.setQueryData(LIST_QUERY_KEY, { pages: [], pageParams: [] });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" defaultLocale="en" onError={() => undefined}>
        <TranslationMemoryDetailPageContent organizationSlug="acme" memoryId="memory-1" />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

/** Opens the memory's Assigned projects dialog. */
async function openProjects() {
  const queryClient = renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /^Used by/ }));
  await screen.findByRole("dialog", { name: "Assigned projects" });
  return () => queryClient.getQueryState(LIST_QUERY_KEY)?.isInvalidated;
}

describe("TranslationMemoryDetailPageContent projects", () => {
  beforeEach(() => {
    attached.clear();
    attachMock.mockReset().mockImplementation(async (_slug, _id, body: { projectId: string }) => {
      attached.add(body.projectId);
    });
    detachMock.mockReset().mockImplementation(async (_slug, _id, projectId: string) => {
      attached.delete(projectId);
    });
  });

  it("refreshes the memories list after a project is assigned", async () => {
    const isListInvalidated = await openProjects();
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: "Docs" }));
    expect(isListInvalidated()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Assign to project" }));

    await screen.findByRole("link", { name: "Docs" });
    expect(attachMock).toHaveBeenCalledOnce();
    expect(isListInvalidated()).toBe(true);
  });

  it("refreshes the memories list after a project is removed", async () => {
    attached.add("project-docs");
    const isListInvalidated = await openProjects();
    const remove = await screen.findByRole("button", { name: "Remove" });
    expect(isListInvalidated()).toBe(false);
    fireEvent.click(remove);

    await waitFor(() => expect(screen.queryByRole("link", { name: "Docs" })).toBeNull());
    expect(detachMock).toHaveBeenCalledOnce();
    expect(isListInvalidated()).toBe(true);
  });
});

describe("TranslationMemoryDetailPageContent links from the library", () => {
  it("opens the dialog the address asks for, and takes the request out of the address", async () => {
    window.history.replaceState(null, "", "/memory-1?open=import-history&search=hello");
    renderPage();
    expect(await screen.findByText("Import history is open")).toBeInTheDocument();
    expect(window.location.search).toBe("?search=hello");
  });
});
