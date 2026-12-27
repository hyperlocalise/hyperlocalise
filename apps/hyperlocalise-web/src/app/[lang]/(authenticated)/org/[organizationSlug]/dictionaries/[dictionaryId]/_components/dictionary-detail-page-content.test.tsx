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
  addWord: vi.fn(),
  importWords: vi.fn(),
  bulkWords: vi.fn(),
  removeWord: vi.fn(),
  updateWord: vi.fn(),
  update: vi.fn(),
  attachProject: vi.fn(),
  detachProject: vi.fn(),
  listProjects: vi.fn(),
  remove: vi.fn(),
  routerPush: vi.fn(),
  toast: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ prefetch: () => {} }),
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
  toast: Object.assign((...args: unknown[]) => apiMocks.toast(...args), {
    error: (...args: unknown[]) => apiMocks.toastError(...args),
    success: (...args: unknown[]) => apiMocks.toastSuccess(...args),
  }),
}));

vi.mock("@/lib/spellcheck-dictionary/client", () => ({
  createDictionaryClient: () => ({
    get: apiMocks.getDictionary,
    words: apiMocks.getWords,
    projects: apiMocks.getProjects,
    addWord: apiMocks.addWord,
    importWords: apiMocks.importWords,
    bulkWords: apiMocks.bulkWords,
    removeWord: apiMocks.removeWord,
    updateWord: apiMocks.updateWord,
    update: apiMocks.update,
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
    apiMocks.addWord.mockReset();
    apiMocks.importWords.mockReset();
    apiMocks.bulkWords.mockReset();
    apiMocks.removeWord.mockReset();
    apiMocks.updateWord.mockReset();
    apiMocks.update.mockReset();
    apiMocks.toast.mockReset();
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
        localeCounts: [{ locale: "en-US", count: 2 }],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    apiMocks.getProjects.mockResolvedValue({
      projects: [{ projectId: "project-1", projectName: "Marketing site", priority: 0 }],
    });
    apiMocks.listProjects.mockResolvedValue({
      projects: [
        { id: "project-1", name: "Marketing site", sourceLocale: "en-US", targetLocales: [] },
        {
          id: "project-2",
          name: "Help center",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR", "de-DE"],
        },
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
        { id: "project-1", name: "Marketing site", targetLocales: [] },
        {
          id: "project-2",
          name: "Help center",
          targetLocales: ["fr-FR"],
          icon: { type: "icon", name: "chat-circle", color: "butter" },
        },
      ],
    });

    renderDetailPage({ canWriteDictionaries: true });

    const assigned = await screen.findByText("Marketing site");
    const row = assigned.closest("li") as HTMLElement;
    expect(row.querySelector('[data-slot="project-icon-tile"]')).toHaveAttribute(
      "data-color",
      "peach",
    );

    await user.click(screen.getByRole("button", { name: "Assign project" }));
    const option = await screen.findByRole("option", { name: /Help center/ });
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
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add many" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export .txt" })).toBeInTheDocument();
    expect(screen.queryByText("Hyperlocalise")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show 1 more" }));

    await waitFor(() => {
      expect(screen.getByText("Hyperlocalise")).toBeInTheDocument();
    });
    expect(apiMocks.getWords).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({ offset: "1" }),
      }),
    );
  });

  it("says the words failed to load, not that the locale is empty, and loads them again", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockRejectedValueOnce(new Error("Internal server error"));
    apiMocks.getWords.mockResolvedValue({
      words: [{ id: "word-1", locale: "en-US", word: "AuthKit", createdAt: "2026-01-01" }],
      total: 1,
    });
    renderDetailPage({ canWriteDictionaries: true });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Couldn't load words for .*en-US/);
    expect(screen.queryByText(/No words/)).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Word or phrase" }), "Draft");

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("AuthKit")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Word or phrase" })).toHaveValue("Draft");
    expect(apiMocks.getDictionary).toHaveBeenCalledTimes(1);
  });

  it("keeps the loaded words when a later page fails, and retries only that page", async () => {
    const user = userEvent.setup();
    let failing = true;
    apiMocks.getWords.mockImplementation(async (args: { query: { offset: string } }) => {
      if (args.query.offset === "0") {
        return {
          words: [{ id: "word-1", locale: "en-US", word: "AuthKit", createdAt: "2026-01-01" }],
          total: 2,
        };
      }
      if (failing) throw new Error("Internal server error");
      return {
        words: [{ id: "word-2", locale: "en-US", word: "Hyperlocalise", createdAt: "2026-01-01" }],
        total: 2,
      };
    });
    renderDetailPage();

    await user.click(await screen.findByRole("button", { name: "Show 1 more" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Couldn't load more words for .*en-US/);
    expect(screen.getByText("AuthKit")).toBeInTheDocument();

    failing = false;
    apiMocks.getWords.mockClear();
    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Hyperlocalise")).toBeInTheDocument();
    expect(screen.getByText("AuthKit")).toBeInTheDocument();
    expect(apiMocks.getWords.mock.calls.map(([args]) => args.query.offset)).toEqual(["1"]);
  });

  it("keeps the locale, sort order and search when it retries a failed search", async () => {
    const user = userEvent.setup();
    let failing = true;
    apiMocks.getDictionary.mockResolvedValue({
      dictionary: {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Brand names",
        description: "",
        status: "active",
        wordsVersion: 1,
        wordCount: 80,
        localeCounts: [
          { locale: "en-US", count: 40 },
          { locale: "fr-FR", count: 40 },
        ],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    apiMocks.getWords.mockImplementation(async (args: { query: { q: string; locale: string } }) => {
      if (args.query.q && failing) throw new Error("Internal server error");
      return {
        words: [
          {
            id: `word-${args.query.locale}`,
            locale: args.query.locale,
            word: `Paiement${args.query.q}`,
            createdAt: "2026-01-01",
          },
        ],
        total: 1,
      };
    });
    renderDetailPage();

    await user.click(await screen.findByRole("button", { name: "French (France) 40" }));
    await user.click(await screen.findByRole("button", { name: /Sort/ }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Newest" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await user.type(await screen.findByRole("searchbox", { name: "Search words" }), "pai");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Couldn't load words for .*fr-FR/);
    expect(screen.queryByText(/No matches|matches/)).not.toBeInTheDocument();

    failing = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Paiementpai")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search words" })).toHaveValue("pai");
    expect(apiMocks.getWords).toHaveBeenLastCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({ locale: "fr-FR", q: "pai", sort: "newest" }),
      }),
    );
  });

  it("imports a locale,word CSV into each locale it names and reports skipped lines", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.importWords.mockImplementation(async (args: { json: { locale: string } }) => ({
      import:
        args.json.locale === "fr-FR"
          ? {
              imported: 0,
              skipped: 0,
              duplicates: 0,
              invalid: 1,
              skippedLines: [{ line: 1, word: "bad word", reason: "invalid_characters" }],
            }
          : { imported: 1, skipped: 0, duplicates: 0, invalid: 0, skippedLines: [] },
    }));
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog", { name: "Import words" });
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(
      input,
      new File(["locale,word\nen-US,AuthKit\nfr-FR,bad word\n"], "brand.csv", {
        type: "text/csv",
      }),
    );
    expect(await within(dialog).findByText("brand.csv")).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "Import into" })).toHaveTextContent(
      "All languages in the file",
    );
    const words = within(dialog).getByRole("list", { name: "Words per language" });
    expect(
      within(words)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([expect.stringMatching(/en-US.*1$/), expect.stringMatching(/fr-FR.*1New$/)]);

    await user.click(within(dialog).getByRole("button", { name: "Import words" }));

    await waitFor(() => {
      expect(apiMocks.importWords).toHaveBeenCalledWith(
        expect.objectContaining({
          json: {
            locale: "en-US",
            content: "AuthKit",
            dryRun: false,
            origin: "file",
            fileName: "brand.csv",
          },
        }),
      );
    });
    expect(apiMocks.importWords).toHaveBeenCalledWith(
      expect.objectContaining({ json: expect.objectContaining({ locale: "fr-FR" }) }),
    );
    const title = await screen.findByText(/^Imported 1 word · 1 skipped/);
    const result = title.closest<HTMLElement>('[role="status"]');
    expect(result).toHaveTextContent("Line 3");
  });

  it("keeps going when one part of an import fails and says what was saved", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.importWords.mockImplementation(async (args: { json: { locale: string } }) => {
      if (args.json.locale === "en-US") throw new Error("The server is busy.");
      return { import: { imported: 1, skipped: 0, duplicates: 0, invalid: 0, skippedLines: [] } };
    });
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog", { name: "Import words" });
    await user.upload(
      dialog.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(["locale,word\nen-US,AuthKit\nfr-FR,Paiement\n"], "brand.csv", {
        type: "text/csv",
      }),
    );
    await user.click(await within(dialog).findByRole("button", { name: "Import words" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't import all the words");
    expect(alert).toHaveTextContent("1 word was added, then some failed.");
    expect(alert).toHaveTextContent("Words already added are skipped.");
    expect(apiMocks.importWords).toHaveBeenCalledTimes(2);
  });

  it("says in the dialog that an import failed, and keeps the file and locale to try again", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.importWords.mockRejectedValueOnce(new Error("The server is busy."));
    apiMocks.importWords.mockResolvedValue({
      import: { imported: 2, skipped: 0, duplicates: 0, invalid: 0, skippedLines: [] },
    });
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog", { name: "Import words" });
    await user.upload(
      dialog.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(["locale,word\nen-US,AuthKit\nfr-FR,Paiement\n"], "brand.csv", {
        type: "text/csv",
      }),
    );
    const into = within(dialog).getByRole("combobox", { name: "Import into" });
    await user.click(into);
    await user.click(await screen.findByRole("option", { name: /en-US only/ }));
    await user.click(within(dialog).getByRole("button", { name: "Import words" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't import those wordsThe server is busy.",
    );
    expect(apiMocks.toastError).not.toHaveBeenCalled();
    expect(within(dialog).getByText("brand.csv")).toBeInTheDocument();
    expect(into).toHaveTextContent("en-US only");

    await user.click(within(dialog).getByRole("button", { name: "Import words" }));

    expect(await screen.findByText(/^Imported 2 words/)).toBeInTheDocument();
    const [first, second] = apiMocks.importWords.mock.calls.map(([args]) => args.json);
    expect(second).toEqual(first);
  });

  it("explains a bad import file in the dialog and has nothing to import then", async () => {
    const user = userEvent.setup({ applyAccept: false, pointerEventsCheck: 0 });
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog", { name: "Import words" });
    const input = () => dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    const submit = within(dialog).getByRole("button", { name: "Import words" });
    const tooLarge = new File(["AuthKit"], "large.txt");
    Object.defineProperty(tooLarge, "size", { value: 10 * 1024 * 1024 + 1 });
    const unreadable = new File(["AuthKit"], "unreadable.txt");
    Object.defineProperty(unreadable, "text", {
      value: () => Promise.reject(new Error("NotReadableError")),
    });

    for (const [file, message] of [
      [new File(["%PDF"], "words.pdf"), "Choose a .txt, .csv or .dic file."],
      [tooLarge, "That file is larger than 10 MB."],
      [new File(["\n"], "empty.txt"), "That file has no words."],
      [unreadable, "Couldn't read that file."],
    ] as const) {
      await user.upload(input(), new File(["AuthKit"], "good.txt"));
      await waitFor(() => expect(submit).toBeEnabled());
      expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();

      await user.click(within(dialog).getByRole("button", { name: "Remove good.txt" }));
      await user.upload(input(), file);
      await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent(message));
      expect(within(dialog).queryByText("good.txt")).not.toBeInTheDocument();
      expect(submit).toBeDisabled();
    }
    expect(apiMocks.importWords).not.toHaveBeenCalled();
    expect(apiMocks.toastError).not.toHaveBeenCalled();
  });

  it("searches the words of a large locale and deletes the selected ones with undo", async () => {
    const user = userEvent.setup();
    apiMocks.getDictionary.mockResolvedValue({
      dictionary: {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Brand names",
        description: "",
        status: "active",
        wordsVersion: 1,
        wordCount: 40,
        localeCounts: [{ locale: "en-US", count: 40 }],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    apiMocks.getWords.mockImplementation(async (args: { query?: { q?: string } }) =>
      args.query?.q
        ? {
            words: [
              {
                id: "word-1",
                locale: "en-US",
                word: "AuthKit",
                createdAt: "2026-01-01",
                source: "import",
                createdBy: null,
              },
            ],
            total: 1,
          }
        : {
            words: Array.from({ length: 40 }, (_, index) => ({
              id: `word-${index}`,
              locale: "en-US",
              word: `Word${index}`,
              createdAt: "2026-01-01",
              source: "manual",
              createdBy: { userId: "user-1", name: "Mai Tran" },
            })),
            total: 40,
          },
    );
    apiMocks.bulkWords.mockResolvedValue({ deleted: 1 });
    apiMocks.importWords.mockResolvedValue({
      import: { imported: 1, skipped: 0, duplicates: 0, invalid: 0, skippedLines: [] },
    });

    renderDetailPage({ canWriteDictionaries: true });

    expect(await screen.findAllByText("Mai Tran")).not.toHaveLength(0);
    await user.type(screen.getByRole("searchbox", { name: "Search words" }), "auth");
    expect(await screen.findByText("1 match")).toBeInTheDocument();
    expect(screen.getByText("Imported file")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select AuthKit" }));
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(apiMocks.bulkWords).toHaveBeenCalledWith(
        expect.objectContaining({ json: { action: "delete", wordIds: ["word-1"] } }),
      );
    });
    const bar = within(screen.getByRole("toolbar", { name: "Actions for selected rows" }));
    expect(await bar.findByText("Removed 1 word from en-US")).toBeInTheDocument();
    await user.click(bar.getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(apiMocks.importWords).toHaveBeenCalledWith(
        expect.objectContaining({
          json: { locale: "en-US", content: "AuthKit", origin: "paste" },
        }),
      );
    });
  });

  it("recovers when checking pasted words fails, and adds only checked words", async () => {
    const user = userEvent.setup();
    let failing = true;
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.importWords.mockImplementation(async (args: { json: { content: string } }) => {
      if (failing) throw new Error("Internal server error");
      const imported = args.json.content.split("\n").length;
      return { import: { imported, skipped: 0, duplicates: 0, invalid: 0, skippedLines: [] } };
    });
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Add many" }));
    const dialog = await screen.findByRole("dialog", { name: "Add many words" });
    const field = within(dialog).getByRole("textbox", { name: "Words" });
    await user.type(field, "AuthKit");

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't check these words.");
    expect(within(dialog).queryByText("Checking…")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Add words" })).toBeDisabled();

    // Editing checks the new text by itself. Trying again sends that text, not the first one.
    apiMocks.importWords.mockClear();
    await user.type(field, "{Enter}Webhook");
    await waitFor(() => {
      expect(apiMocks.importWords).toHaveBeenCalledWith(
        expect.objectContaining({
          json: expect.objectContaining({ content: "AuthKit\nWebhook", dryRun: true }),
        }),
      );
    });
    const retry = await within(dialog).findByRole("button", { name: "Try again" });
    failing = false;
    apiMocks.importWords.mockClear();
    await user.click(retry);

    const add = await within(dialog).findByRole("button", { name: "Add 2 words" });
    expect(field).toHaveValue("AuthKit\nWebhook");
    expect(apiMocks.importWords).toHaveBeenCalledTimes(1);
    expect(apiMocks.importWords).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          locale: "en-US",
          content: "AuthKit\nWebhook",
          dryRun: true,
        }),
      }),
    );

    await user.click(add);
    expect(await screen.findByText("Added 2 words to en-US")).toBeInTheDocument();
    expect(apiMocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("explains why a typed word can't be added", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    renderDetailPage({ canWriteDictionaries: true });

    const field = await screen.findByRole("textbox", { name: "Word or phrase" });
    await user.type(field, "hello!");
    expect(
      screen.getByText(
        "Use only letters, digits, spaces, apostrophes, hyphens, dots and ampersands.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("6/64")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add word" })).toBeDisabled();

    await user.clear(field);
    await user.click(field);
    await user.paste("a".repeat(73));
    expect(
      screen.getByText("Keep words and phrases to 64 characters or fewer."),
    ).toBeInTheDocument();
    expect(screen.getByText("73/64")).toBeInTheDocument();
  });

  it("adds a phrase and labels phrases in the word grid", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({
      words: [
        { id: "word-1", locale: "en-US", word: "Hyper Localise", createdAt: "2026-01-01" },
        { id: "word-2", locale: "en-US", word: "Node.js", createdAt: "2026-01-01" },
      ],
      total: 2,
    });
    renderDetailPage({ canWriteDictionaries: true });

    expect((await screen.findByText(/^Hyper Localise/)).textContent).toBe(
      "Hyper Localise · phrase",
    );
    expect(screen.getByText("Node.js").textContent).toBe("Node.js");

    await user.type(screen.getByRole("textbox", { name: "Word or phrase" }), "Big  Blue");
    await user.click(screen.getByRole("button", { name: "Add word" }));
    await waitFor(() => {
      expect(apiMocks.addWord).toHaveBeenCalledWith(
        expect.objectContaining({ json: { locale: "en-US", word: "Big Blue" } }),
      );
    });
  });

  it("marks case-sensitive words and turns Match case on from the word popover", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({
      words: [
        {
          id: "word-1",
          locale: "en-US",
          word: "iPhone",
          createdAt: "2026-01-01T00:00:00.000Z",
          matchCase: true,
        },
        {
          id: "word-2",
          locale: "en-US",
          word: "AuthKit",
          createdAt: "2026-01-01T00:00:00.000Z",
          source: "manual",
          createdBy: { userId: "user-1", name: "Mai Tran" },
          matchCase: false,
        },
      ],
      total: 2,
    });
    apiMocks.updateWord.mockResolvedValue({ word: {} });
    renderDetailPage({ canWriteDictionaries: true });

    expect(await screen.findByRole("button", { name: /iPhone.*Match case is on/ })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "AuthKit" }));

    expect(await screen.findByText(/^Added by Mai Tran/)).toBeInTheDocument();
    expect(screen.getByText("only")).toBeInTheDocument();
    const toggle = screen.getByRole("switch", { name: "Match case" });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);

    await waitFor(() => {
      expect(apiMocks.updateWord).toHaveBeenCalledWith({
        param: {
          organizationSlug: "acme",
          dictionaryId: "11111111-1111-4111-8111-111111111111",
          wordId: "word-2",
        },
        json: { matchCase: true },
      });
    });
  });

  it("keeps Match case when a removed word is restored", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({
      words: [
        {
          id: "word-1",
          locale: "en-US",
          word: "iPhone",
          createdAt: "2026-01-01",
          matchCase: true,
        },
      ],
      total: 1,
    });
    apiMocks.removeWord.mockResolvedValue(undefined);
    apiMocks.importWords.mockResolvedValue({ import: {} });
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: /Remove iPhone/ }));
    expect(await screen.findByText("Removed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo removing iPhone" }));

    await waitFor(() => {
      expect(apiMocks.importWords).toHaveBeenCalledWith(
        expect.objectContaining({
          json: { locale: "en-US", content: "iPhone", origin: "paste", matchCase: true },
        }),
      );
    });
    expect(await screen.findByText("Restored")).toBeInTheDocument();
    expect(apiMocks.toast).not.toHaveBeenCalled();
    expect(apiMocks.importWords).toHaveBeenCalledTimes(1);
  });

  it("removes a project without asking, and gives it its old place back", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.getProjects.mockResolvedValue({
      projects: [{ projectId: "project-1", projectName: "Marketing site", priority: 2 }],
    });
    apiMocks.detachProject.mockResolvedValue(undefined);
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Remove from Marketing site" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await user.click(
      await screen.findByRole("button", { name: "Undo removing from Marketing site" }),
    );

    await waitFor(() =>
      expect(apiMocks.attachProject).toHaveBeenCalledWith(
        expect.objectContaining({ json: { projectId: "project-1", priority: 2 } }),
      ),
    );
    expect(await screen.findByText("Restored")).toBeInTheDocument();
  });

  it("says why a project was not removed", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.detachProject.mockRejectedValue(new Error("Only a manager can change this."));
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Remove from Marketing site" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only a manager can change this.");
  });

  it("shares a locale's words with its regional variants", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.listProjects.mockResolvedValue({
      projects: [
        {
          id: "project-1",
          name: "Marketing site",
          sourceLocale: "en-US",
          targetLocales: ["en-GB", "en-AU", "fr-FR"],
        },
      ],
    });
    apiMocks.update.mockResolvedValue({ dictionary: {} });
    renderDetailPage({ canWriteDictionaries: true });

    expect(await screen.findByRole("heading", { name: "Regional variants" })).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Use en-US words for en-AU and en-GB" }));

    await waitFor(() => {
      expect(apiMocks.update).toHaveBeenCalledWith(
        expect.objectContaining({ json: { sharedLocales: ["en-US"] } }),
      );
    });
  });

  it("shows the draft banner and activates the dictionary from it", async () => {
    const user = userEvent.setup();
    apiMocks.getDictionary.mockResolvedValue({
      dictionary: {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Brand names",
        description: "",
        status: "draft",
        wordsVersion: 1,
        wordCount: 2,
        localeCounts: [{ locale: "en-US", count: 2 }],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.update.mockResolvedValue({
      dictionary: { id: "11111111-1111-4111-8111-111111111111", name: "Brand names" },
    });
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Activate" }));

    await waitFor(() => {
      expect(apiMocks.update).toHaveBeenCalledWith(
        expect.objectContaining({ json: { status: "active" } }),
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
    expect(await screen.findByRole("option", { name: /Help center/ })).toHaveTextContent(
      "3 languages",
    );
    await user.click(screen.getByRole("option", { name: /Help center/ }));

    await waitFor(() => {
      expect(apiMocks.attachProject).toHaveBeenCalledWith(
        expect.objectContaining({
          json: { projectId: "project-2" },
        }),
      );
    });
  });

  it("shows that assigned projects failed to load, offers none, and loads them again", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({
      words: [{ id: "word-1", locale: "en-US", word: "AuthKit", createdAt: "2026-01-01" }],
      total: 1,
    });
    apiMocks.getProjects.mockRejectedValueOnce(new Error("Internal server error"));
    renderDetailPage({ canWriteDictionaries: true });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load assigned projects.");
    expect(screen.queryByText("Not used in any project yet.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assign project" })).not.toBeInTheDocument();
    expect(await screen.findByText("AuthKit")).toBeInTheDocument();
    const wordRequests = apiMocks.getWords.mock.calls.length;

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Marketing site")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(apiMocks.getWords).toHaveBeenCalledTimes(wordRequests);
    await user.click(screen.getByRole("button", { name: "Assign project" }));
    expect(await screen.findByRole("option", { name: /Help center/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Marketing site/ })).not.toBeInTheDocument();
  });

  it("keeps the assigned projects when the workspace's projects fail to load", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.listProjects.mockRejectedValueOnce(new Error("Internal server error"));
    renderDetailPage({ canWriteDictionaries: true });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the projects you can assign.");
    expect(await screen.findByText("Marketing site")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assign project" })).not.toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    await user.click(await screen.findByRole("button", { name: "Assign project" }));
    expect(await screen.findByRole("option", { name: /Help center/ })).toBeInTheDocument();
  });

  it.each([
    ["No projects yet", "This workspace has no projects yet.", []],
    [
      "No other projects",
      "Every project in this workspace already uses this dictionary.",
      [{ id: "project-1", name: "Marketing site", targetLocales: [] }],
    ],
  ])("says %s when there is nothing to assign", async (title, help, workspaceProjects) => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.listProjects.mockResolvedValue({ projects: workspaceProjects });
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "Assign project" }));

    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(help)).toBeInTheDocument();
  });

  it("offers no project when the list fails to reload after one was assigned", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    renderDetailPage({ canWriteDictionaries: true });
    await screen.findByText("Marketing site");
    apiMocks.getProjects.mockRejectedValue(new Error("Internal server error"));

    await user.click(screen.getByRole("button", { name: "Assign project" }));
    await user.click(await screen.findByRole("option", { name: /Help center/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load assigned projects.");
    expect(screen.getByText("Marketing site")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assign project" })).not.toBeInTheDocument();
    expect(apiMocks.attachProject).toHaveBeenCalledTimes(1);
  });

  it("says under the word field why a word was not added, and keeps the word", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.addWord.mockRejectedValue(new Error("This dictionary is full"));
    renderDetailPage({ canWriteDictionaries: true });

    const field = await screen.findByRole("textbox", { name: "Word or phrase" });
    await user.type(field, "Hyperlocalise");
    await user.click(screen.getByRole("button", { name: "Add word" }));

    const failure = await screen.findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't add that word");
    expect(failure).toHaveTextContent("This dictionary is full");
    expect(field.closest("form")).toContainElement(failure);
    expect(field).toHaveValue("Hyperlocalise");
    expect(apiMocks.toastError).not.toHaveBeenCalled();
  });

  it("deletes the dictionary after confirmation and returns to the list", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });

    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete dictionary" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Delete Brand names?" });
    expect(dialog).toHaveTextContent(
      "Its 201 accepted words are deleted too. Spellcheck may start flagging these words again in Marketing site. You can't undo this.",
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

  it("archives the dictionary instead of deleting it", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.update.mockRejectedValueOnce(new Error("Insufficient permissions"));
    apiMocks.update.mockResolvedValue({
      dictionary: { id: "11111111-1111-4111-8111-111111111111", name: "Brand names" },
    });
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete dictionary" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Brand names?" });
    const archive = within(dialog).getByRole("button", { name: "Archive instead" });

    await user.click(archive);
    const failure = await within(dialog).findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't save the dictionary");
    expect(failure).toHaveTextContent("Insufficient permissions");
    expect(apiMocks.toastError).not.toHaveBeenCalled();

    await waitFor(() => expect(archive).toBeEnabled());
    await user.click(archive);
    await waitFor(() => {
      expect(
        screen.queryByRole("alertdialog", { name: "Delete Brand names?" }),
      ).not.toBeInTheDocument();
    });
    expect(apiMocks.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ json: { status: "archived" } }),
    );
    expect(apiMocks.remove).not.toHaveBeenCalled();
    expect(apiMocks.routerPush).not.toHaveBeenCalled();
  });

  it("says so when the projects that use the dictionary are not known", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.getProjects.mockRejectedValue(new Error("Internal server error"));
    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete dictionary" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Delete Brand names?" });
    expect(dialog).toHaveTextContent("We couldn't check which projects use it.");
    expect(dialog).not.toHaveTextContent("No project uses it");
  });

  it("says in the dialog why the dictionary was not deleted", async () => {
    const user = userEvent.setup();
    apiMocks.getWords.mockResolvedValue({ words: [], total: 0 });
    apiMocks.remove.mockRejectedValue(new Error("Insufficient permissions"));

    renderDetailPage({ canWriteDictionaries: true });

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete dictionary" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Delete Brand names?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete dictionary" }));

    const failure = await within(dialog).findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't delete the dictionary");
    expect(failure).toHaveTextContent("Insufficient permissions");
    expect(apiMocks.toastError).not.toHaveBeenCalled();
    expect(apiMocks.routerPush).not.toHaveBeenCalled();
    expect(apiMocks.toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Delete Brand names?" })).toBeInTheDocument();
  });
});
