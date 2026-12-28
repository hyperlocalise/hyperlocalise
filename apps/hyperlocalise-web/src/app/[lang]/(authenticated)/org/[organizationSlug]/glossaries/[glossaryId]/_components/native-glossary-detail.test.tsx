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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { NativeGlossaryDetail } from "./native-glossary-detail";

const mocks = vi.hoisted(() => ({
  getGlossary: vi.fn(),
  updateGlossary: vi.fn(),
  pageConcepts: vi.fn(),
  deleteConcept: vi.fn(),
  updateTerm: vi.fn(),
  toastWarning: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: mocks.toastWarning, info: mocks.toastInfo },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/glossaries/glossary-1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      glossary: {
        get: mocks.getGlossary,
        update: mocks.updateGlossary,
        concepts: {
          page: mocks.pageConcepts,
          authors: async () => ({ authors: [] }),
          delete: mocks.deleteConcept,
        },
        terms: { update: mocks.updateTerm },
        projects: { list: async () => ({ projects: [] }) },
      },
      member: { list: async () => ({ members: [] }) },
      savedView: { list: async () => [] },
    },
  }),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: { $get: async () => new Response(JSON.stringify({ projects: [] })) },
        },
      },
    },
  },
}));

const nativeGlossary = {
  id: "glossary-1",
  name: "Brand terms",
  description: "",
  source: "native",
  sourceLocale: "en-US",
  languages: [
    { locale: "en-US", name: "English (United States)", isSource: true },
    { locale: "fr-FR", name: "French (France)", isSource: false },
  ],
};

const conceptsPage = {
  concepts: [],
  total: 0,
  usageStatusCounts: {},
  pagination: { hasMore: false },
  nextCursor: null,
};

const outage = () =>
  new GoSvcClientError({
    code: "service_unavailable",
    message: "The glossary service is not responding",
    status: 503,
  });

function renderDetail() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <NativeGlossaryDetail organizationSlug="acme" glossaryId="glossary-1" canManageGlossaries />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("NativeGlossaryDetail", () => {
  it("reads the glossary and its concepts again when both failed in an outage", async () => {
    mocks.getGlossary.mockRejectedValueOnce(outage());
    mocks.getGlossary.mockResolvedValue({ glossary: nativeGlossary, canContribute: true });
    mocks.pageConcepts.mockRejectedValueOnce(outage());
    mocks.pageConcepts.mockResolvedValue(conceptsPage);
    renderDetail();

    expect(await screen.findByText("Couldn't load the glossary")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("table")).toBeTruthy();
    expect(screen.queryByText("Couldn't load concepts")).toBeNull();
    expect(mocks.pageConcepts).toHaveBeenCalledTimes(2);
  });

  it("puts the previous icon back when the one picked can't be saved", async () => {
    const icon = { type: "emoji", emoji: "🎨", color: "blush" };
    mocks.getGlossary.mockResolvedValue({
      glossary: { ...nativeGlossary, icon },
      canContribute: true,
    });
    mocks.pageConcepts.mockResolvedValue(conceptsPage);
    let fail = (_error: Error) => {};
    mocks.updateGlossary.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    renderDetail();

    const button = await screen.findByRole("button", { name: "Change glossary icon" });
    const color = () =>
      button.querySelector<HTMLElement>('[data-slot="project-icon-tile"]')!.dataset.color;
    expect(color()).toBe("blush");
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole("radio", { name: "Mint" }));

    await waitFor(() => expect(color()).toBe("mint"));
    expect(mocks.updateGlossary).toHaveBeenCalledWith("acme", "glossary-1", {
      icon: { ...icon, color: "mint" },
    });
    fail(outage());
    expect(await screen.findByText("Couldn't save the glossary icon")).toBeTruthy();
    expect(color()).toBe("blush");
  });

  it("offers a retry when only the concepts fail to load", async () => {
    mocks.getGlossary.mockResolvedValue({ glossary: nativeGlossary, canContribute: true });
    mocks.pageConcepts.mockRejectedValueOnce(outage());
    mocks.pageConcepts.mockResolvedValue(conceptsPage);
    renderDetail();

    expect(await screen.findByText("Couldn't load concepts")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await vi.waitFor(() => expect(screen.queryByText("Couldn't load concepts")).toBeNull());
    expect(mocks.pageConcepts).toHaveBeenCalledTimes(2);
  });

  const concept = (id: string) => ({
    id,
    primaryTerm: id,
    definition: "",
    status: "approved",
    updatedAt: "2026-12-01T00:00:00.000Z",
    terms: [{ id: `${id}-fr`, locale: "fr-FR", term: `${id} fr`, status: "preferred" }],
  });

  async function openDelete() {
    mocks.getGlossary.mockResolvedValue({ glossary: nativeGlossary, canContribute: true });
    mocks.pageConcepts.mockResolvedValue({
      ...conceptsPage,
      concepts: [concept("login"), concept("logout")],
      total: 2,
    });
    renderDetail();
    const [all] = await screen.findAllByRole("checkbox");
    await vi.waitFor(() => expect(screen.getAllByRole("checkbox")).toHaveLength(3));
    await userEvent.click(all!);
    await userEvent.click(screen.getByRole("button", { name: /^Delete/ }));
    return screen.findByRole("button", { name: /Delete 2 concepts/ });
  }

  it("keeps only the concepts that could not be deleted selected", async () => {
    mocks.deleteConcept.mockImplementation(async (_org, _glossary, id: string) => {
      if (id === "login") throw outage();
    });
    await userEvent.click(await openDelete());

    const partly = await screen.findByText("Deleted 1 of 2 concepts. The rest are still selected.");
    const bar = screen.getByRole("toolbar");
    expect(bar).toContainElement(partly);
    expect(bar).toHaveTextContent("1 selected");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(mocks.toastWarning).not.toHaveBeenCalled();
  });

  it("counts the concepts and locks the dialog while it deletes them", async () => {
    let finish: () => void = () => {};
    mocks.deleteConcept.mockImplementation(
      (_org, _glossary, id: string) =>
        new Promise<void>((resolve) => {
          if (id === "login") finish = resolve;
          else resolve();
        }),
    );
    await userEvent.click(await openDelete());

    expect(await screen.findByText("1 of 2")).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    finish();
    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});
