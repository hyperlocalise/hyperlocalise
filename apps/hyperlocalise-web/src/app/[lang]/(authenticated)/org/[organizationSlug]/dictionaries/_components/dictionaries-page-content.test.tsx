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

import { DictionariesPageContent } from "./dictionaries-page-content";

const apiMocks = vi.hoisted(() => ({
  listDictionaries: vi.fn(),
  createDictionary: vi.fn(),
  routerPush: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ prefetch: () => {} }),
  usePathname: () => "/en/org/acme/dictionaries",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/lib/navigation/use-org-router", () => ({
  useOrgRouter: () => ({
    push: apiMocks.routerPush,
    replace: vi.fn(),
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => apiMocks.toastError(...args),
  },
}));

vi.mock("@/lib/spellcheck-dictionary/client", () => ({
  createDictionaryClient: () => ({
    list: apiMocks.listDictionaries,
    create: apiMocks.createDictionary,
  }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: false }),
}));

function dictionaryRecord(input: { id: string; name: string }) {
  return {
    id: input.id,
    name: input.name,
    description: "",
    status: "active" as const,
    wordsVersion: 1,
    wordCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function renderDictionariesPage({
  canWriteDictionaries = false,
}: {
  canWriteDictionaries?: boolean;
} = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <DictionariesPageContent
          organizationSlug="acme"
          canWriteDictionaries={canWriteDictionaries}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("DictionariesPageContent", () => {
  beforeEach(() => {
    apiMocks.listDictionaries.mockReset();
    apiMocks.createDictionary.mockReset();
    apiMocks.routerPush.mockReset();
    apiMocks.toastError.mockReset();
    apiMocks.listDictionaries.mockResolvedValue({ dictionaries: [], total: 0 });
  });

  it("loads later dictionaries when Load more is clicked", async () => {
    const user = userEvent.setup();
    apiMocks.listDictionaries.mockImplementation(async (args: { query?: { offset?: string } }) => {
      const offset = Number(args.query?.offset ?? "0");
      if (offset === 0) {
        return {
          dictionaries: [dictionaryRecord({ id: "dict-1", name: "Brand names" })],
          total: 2,
        };
      }
      return {
        dictionaries: [dictionaryRecord({ id: "dict-2", name: "Product terms" })],
        total: 2,
      };
    });

    renderDictionariesPage();

    await waitFor(() => {
      expect(screen.getByText("Brand names")).toBeInTheDocument();
    });
    const table = screen.getByRole("table", { name: "Dictionaries" });
    expect(within(table).getByRole("columnheader", { name: "Words" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Status" })).toBeInTheDocument();
    expect(screen.queryByText("Product terms")).not.toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: "Load more" }));

    await waitFor(() => {
      expect(screen.getByText("Product terms")).toBeInTheDocument();
    });
    expect(apiMocks.listDictionaries).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({ offset: "1" }),
      }),
    );
  });

  it("keeps the dialog open and says why when creating a dictionary fails", async () => {
    const user = userEvent.setup();
    apiMocks.createDictionary.mockRejectedValue(new Error("Insufficient permissions"));

    renderDictionariesPage({ canWriteDictionaries: true });

    expect(
      await screen.findByRole("heading", { name: "Teach spellcheck your words" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Add words by language")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dictionaries", pressed: true })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create dictionary" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Product terms");
    await user.type(
      within(dialog).getByRole("textbox", { name: "Description" }),
      "Names of our products",
    );
    await user.click(within(dialog).getByRole("button", { name: "Create dictionary" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Insufficient permissions");
    expect(apiMocks.toastError).not.toHaveBeenCalled();
    expect(apiMocks.createDictionary).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          name: "Product terms",
          description: "Names of our products",
        }),
      }),
    );
    expect(within(dialog).getByText("Insufficient permissions")).toBeInTheDocument();
  });

  it("asks for a name, then opens the dictionary it created", async () => {
    const user = userEvent.setup();
    apiMocks.createDictionary.mockResolvedValue({ dictionary: { id: "dict-9" } });

    renderDictionariesPage({ canWriteDictionaries: true });

    await screen.findByRole("heading", { name: "Teach spellcheck your words" });
    await user.click(screen.getByRole("button", { name: "Create dictionary" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: "Name" });
    await user.type(name, "  ");
    await user.click(within(dialog).getByRole("button", { name: "Create dictionary" }));
    expect(await within(dialog).findByText("Enter a name.")).toBeInTheDocument();
    expect(apiMocks.createDictionary).not.toHaveBeenCalled();

    await user.type(name, "Product terms");
    await user.click(within(dialog).getByRole("button", { name: "Create dictionary" }));

    await waitFor(() => {
      expect(apiMocks.routerPush).toHaveBeenCalledWith("/org/acme/dictionaries/dict-9");
    });
    expect(apiMocks.createDictionary).toHaveBeenCalledWith({
      param: { organizationSlug: "acme" },
      json: { name: "Product terms", description: undefined },
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("filters the list by the search text", async () => {
    const user = userEvent.setup();
    apiMocks.listDictionaries.mockResolvedValue({
      dictionaries: [
        dictionaryRecord({ id: "dict-1", name: "Brand names" }),
        dictionaryRecord({ id: "dict-2", name: "Product terms" }),
      ],
      total: 2,
    });

    renderDictionariesPage();

    expect(await screen.findByText("Brand names")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.type(await screen.findByPlaceholderText("Name or description…"), "product");
    expect(screen.queryByText("Brand names")).not.toBeInTheDocument();
    expect(screen.getByText("Product", { selector: "mark" })).toBeInTheDocument();
  });
});
