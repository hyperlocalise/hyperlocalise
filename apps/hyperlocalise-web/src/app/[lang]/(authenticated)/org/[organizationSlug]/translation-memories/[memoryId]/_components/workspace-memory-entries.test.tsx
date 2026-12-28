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

import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type {
  MemoryEntriesResponse,
  MemoryEntryDetailResponse,
  MemoryEntryRecord,
} from "@/api/routes/memory/memory.schema";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";

import { WorkspaceMemoryEntries } from "./workspace-memory-entries";

const navigation = vi.hoisted(() => ({
  pathname: "/en/org/acme/translation-memories/mem_1",
  search: "",
  replace: vi.fn(),
}));

const apiMocks = vi.hoisted(() => ({
  listEntries: vi.fn(),
  getEntry: vi.fn(),
  getReviewSummary: vi.fn(),
  bulkReview: vi.fn(),
  bulkDelete: vi.fn(),
  createSelectionExport: vi.fn(),
  getAttempt: vi.fn(),
  downloadUrl: vi.fn(),
  save: vi.fn(),
  savedViews: [] as SavedViewRecord[],
}));

vi.mock("@/lib/go-svc/save-go-svc-download", () => ({ saveGoSvcDownload: apiMocks.save }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: {
      member: {
        list: async () => ({
          members: [{ userId: "user_ada", displayName: "Ada Lovelace", status: "active" }],
        }),
      },
      savedView: { list: async () => apiMocks.savedViews },
      memory: {
        entries: {
          list: (...args: unknown[]) => apiMocks.listEntries(...args),
          get: (...args: unknown[]) => apiMocks.getEntry(...args),
          reviewSummary: (...args: unknown[]) => apiMocks.getReviewSummary(...args),
          bulkReview: (...args: unknown[]) => apiMocks.bulkReview(...args),
          bulkDelete: (...args: unknown[]) => apiMocks.bulkDelete(...args),
          createSelectionExport: (...args: unknown[]) => apiMocks.createSelectionExport(...args),
        },
        importAttempts: {
          get: (...args: unknown[]) => apiMocks.getAttempt(...args),
          downloadUrl: (...args: unknown[]) => apiMocks.downloadUrl(...args),
        },
      },
    },
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({
    replace: navigation.replace,
    push: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

function createEntry(overrides?: Partial<MemoryEntryRecord>): MemoryEntryRecord {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    memoryId: "mem_1",
    sourceLocale: "en-US",
    targetLocale: "fr-FR",
    sourceText: "Checkout",
    targetText: "Paiement",
    matchScore: 100,
    provenance: "manual",
    reviewStatus: "approved",
    externalKey: null,
    version: 1,
    createdByUserId: "11111111-1111-4111-8111-111111111111",
    modifiedByUserId: null,
    reviewedByUserId: null,
    importBatchId: null,
    metadata: {},
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    reviewedAt: null,
    ...overrides,
  };
}

function createPage(
  entries: MemoryEntryRecord[],
  overrides?: Partial<MemoryEntriesResponse>,
): MemoryEntriesResponse {
  return {
    memoryEntries: entries,
    nextCursor: null,
    total: entries.length,
    pagination: {
      limit: 50,
      returned: entries.length,
      hasMore: false,
    },
    ...overrides,
  };
}

function jsonResponse(body: MemoryEntriesResponse) {
  return body;
}

function createDetail(entry: MemoryEntryRecord): MemoryEntryDetailResponse {
  const emptyActor = {
    userId: null,
    displayName: null,
    at: null,
    source: "created" as const,
  };
  return {
    memoryEntry: entry,
    provenance: {
      origin: entry.provenance,
      provider: null,
      importBatchId: entry.importBatchId,
      context: typeof entry.metadata.context === "string" ? entry.metadata.context : null,
      created: {
        ...emptyActor,
        userId: entry.createdByUserId,
        at: entry.createdAt,
        source: "created",
      },
      modified: { ...emptyActor, at: entry.updatedAt, source: "modified" },
      reviewed: { ...emptyActor, source: "reviewed" },
      imported: { ...emptyActor, source: "imported" },
      providerSupplied: { ...emptyActor, source: "provider" },
    },
    variants: [],
    auditEvents: [
      {
        id: `${entry.id}:created`,
        eventType: "created",
        actorKind: "user",
        actorUserId: entry.createdByUserId,
        actorDisplayName: null,
        version: 1,
        changedFields: [],
        attributes: {},
        occurredAt: entry.createdAt,
      },
    ],
    capabilities: { canEdit: true, readOnlyReason: null },
  };
}

function renderExplorer(
  overrides?: Partial<Parameters<typeof WorkspaceMemoryEntries>[0]>,
): ReturnType<typeof render> {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  const ui: ReactElement = (
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceMemoryEntries
          organizationSlug="acme"
          memoryId="mem_1"
          localeCoverage={["en-US", "fr-FR"]}
          canEdit
          {...overrides}
        />
      </QueryClientProvider>
    </IntlProvider>
  );
  return render(ui);
}

describe("WorkspaceMemoryEntries", () => {
  beforeEach(() => {
    navigation.search = "";
    navigation.replace.mockReset();
    apiMocks.listEntries.mockReset();
    apiMocks.getEntry.mockReset();
    apiMocks.getReviewSummary.mockReset();
    apiMocks.bulkReview.mockReset();
    apiMocks.bulkDelete.mockReset();
    apiMocks.createSelectionExport.mockReset();
    apiMocks.getAttempt.mockReset();
    apiMocks.downloadUrl.mockReset();
    apiMocks.save.mockReset();
    apiMocks.getReviewSummary.mockResolvedValue({
      reviewSummary: { pending: 0, rejected: 0, sameAsSource: 0 },
    });
    apiMocks.getEntry.mockImplementation(async () => createDetail(createEntry()));
    apiMocks.savedViews = [];
    sessionStorage.clear();
  });

  it("opens a saved view with its search, from the first page", async () => {
    const user = userEvent.setup();
    navigation.search = "search=invoice&cursor=cursor-2";
    apiMocks.savedViews = [
      {
        id: "view_1",
        list: "translation-memory-entries",
        projectId: null,
        name: "Checkout drafts",
        description: "",
        icon: null,
        state: { search: "checkout", reviewStatus: "pending" },
        createdAt: "2026-12-24T00:00:00Z",
        updatedAt: "2026-12-24T00:00:00Z",
      },
    ];
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([createEntry()])));

    renderExplorer();
    await user.click(await screen.findByRole("button", { name: "Checkout drafts" }));

    await waitFor(() => {
      const query = apiMocks.listEntries.mock.lastCall?.[2];
      expect(query).toMatchObject({ search: "checkout", reviewStatus: "pending" });
      expect(query).not.toHaveProperty("cursor");
    });
    expect(screen.getByRole("searchbox")).toHaveValue("checkout");
  });

  it("shows a loading state before entries arrive", async () => {
    let resolvePage: ((value: ReturnType<typeof jsonResponse>) => void) | undefined;
    apiMocks.listEntries.mockReturnValue(
      new Promise((resolve) => {
        resolvePage = resolve;
      }),
    );

    renderExplorer();

    expect(screen.getByLabelText("Loading translation memory entries")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading entries");

    resolvePage?.(jsonResponse(createPage([])));
    await waitFor(() => {
      expect(screen.getByText("No entries yet.")).toBeInTheDocument();
    });
  });

  it("shows empty-state import actions when the memory has no entries", async () => {
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([])));

    renderExplorer({
      emptyActions: <button type="button">Import TMX or CSV</button>,
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Import TMX or CSV" })).toBeInTheDocument();
    });
  });

  it("shows an empty filtered state from the server result", async () => {
    navigation.search = "search=invoice";
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([])));

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByText("No TM entries match “invoice”")).toBeInTheDocument();
    });
    expect(apiMocks.listEntries).toHaveBeenCalledWith(
      "acme",
      "mem_1",
      expect.objectContaining({ search: "invoice" }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("shows an error state and retries the same query", async () => {
    const user = userEvent.setup();
    apiMocks.listEntries
      .mockRejectedValueOnce(
        new GoSvcClientError({
          code: "memory_unavailable",
          message: "Couldn't load entries.",
          status: 503,
        }),
      )
      .mockResolvedValueOnce(jsonResponse(createPage([createEntry()])));

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(screen.getByText("Checkout")).toBeInTheDocument();
    });
    expect(apiMocks.listEntries).toHaveBeenCalledTimes(2);
  });

  it("pages forward with the server cursor and can return to the first page", async () => {
    const user = userEvent.setup();
    const first = createEntry({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      sourceText: "First page",
    });
    const second = createEntry({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      sourceText: "Second page",
    });

    apiMocks.listEntries.mockImplementation(
      async (_org: string, _memoryId: string, query?: { cursor?: string }) => {
        if (query?.cursor === "cursor-2") {
          return jsonResponse(
            createPage([second], {
              total: 2,
              nextCursor: null,
              pagination: { limit: 50, returned: 1, hasMore: false },
            }),
          );
        }
        return jsonResponse(
          createPage([first], {
            total: 2,
            nextCursor: "cursor-2",
            pagination: { limit: 50, returned: 1, hasMore: true },
          }),
        );
      },
    );

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByText("First page")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => {
      expect(screen.getByText("Second page")).toBeInTheDocument();
    });
    expect(navigation.replace).toHaveBeenCalledWith(expect.stringContaining("cursor=cursor-2"), {
      scroll: false,
    });
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Previous" }));

    await waitFor(() => {
      expect(screen.getByText("First page")).toBeInTheDocument();
    });
  });

  it("disables Previous on a deep-linked page when the cursor stack is missing", async () => {
    navigation.search = "cursor=cursor-3";
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(
        createPage([createEntry({ sourceText: "Deep page" })], {
          total: 150,
          nextCursor: "cursor-4",
          pagination: { limit: 50, returned: 1, hasMore: true },
        }),
      ),
    );

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByText("Deep page")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("restores search, filters, and sort from the URL", async () => {
    navigation.search =
      "search=checkout&sourceLocale=en-US&targetLocale=fr-FR&reviewStatus=pending&origin=import&provider=crowdin&sort=updated_at&sortDir=asc";
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([createEntry()])));

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByDisplayValue("checkout")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Origin: Import. Change" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Provider: crowdin. Change" })).toBeInTheDocument();
    expect(apiMocks.listEntries).toHaveBeenCalledWith(
      "acme",
      "mem_1",
      {
        limit: 50,
        search: "checkout",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        reviewStatus: "pending",
        origin: "import",
        provider: "crowdin",
        sort: "updated_at",
        sortDir: "asc",
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("applies a filter as soon as it is picked in the menu", async () => {
    const user = userEvent.setup();
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([createEntry()])));
    renderExplorer();

    await user.click(await screen.findByRole("button", { name: "Filter" }));
    await user.click(await screen.findByRole("menuitem", { name: "Creator" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Ada Lovelace" }));

    expect(navigation.replace).toHaveBeenLastCalledWith(
      expect.stringContaining("createdByUserId=user_ada"),
      expect.anything(),
    );
  });

  it("does not display a stale page after a newer query resolves first", async () => {
    const user = userEvent.setup();
    let resolveStale: ((value: ReturnType<typeof jsonResponse>) => void) | undefined;
    apiMocks.listEntries
      .mockImplementationOnce(
        (_org: string, _memoryId: string, _query: unknown, options?: { signal?: AbortSignal }) => {
          return new Promise((resolve, reject) => {
            options?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
            resolveStale = resolve;
          });
        },
      )
      .mockImplementationOnce(async () =>
        jsonResponse(createPage([createEntry({ sourceText: "Invoice latest" })])),
      );

    renderExplorer();
    expect(screen.getByLabelText("Loading translation memory entries")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Search source and target text" }));
    await user.type(
      screen.getByRole("searchbox", { name: "Search source and target text" }),
      "invoice",
    );

    await waitFor(
      () => {
        expect(apiMocks.listEntries).toHaveBeenCalledTimes(2);
      },
      { timeout: 1500 },
    );

    await waitFor(() => {
      expect(screen.getByText("Invoice", { selector: "mark" })).toBeInTheDocument();
    });

    resolveStale?.(jsonResponse(createPage([createEntry({ sourceText: "Stale checkout" })])));

    await waitFor(() => {
      expect(screen.getByText("Invoice", { selector: "mark" })).toBeInTheDocument();
    });
    expect(screen.queryByText("Stale checkout")).not.toBeInTheDocument();
  });

  it("preserves query state when opening and returning from an entry", async () => {
    const user = userEvent.setup();
    navigation.search = "search=checkout";
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([createEntry()])));

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByText("Checkout")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Checkout" }));

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith(
        expect.stringMatching(/search=checkout.*entry=33333333-3333-4333-8333-333333333333/),
        { scroll: false },
      );
    });

    await waitFor(() => {
      expect(screen.getByText("Translation memory entry")).toBeInTheDocument();
    });

    await user.click(screen.getAllByRole("button", { name: "Close" })[0]!);

    await waitFor(() => {
      expect(screen.queryByText("Translation memory entry")).not.toBeInTheDocument();
    });
    expect(screen.getByDisplayValue("checkout")).toBeInTheDocument();
    expect(screen.getByText("Checkout")).toBeInTheDocument();
  });

  it("resets an invalid cursor to the first page", async () => {
    navigation.search = "cursor=expired";
    apiMocks.listEntries.mockImplementation(
      async (_org: string, _memoryId: string, query?: { cursor?: string }) => {
        if (query?.cursor) {
          throw new GoSvcClientError({
            code: "invalid_cursor",
            message: "Cursor is invalid",
            status: 400,
          });
        }
        return jsonResponse(createPage([createEntry()]));
      },
    );

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByText("Checkout")).toBeInTheDocument();
    });
    expect(
      screen.getAllByText("That page is no longer valid. Showing the first page.").length,
    ).toBeGreaterThan(0);
    expect(navigation.replace).toHaveBeenCalledWith("/en/org/acme/translation-memories/mem_1", {
      scroll: false,
    });
  });

  it("counts suggestions, and offers the unused filter only once six months are known", async () => {
    const user = userEvent.setup();
    const page = {
      ...createPage([{ ...createEntry(), suggestedCount: 1280 }]),
      usage: {
        countedSince: "2020-01-01T00:00:00.000Z",
        unusedKnownFrom: "2999-07-01T00:00:00.000Z",
      },
    };
    apiMocks.listEntries.mockResolvedValue(jsonResponse(page));
    const { unmount } = renderExplorer();

    expect(await screen.findByRole("columnheader", { name: "Used" })).toBeInTheDocument();
    expect(screen.getByText("1,280")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Filter" }));
    await user.click(await screen.findByRole("menuitem", { name: "Usage" }));
    expect(await screen.findByText(/works from .*Suggestions are counted since/)).toBeVisible();
    expect(
      screen.queryByRole("menuitemradio", { name: "Never suggested in the last 6 months" }),
    ).not.toBeInTheDocument();
    unmount();

    page.usage.unusedKnownFrom = "2020-07-01T00:00:00.000Z";
    renderExplorer();
    await screen.findByRole("columnheader", { name: "Used" });
    await user.click(screen.getByRole("button", { name: "Filter" }));
    await user.click(await screen.findByRole("menuitem", { name: "Usage" }));
    await user.click(
      await screen.findByRole("menuitemradio", { name: "Never suggested in the last 6 months" }),
    );
    await waitFor(() => {
      expect(JSON.stringify(apiMocks.listEntries.mock.lastCall)).toContain(
        '"neverSuggested":"true"',
      );
    });
  });

  it("filters to drafts from the review views", async () => {
    const user = userEvent.setup();
    apiMocks.getReviewSummary.mockResolvedValue({
      reviewSummary: { pending: 3, rejected: 1, sameAsSource: 2 },
    });
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([createEntry()])));

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Drafts · 3" })).toBeInTheDocument();
    });
    expect(screen.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("radio", { name: "Drafts · 3" }));

    expect(navigation.replace).toHaveBeenCalledWith(
      expect.stringContaining("reviewStatus=pending"),
      { scroll: false },
    );
  });

  it("filters to approved entries from the review views", async () => {
    const user = userEvent.setup();
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([createEntry()])));

    renderExplorer();

    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Approved" })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("radio", { name: "Approved" }));

    expect(navigation.replace).toHaveBeenCalledWith(
      expect.stringContaining("reviewStatus=approved"),
      { scroll: false },
    );
  });

  it("sorts by a heading from the first page", async () => {
    navigation.search = "cursor=page-2";
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([createEntry()])));
    const user = userEvent.setup();
    renderExplorer();

    await screen.findByRole("button", { name: "Checkout" });
    const heading = screen.getByRole("columnheader", { name: /^Translation/ });
    await user.click(within(heading).getAllByRole("button")[0]!);

    await waitFor(() => {
      const url = String(navigation.replace.mock.calls.at(-1)?.[0]);
      expect(url).toContain("sort=target_text");
      expect(url).toContain("sortDir=asc");
      expect(url).not.toContain("cursor");
    });
  });

  it("names the shared locale pair in the column headers", async () => {
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(
        createPage([createEntry(), createEntry({ id: "44444444-4444-4444-8444-444444444444" })]),
      ),
    );

    renderExplorer({ canReview: true });

    await waitFor(() => {
      expect(screen.getByRole("columnheader", { name: /^Source · English/ })).toBeInTheDocument();
    });
    expect(screen.getByRole("columnheader", { name: /^Translation · French/ })).toBeInTheDocument();
    expect(screen.queryByText(/English \(United States\).*→/)).not.toBeInTheDocument();
  });

  it("approves selected draft entries in bulk", async () => {
    const user = userEvent.setup();
    const draft = createEntry({
      reviewStatus: "pending",
      provenance: "file_job",
      sourceText: "Save",
      targetText: "Guardar",
    });
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([draft])));
    apiMocks.bulkReview.mockResolvedValue({ bulkReview: { updated: 1 } });

    renderExplorer({ canReview: true, canBulkDelete: true });

    await waitFor(() => {
      expect(screen.getByText("Save")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("checkbox", { name: "Select entry Save" }));
    await user.click(screen.getByRole("button", { name: "Approve" }));

    await waitFor(() => {
      expect(apiMocks.bulkReview).toHaveBeenCalledWith("acme", "mem_1", {
        entries: [{ id: draft.id, version: draft.version }],
        reviewStatus: "approved",
      });
    });
  });

  it("asks for confirmation before deleting selected entries", async () => {
    const user = userEvent.setup();
    const draft = createEntry({
      reviewStatus: "pending",
      provenance: "file_job",
      sourceText: "Save",
      targetText: "Guardar",
    });
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([draft])));
    apiMocks.bulkDelete.mockResolvedValue({ bulkDelete: { deleted: 1 } });

    renderExplorer({ canReview: true, canBulkDelete: true });

    await waitFor(() => {
      expect(screen.getByText("Save")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("checkbox", { name: "Select entry Save" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(apiMocks.bulkDelete).not.toHaveBeenCalled();
    const confirmDialog = screen.getByRole("alertdialog");
    expect(within(confirmDialog).getByText("Delete 1 entry?")).toBeInTheDocument();
    expect(within(confirmDialog).getByText("Guardar", { exact: false })).toBeInTheDocument();

    await user.click(within(confirmDialog).getByRole("button", { name: "Delete 1 entry" }));

    await waitFor(() => {
      expect(apiMocks.bulkDelete).toHaveBeenCalledWith("acme", "mem_1", {
        entryIds: [draft.id],
      });
    });
  });

  it("says in the bar why a review failed, and keeps the selection", async () => {
    const user = userEvent.setup();
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(createPage([createEntry({ reviewStatus: "pending", sourceText: "Save" })])),
    );
    apiMocks.bulkReview.mockRejectedValue(new Error("Only reviewers can approve"));
    renderExplorer({ canReview: true });

    await user.click(await screen.findByRole("checkbox", { name: "Select entry Save" }));
    await user.click(screen.getByRole("button", { name: "Approve" }));

    const failure = await screen.findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't update the selected entries");
    expect(failure).toHaveTextContent("Only reviewers can approve");
    expect(screen.getByText("1 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the delete dialog open and says why nothing was deleted", async () => {
    const user = userEvent.setup();
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(createPage([createEntry({ sourceText: "Save" })])),
    );
    apiMocks.bulkDelete.mockRejectedValue(new Error("This memory is locked"));
    renderExplorer({ canBulkDelete: true });

    await user.click(await screen.findByRole("checkbox", { name: "Select entry Save" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete 1 entry?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete 1 entry" }));

    const failure = await within(dialog).findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't delete the selected entries");
    expect(failure).toHaveTextContent("This memory is locked");
    expect(within(dialog).getByRole("button", { name: "Delete 1 entry" })).toBeEnabled();
  });

  it("says above the list how far a review got before it failed", async () => {
    const user = userEvent.setup();
    navigation.search = "reviewStatus=pending";
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(
        createPage([createEntry({ reviewStatus: "pending" })], {
          total: 5000,
          nextCursor: "cursor-2",
          pagination: { limit: 50, returned: 1, hasMore: true },
        }),
      ),
    );
    apiMocks.bulkReview
      .mockResolvedValueOnce({ bulkReview: { updated: 2000, hasMore: true } })
      .mockRejectedValueOnce(new Error("Connection lost"));
    renderExplorer({ canReview: true });
    await screen.findByText("Checkout");
    await user.click(screen.getAllByRole("checkbox", { name: "Select all visible entries" })[0]!);
    await user.click(screen.getByRole("button", { name: "Select all 5,000" }));
    await user.click(screen.getByRole("button", { name: "Approve" }));

    const failure = await screen.findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't update the selected entries");
    expect(failure).toHaveTextContent(
      "2,000 entries were updated before this failed: Connection lost",
    );
    // The selection is gone, and the notice stays.
    expect(screen.queryByText("5,000 selected")).not.toBeInTheDocument();
  });

  it("applies a bulk action to every matching entry after Select all matching", async () => {
    const user = userEvent.setup();
    navigation.search = "reviewStatus=pending&targetLocale=vi-VN";
    const first = createEntry({ reviewStatus: "pending", targetLocale: "vi-VN" });
    const second = createEntry({
      id: "44444444-4444-4444-8444-444444444444",
      reviewStatus: "pending",
      targetLocale: "vi-VN",
      sourceText: "Superseded",
    });
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(
        createPage([first, second], {
          total: 1200,
          nextCursor: "cursor-2",
          pagination: { limit: 50, returned: 2, hasMore: true },
        }),
      ),
    );
    apiMocks.bulkReview.mockResolvedValue({ bulkReview: { updated: 1200 } });
    apiMocks.bulkDelete
      .mockResolvedValueOnce({ bulkDelete: { deleted: 1000, hasMore: true } })
      .mockResolvedValueOnce({ bulkDelete: { deleted: 200, hasMore: false } });

    renderExplorer({ canReview: true, canBulkDelete: true });

    await waitFor(() => {
      expect(screen.getByText("Superseded")).toBeInTheDocument();
    });

    await user.click(screen.getAllByRole("checkbox", { name: "Select all visible entries" })[0]!);
    expect(screen.getByText("2 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Select all 1,200" }));
    expect(screen.getByText("1,200 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const confirmDialog = screen.getByRole("alertdialog");
    expect(within(confirmDialog).getByText("Delete 1,200 entries?")).toBeInTheDocument();
    await user.click(within(confirmDialog).getByRole("button", { name: "Delete 1,200 entries" }));

    await waitFor(() => {
      expect(apiMocks.bulkDelete).toHaveBeenCalledTimes(2);
    });
    // Matching deletes run one batch per request until nothing more matches.
    for (const call of apiMocks.bulkDelete.mock.calls) {
      expect(call).toEqual([
        "acme",
        "mem_1",
        { filters: { reviewStatus: "pending", targetLocale: "vi-VN" }, limit: 2000 },
      ]);
    }
  });

  it("shows a real count while it approves every matching entry in batches", async () => {
    const user = userEvent.setup();
    navigation.search = "reviewStatus=pending";
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(
        createPage([createEntry({ reviewStatus: "pending" })], {
          total: 5000,
          nextCursor: "cursor-2",
          pagination: { limit: 50, returned: 1, hasMore: true },
        }),
      ),
    );
    let finishSecondBatch: (value: unknown) => void = () => undefined;
    apiMocks.bulkReview
      .mockResolvedValueOnce({ bulkReview: { updated: 2000, hasMore: true } })
      .mockReturnValueOnce(new Promise((resolve) => (finishSecondBatch = resolve)));

    renderExplorer({ canReview: true });
    await screen.findByText("Checkout");
    await user.click(screen.getAllByRole("checkbox", { name: "Select all visible entries" })[0]!);
    await user.click(screen.getByRole("button", { name: "Select all 5,000" }));
    await user.click(screen.getByRole("button", { name: "Approve" }));

    expect(await screen.findByText("2,000 of 5,000")).toBeInTheDocument();
    // The selection is locked, so the bar with the count and Stop cannot go away.
    expect(screen.getByRole("button", { name: "Clear selection" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(screen.getByRole("button", { name: "Stopping…" })).toBeDisabled();
    finishSecondBatch({ bulkReview: { updated: 2000, hasMore: true } });

    await waitFor(() => expect(screen.queryByText("Approving entries")).not.toBeInTheDocument());
    // Stopped after the batch that was running, so the third is never sent.
    expect(apiMocks.bulkReview).toHaveBeenCalledTimes(2);
  });

  it("returns selected entries to draft", async () => {
    const user = userEvent.setup();
    const entry = createEntry({ version: 3 });
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([entry])));
    apiMocks.bulkReview.mockResolvedValue({ bulkReview: { updated: 1 } });

    renderExplorer({ canReview: true });
    await user.click(await screen.findByRole("checkbox", { name: "Select entry Checkout" }));
    await user.click(screen.getByRole("button", { name: "Return to draft" }));

    await waitFor(() =>
      expect(apiMocks.bulkReview).toHaveBeenCalledWith("acme", "mem_1", {
        entries: [{ id: entry.id, version: 3 }],
        reviewStatus: "pending",
      }),
    );
  });

  it("exports every matching entry from the delete dialog, then returns to it", async () => {
    const user = userEvent.setup();
    navigation.search = "search=check&targetLocale=fr-FR";
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(
        createPage([createEntry()], {
          total: 60,
          nextCursor: "next",
          pagination: { limit: 50, returned: 1, hasMore: true },
        }),
      ),
    );
    apiMocks.createSelectionExport.mockResolvedValue({ attemptId: "export-1" });
    apiMocks.getAttempt.mockResolvedValue({
      memoryImportAttempt: { status: "completed", resultReady: true, counts: { entries: 60 } },
    });
    apiMocks.downloadUrl.mockResolvedValue({ url: "https://files.test/x", filename: "memory.tmx" });
    const fetchFile = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<tmx/>"));

    renderExplorer({ canBulkDelete: true, canExport: true, entryCount: 90 });
    await user.click(await screen.findByRole("checkbox", { name: "Select entry Checkout" }));
    await user.click(screen.getByRole("button", { name: "Select all 60" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Delete 60 entries?" });
    expect(dialog).toHaveTextContent("60 selected · from 60 matching · to fr-FR");
    expect(dialog).toHaveTextContent("Checkout → Paiement");
    expect(dialog).toHaveTextContent("and 59 more");

    await user.click(within(dialog).getByRole("button", { name: "Export selected" }));
    const exportDialog = await screen.findByRole("dialog", { name: "Export selected entries" });
    // The source locale is not fixed, so the entries can have several pairs.
    expect(within(exportDialog).queryByRole("button", { name: "XLIFF" })).toBeNull();
    await user.click(within(exportDialog).getByRole("button", { name: "Export 60 entries" }));

    await waitFor(() => expect(apiMocks.save).toHaveBeenCalledTimes(1));
    expect(apiMocks.createSelectionExport).toHaveBeenCalledWith(
      "acme",
      "mem_1",
      { filters: { search: "check", targetLocale: "fr-FR" } },
      { format: "tmx", metadata: "keys,context,author,dates" },
      expect.anything(),
    );
    expect(
      await screen.findByRole("alertdialog", { name: "Delete 60 entries?" }),
    ).toBeInTheDocument();
    expect(apiMocks.bulkDelete).not.toHaveBeenCalled();
    fetchFile.mockRestore();
  });

  it("lets a reader export the chosen entries, and shows why an export failed", async () => {
    const user = userEvent.setup();
    const entry = createEntry();
    apiMocks.listEntries.mockResolvedValue(jsonResponse(createPage([entry])));
    apiMocks.createSelectionExport.mockResolvedValue({ attemptId: "export-1" });
    apiMocks.getAttempt.mockResolvedValue({
      memoryImportAttempt: { status: "failed", resultReady: false, failureMessage: "Too large" },
    });

    renderExplorer({ canEdit: false, canExport: true });
    await user.click(await screen.findByRole("checkbox", { name: "Select entry Checkout" }));
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Export selected" }));
    const dialog = await screen.findByRole("dialog", { name: "Export selected entries" });
    await user.click(within(dialog).getByRole("combobox", { name: "File format" }));
    await user.click(await screen.findByRole("option", { name: /XLIFF/ }));
    await user.click(within(dialog).getByRole("button", { name: "Export 1 entry" }));

    await waitFor(() => expect(apiMocks.getAttempt).toHaveBeenCalled());
    expect(apiMocks.createSelectionExport).toHaveBeenCalledWith(
      "acme",
      "mem_1",
      { entryIds: [entry.id] },
      expect.objectContaining({ format: "xliff" }),
      expect.anything(),
    );
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Export 1 entry" })).toBeEnabled(),
    );
    expect(apiMocks.save).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Too large");
  });

  it("rejects every matching entry with filters, not entry IDs", async () => {
    const user = userEvent.setup();
    navigation.search = "reviewStatus=pending";
    const first = createEntry({ reviewStatus: "pending" });
    apiMocks.listEntries.mockResolvedValue(
      jsonResponse(
        createPage([first], {
          total: 90,
          nextCursor: "cursor-2",
          pagination: { limit: 50, returned: 1, hasMore: true },
        }),
      ),
    );
    apiMocks.bulkReview.mockResolvedValue({ bulkReview: { updated: 90 } });

    renderExplorer({ canReview: true });

    await waitFor(() => {
      expect(screen.getByText("Checkout")).toBeInTheDocument();
    });
    await user.click(screen.getAllByRole("checkbox", { name: "Select all visible entries" })[0]!);
    await user.click(screen.getByRole("button", { name: "Select all 90" }));
    await user.click(screen.getByRole("button", { name: "Reject" }));

    await waitFor(() => {
      expect(apiMocks.bulkReview).toHaveBeenCalledWith("acme", "mem_1", {
        filters: { reviewStatus: "pending" },
        limit: 2000,
        reviewStatus: "rejected",
      });
    });
  });
});
