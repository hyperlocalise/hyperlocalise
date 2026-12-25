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
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { TranslationMemoryDetailPageContent } from "./translation-memory-detail-page-content";

const PROJECTS = [
  { id: "project-docs", name: "Docs" },
  { id: "project-site", name: "Site" },
];
const LIST_QUERY_KEY = ["translation-memories", "acme", "native", "all"];

const { attached, saveMock } = vi.hoisted(() => ({
  attached: new Set<string>(),
  saveMock: vi.fn(),
}));

function attachedProjects() {
  return PROJECTS.filter(({ id }) => attached.has(id)).map(({ id, name }) => ({
    projectId: id,
    projectName: name,
    role: "reference",
    autoPromote: false,
    matchPenalty: 0,
    targetLocales: ["fr-FR"],
    memories: [
      { memoryId: "memory-1", name: "Product" },
      { memoryId: "memory-2", name: "Brand" },
    ],
  }));
}

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    memory: {
      projects: {
        list: async () => ({ projects: attachedProjects() }),
        listAssignable: async () => {
          const projects = PROJECTS.filter(({ id }) => !attached.has(id));
          return {
            total: projects.length,
            projects: projects.map(({ id, name }) => ({
              projectId: id,
              projectName: name,
              sourceLocale: "en-US",
              targetLocales: ["fr-FR"],
              memories: [],
            })),
          };
        },
        save: saveMock,
      },
    },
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
vi.mock("./workspace-memory-entries", () => ({ WorkspaceMemoryEntries: () => null }));
vi.mock("./workspace-memory-cleanup-submenu", () => ({
  WorkspaceMemoryCleanupSubmenu: () => null,
}));
vi.mock("./workspace-import-memory-dialog", () => ({ WorkspaceImportMemoryDialog: () => null }));
vi.mock("./workspace-export-memory-dialog", () => ({ WorkspaceExportMemoryDialog: () => null }));
vi.mock("./workspace-memory-import-history", () => ({
  WorkspaceMemoryImportHistory: ({ open }: { open: boolean }) =>
    open ? <p>Import history is open</p> : null,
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
  await screen.findByRole("dialog", { name: "Projects using Product" });
  return () => queryClient.getQueryState(LIST_QUERY_KEY)?.isInvalidated;
}

type SaveBody = { attach: { projectId: string }[]; detach: string[] };

describe("TranslationMemoryDetailPageContent projects", () => {
  beforeEach(() => {
    attached.clear();
    saveMock.mockReset().mockImplementation(async (_slug, _id, body: SaveBody) => {
      for (const { projectId } of body.attach) attached.add(projectId);
      for (const projectId of body.detach) attached.delete(projectId);
      return { projects: attachedProjects() };
    });
  });

  it("saves every change at once and refreshes the memories list", async () => {
    attached.add("project-site");
    const isListInvalidated = await openProjects();
    fireEvent.click(await screen.findByRole("button", { name: "Add Docs" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Site" }));
    expect(saveMock).not.toHaveBeenCalled();
    expect(isListInvalidated()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saveMock).toHaveBeenCalledExactlyOnceWith("acme", "memory-1", {
      attach: [{ projectId: "project-docs", role: "reference", matchPenalty: 0 }],
      update: [],
      detach: ["project-site"],
      orders: [],
    });
    await waitFor(() => expect(isListInvalidated()).toBe(true));
  });

  it("drops the changes on Cancel", async () => {
    attached.add("project-docs");
    await openProjects();
    fireEvent.click(await screen.findByRole("button", { name: /^Priority 1 of 2/ }));
    fireEvent.click(screen.getByRole("button", { name: "Move Product down" }));
    expect(screen.getByText("Priority 2 of 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: /^Used by/ }));
    expect(await screen.findByText("Priority 1 of 2")).toBeInTheDocument();
    expect(saveMock).not.toHaveBeenCalled();
  });

  it("loads the projects again when someone else changed them", async () => {
    attached.add("project-docs");
    await openProjects();
    fireEvent.click(await screen.findByRole("button", { name: "Remove Docs" }));
    attached.add("project-site");
    saveMock.mockRejectedValue(
      new GoSvcClientError({ code: "memory_projects_stale", message: "Changed", status: 409 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    const dialog = within(screen.getByRole("dialog"));
    expect(await dialog.findByRole("link", { name: "Site" })).toBeInTheDocument();
    expect(dialog.getByRole("link", { name: "Docs" })).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();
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
