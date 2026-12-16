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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { DictionaryDetailPageContent } from "./dictionary-detail-page-content";

const apiMocks = vi.hoisted(() => ({
  getDictionary: vi.fn(),
  getWords: vi.fn(),
  getProjects: vi.fn(),
  importWords: vi.fn(),
  attachProject: vi.fn(),
  detachProject: vi.fn(),
  listProjects: vi.fn(),
  remove: vi.fn(),
  routerPush: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en/org/acme/dictionaries/11111111-1111-4111-8111-111111111111",
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/lib/navigation/use-org-router", () => ({
  useOrgRouter: () => ({ push: apiMocks.routerPush, replace: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => apiMocks.toastError(...args),
    success: (...args: unknown[]) => apiMocks.toastSuccess(...args),
  },
}));

vi.mock("@/lib/spellcheck-dictionary/client", () => ({
  createDictionaryClient: () => ({
    get: apiMocks.getDictionary,
    words: apiMocks.getWords,
    projects: apiMocks.getProjects,
    importWords: apiMocks.importWords,
    attachProject: apiMocks.attachProject,
    detachProject: apiMocks.detachProject,
    remove: apiMocks.remove,
  }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { project: { list: apiMocks.listProjects } },
    loading: false,
  }),
}));

function renderDetailPage({
  canWriteDictionaries = false,
}: { canWriteDictionaries?: boolean } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <DictionaryDetailPageContent
          organizationSlug="acme"
          dictionaryId="11111111-1111-4111-8111-111111111111"
          canWriteDictionaries={canWriteDictionaries}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("DictionaryDetailPageContent", () => {
  beforeEach(() => {
    apiMocks.getDictionary.mockReset();
    apiMocks.getWords.mockReset();
    apiMocks.getProjects.mockReset();
    apiMocks.importWords.mockReset();
    apiMocks.attachProject.mockReset();
    apiMocks.detachProject.mockReset();
    apiMocks.listProjects.mockReset();
    apiMocks.remove.mockReset();
    apiMocks.routerPush.mockReset();
    apiMocks.toastError.mockReset();
    apiMocks.toastSuccess.mockReset();

    apiMocks.getDictionary.mockResolvedValue({
      dictionary: {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Brand names",
        description: "Accepted tokens",
        status: "active",
        wordsVersion: 1,
        wordCount: 201,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    apiMocks.getProjects.mockResolvedValue({
      projects: [{ projectId: "project-1", projectName: "Marketing site", priority: 0 }],
    });
    apiMocks.listProjects.mockResolvedValue({
      projects: [
        { id: "project-1", name: "Marketing site" },
        { id: "project-2", name: "Help center" },
      ],
    });
    apiMocks.attachProject.mockResolvedValue({ projects: [] });
    apiMocks.remove.mockResolvedValue(undefined);
  });

  it("gives the dictionary and word list an explicit heading outline", async () => {
    renderDetailPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Brand names" })).toHaveAttribute(
      "data-typography-role",
      "page-title",
    );
    expect(screen.getByRole("heading", { level: 2, name: "Accepted words" })).toHaveAttribute(
      "data-typography-role",
      "section-title",
    );
  });

  it("shows each project's icon in the project list and the assign menu", async () => {
    const user = userEvent.setup();
    apiMocks.getProjects.mockResolvedValue({
      projects: [
        {
          projectId: "project-1",
          projectName: "Marketing site",
          projectIcon: { type: "icon", name: "megaphone", color: "peach" },
          priority: 0,
        },
      ],
    });
    apiMocks.listProjects.mockResolvedValue({
      projects: [
        { id: "project-1", name: "Marketing site" },
        {
          id: "project-2",
          name: "Help center",
          icon: { type: "icon", name: "chat-circle", color: "butter" },
        },
      ],
    });

    renderDetailPage({ canWriteDictionaries: true });

    const assigned = await screen.findByText("Marketing site");
    const row = assigned.closest("span.flex") as HTMLElement;
    expect(row.querySelector('[data-slot="project-icon-tile"]')).toHaveAttribute(
      "data-color",
      "peach",
    );

    await user.click(screen.getByRole("button", { name: "Assign project" }));
    const option = await screen.findByRole("menuitem", { name: "Help center" });
    expect(option.querySelector('[data-slot="project-icon-tile"]')).toHaveAttribute(
      "data-color",
      "butter",
    );
  });

  it("loads later dictionary words when Load more is clicked", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockImplementation(async (args: { query?: { offset?: string } }) => {
      const offset = Number(args.query?.offset ?? "0");
      if (offset === 0) {
        return {
          words: [{ id: "word-1", locale: "en-US", word: "AuthKit", createdAt: "2026-01-01" }],
          total: 2,
        };
      }
      return {
        words: [{ id: "word-2", locale: "en-US", word: "Hyperlocalise", createdAt: "2026-01-01" }],
        total: 2,
      };
    });

    renderDetailPage();

    await waitFor(() => {
      expect(screen.getByText("AuthKit")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Dictionaries" })).toHaveAttribute(
      "href",
      "/en/org/acme/dictionaries",
    );
    expect(screen.getByText("Accepted tokens")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Used in projects" })).toBeInTheDocument();
    expect(screen.getByText("Marketing site")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assign project" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import .txt" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export .txt" })).toBeInTheDocument();
    expect(screen.queryByText("Hyperlocalise")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Load more" }));

    await waitFor(() => {
      expect(screen.getByText("Hyperlocalise")).toBeInTheDocument();
    });
    expect(apiMocks.getWords).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({ offset: "1" }),
      }),
    );
  });

  it("imports words into the locale selected when the file was chosen", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.importWords.mockResolvedValue({});
    const { container } = renderDetailPage({ canWriteDictionaries: true });
    const { promise, resolve } = Promise.withResolvers<string>();
    const file = Object.assign(new File(["AuthKit"], "words.txt", { type: "text/plain" }), {
      text: () => promise,
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, file);

    const localeInput = screen.getByRole("textbox", { name: "Locale" });
    await user.clear(localeInput);
    await user.type(localeInput, "de-DE");
    resolve("AuthKit");

    await waitFor(() => {
      expect(apiMocks.importWords).toHaveBeenCalledWith(
        expect.objectContaining({ json: { locale: "en-US", content: "AuthKit" } }),
      );
    });
  });

  it("assigns a project from the project panel", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });

    renderDetailPage({ canWriteDictionaries: true });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Assign project" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Assign project" }));
    await user.click(await screen.findByRole("menuitem", { name: "Help center" }));

    await waitFor(() => {
      expect(apiMocks.attachProject).toHaveBeenCalledWith(
        expect.objectContaining({
          json: { projectId: "project-2" },
        }),
      );
    });
  });

  it("deletes the dictionary after confirmation and returns to the list", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });

    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete dictionary" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Delete this dictionary?" });
    expect(dialog).toHaveTextContent(
      "This permanently deletes Brand names and all of its accepted words. This action cannot be undone.",
    );

    await user.click(within(dialog).getByRole("button", { name: "Delete dictionary" }));

    await waitFor(() => {
      expect(apiMocks.remove).toHaveBeenCalledWith({
        param: {
          organizationSlug: "acme",
          dictionaryId: "11111111-1111-4111-8111-111111111111",
        },
      });
    });
    expect(apiMocks.routerPush).toHaveBeenCalledWith("/org/acme/dictionaries");
    expect(apiMocks.toastSuccess).toHaveBeenCalled();
  });

  it("keeps the page open and toasts when dictionary delete fails", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.remove.mockRejectedValue(new Error("Insufficient permissions"));

    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete dictionary" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Delete this dictionary?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete dictionary" }));

    await waitFor(() => {
      expect(apiMocks.toastError).toHaveBeenCalledWith("Insufficient permissions");
    });
    expect(apiMocks.routerPush).not.toHaveBeenCalled();
    expect(apiMocks.toastSuccess).not.toHaveBeenCalled();
    expect(
      screen.getByRole("alertdialog", { name: "Delete this dictionary?" }),
    ).toBeInTheDocument();
  });
});
