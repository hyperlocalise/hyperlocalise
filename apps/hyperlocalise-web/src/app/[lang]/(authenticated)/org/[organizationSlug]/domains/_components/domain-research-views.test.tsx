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
import { useSyncExternalStore, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  getResearchPrototypeCatalog,
  type DomainResearchCatalog,
  type DomainResearchNavId,
  type SerpResult,
} from "@/lib/domains/research-prototype";

import { DomainBrandView } from "./domain-brand-view";
import { DomainKeywordsView } from "./domain-keywords-view";
import { DomainPromptsView } from "./domain-prompts-view";
import { DomainRanksView } from "./domain-ranks-view";
import { DomainResearchShell } from "./domain-research-shell";

const linkedDomainId = "0b7e1f7a-6a3c-4a43-9d3e-2f1d5a9c1234";

/** The address bar: a view that reads it renders again when it changes, as in Next.js. */
const address = vi.hoisted(() => ({
  search: "locale=france-fr",
  listeners: new Set<() => void>(),
}));
const domains = vi.hoisted(() => ({
  getResearch: vi.fn(),
  expandKeywords: vi.fn(),
  inspectSerp: vi.fn(),
  saveKeywords: vi.fn(),
  trackRanks: vi.fn(),
  refreshRanks: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => {
    const search = useSyncExternalStore(
      (listener) => {
        address.listeners.add(listener);
        return () => address.listeners.delete(listener);
      },
      () => address.search,
    );
    return new URLSearchParams(search);
  },
  usePathname: () => "/en/org/acme/domains",
}));
vi.mock("@/lib/navigation/use-org-router", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { useOrgRouter: () => router };
});
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { domains };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

/** A linked domain with French research, and one keyword and rank for Germany. */
function liveCatalog(): DomainResearchCatalog {
  const catalog = getResearchPrototypeCatalog("hyperlocalise-com", "france-fr")!;
  return {
    ...catalog,
    domain: { ...catalog.domain, id: linkedDomainId },
    serpByKeywordId: {},
    keywords: [
      ...catalog.keywords,
      { ...catalog.keywords[0]!, id: "german", keyword: "übersetzung", marketId: "germany-de" },
    ],
  };
}

const [firstKeyword, secondKeyword] = liveCatalog().keywords;

function serpResult(domain: string): SerpResult {
  const catalog = getResearchPrototypeCatalog("hyperlocalise-com", "france-fr")!;
  const sample = Object.values(catalog.serpByKeywordId).flat()[0]!;
  return { ...sample, title: `Result from ${domain}` };
}

function renderSurface(surface: DomainResearchNavId, view: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en">
        <DomainResearchShell
          organizationSlug="acme"
          linkedDomainId={linkedDomainId}
          surface={surface}
        >
          {view}
        </DomainResearchShell>
      </IntlProvider>
    </QueryClientProvider>,
  );
}

function changeLocale(locale: string) {
  act(() => {
    address.search = `locale=${locale}`;
    for (const listener of address.listeners) listener();
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  address.search = "locale=france-fr";
  domains.getResearch.mockResolvedValue({ catalog: liveCatalog() });
});

describe("keyword research", () => {
  const view = <DomainKeywordsView linkedDomainId={linkedDomainId} organizationSlug="acme" />;

  it("expands a query into ideas and loads the search results of the first one", async () => {
    const user = userEvent.setup();
    domains.expandKeywords.mockResolvedValue({
      ideas: [{ ...firstKeyword, id: "idea", keyword: "traduction rapide" }],
    });
    domains.inspectSerp.mockResolvedValue({ results: [serpResult("idea.example")] });
    renderSurface("keywords", view);

    await user.type(await screen.findByLabelText("Keyword or phrase"), "traduction");
    await user.click(screen.getByRole("button", { name: "Search keywords" }));

    expect(await screen.findByRole("button", { name: "traduction rapide" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: firstKeyword!.keyword })).not.toBeInTheDocument();
    expect(await screen.findByText("Result from idea.example")).toBeInTheDocument();
    expect(domains.expandKeywords).toHaveBeenCalledWith(
      "acme",
      linkedDomainId,
      { seedKeyword: "traduction", marketId: "france-fr" },
      { signal: expect.any(AbortSignal) },
    );
  });

  it("keeps the keyword picked last when the one before it answers later", async () => {
    const user = userEvent.setup();
    const first = Promise.withResolvers<{ results: SerpResult[] }>();
    domains.inspectSerp.mockImplementation((_org, _id, { keyword }: { keyword: string }) =>
      keyword === firstKeyword!.keyword
        ? first.promise
        : Promise.resolve({ results: [serpResult("second.example")] }),
    );
    renderSurface("keywords", view);

    await user.click(await screen.findByRole("button", { name: firstKeyword!.keyword }));
    await user.click(screen.getByRole("button", { name: secondKeyword!.keyword }));
    expect(await screen.findByText("Result from second.example")).toBeInTheDocument();
    await act(async () => first.resolve({ results: [serpResult("first.example")] }));

    expect(screen.getByRole("button", { name: secondKeyword!.keyword })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByText("Result from first.example")).not.toBeInTheDocument();
  });

  it("saves the selected keywords and clears the selection", async () => {
    const user = userEvent.setup();
    domains.saveKeywords.mockResolvedValue({});
    renderSurface("keywords", view);

    await user.click(
      await screen.findByRole("checkbox", { name: new RegExp(firstKeyword!.keyword) }),
    );
    await user.click(screen.getByRole("button", { name: /^Save/ }));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument(),
    );
    expect(domains.saveKeywords).toHaveBeenCalledWith(
      "acme",
      linkedDomainId,
      expect.objectContaining({
        marketId: "france-fr",
        keywords: [expect.objectContaining({ keyword: firstKeyword!.keyword })],
      }),
    );
    expect(await screen.findByText("1 keyword saved")).toBeInTheDocument();
  });

  it("says next to the search that it failed, and clears it on the next one", async () => {
    const user = userEvent.setup();
    domains.expandKeywords.mockRejectedValueOnce(new Error("offline"));
    renderSurface("keywords", view);
    await user.type(await screen.findByLabelText("Keyword or phrase"), "traduction");
    await user.click(screen.getByRole("button", { name: "Search keywords" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't");

    domains.expandKeywords.mockResolvedValue({ ideas: [] });
    await user.click(screen.getByRole("button", { name: "Search keywords" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("keeps the selection when saving it fails, and says so in the bar", async () => {
    const user = userEvent.setup();
    domains.saveKeywords.mockRejectedValue(new Error("offline"));
    renderSurface("keywords", view);
    const keyword = await screen.findByRole("checkbox", {
      name: new RegExp(firstKeyword!.keyword),
    });
    await user.click(keyword);
    await user.click(screen.getByRole("button", { name: /^Save/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't");
    expect(keyword).toBeChecked();
  });

  it("starts fresh when the locale changes", async () => {
    const user = userEvent.setup();
    renderSurface("keywords", view);
    await user.type(await screen.findByLabelText("Keyword or phrase"), "traduction");

    changeLocale("germany-de");
    expect(await screen.findByRole("button", { name: "übersetzung" })).toBeInTheDocument();
    expect(screen.getByLabelText("Keyword or phrase")).toHaveValue("");
  });
});

describe("rank tracking", () => {
  const view = <DomainRanksView linkedDomainId={linkedDomainId} organizationSlug="acme" />;

  it("adds keywords and closes the dialog", async () => {
    const user = userEvent.setup();
    domains.trackRanks.mockResolvedValue({});
    renderSurface("ranks", view);

    await user.click(await screen.findByRole("button", { name: "Add keywords" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "traduction{enter}Traduction{enter}site");
    await user.click(within(dialog).getByRole("button", { name: /add|track/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(domains.trackRanks).toHaveBeenCalledWith("acme", linkedDomainId, {
      marketId: "france-fr",
      keywords: [{ keyword: "Traduction" }, { keyword: "site" }],
    });
  });

  it("keeps the dialog open when adding fails", async () => {
    const user = userEvent.setup();
    domains.trackRanks.mockRejectedValue(new Error("offline"));
    renderSurface("ranks", view);

    await user.click(await screen.findByRole("button", { name: "Add keywords" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "traduction");
    const submit = within(dialog).getByRole("button", { name: /add|track/i });
    await user.click(submit);

    await waitFor(() => expect(submit).toBeEnabled());
    expect(domains.trackRanks).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("refreshes positions and loads the research again", async () => {
    const user = userEvent.setup();
    domains.refreshRanks.mockResolvedValue(undefined);
    renderSurface("ranks", view);

    const refresh = await screen.findByRole("button", { name: /refresh/i });
    const loads = domains.getResearch.mock.calls.length;
    await user.click(refresh);
    await waitFor(() => expect(domains.getResearch).toHaveBeenCalledTimes(loads + 1));
    expect(domains.refreshRanks).toHaveBeenCalledWith("acme", linkedDomainId);
  });
});

describe("prompts and brand", () => {
  it("shows the answers without a form that can't run a prompt", async () => {
    renderSurface("prompts", <DomainPromptsView linkedDomainId={linkedDomainId} />);
    expect(await screen.findByText(new RegExp(liveCatalog().prompt))).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run prompt" })).not.toBeInTheDocument();
  });

  it("says that nothing is measured instead of showing 0%", async () => {
    domains.getResearch.mockResolvedValue({
      catalog: {
        ...liveCatalog(),
        competitors: [],
        engineMentions: { chatgpt: 0, claude: 0, gemini: 0, perplexity: 0 },
      },
    });
    renderSurface("brand", <DomainBrandView linkedDomainId={linkedDomainId} />);
    expect(await screen.findByText("Brand mentions aren’t measured yet")).toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add competitors" })).not.toBeInTheDocument();
  });
});
