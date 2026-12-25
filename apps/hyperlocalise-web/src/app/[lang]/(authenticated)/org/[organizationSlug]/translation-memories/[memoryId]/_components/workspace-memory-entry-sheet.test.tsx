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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { MemoryEntryDetailResponse } from "@/api/routes/memory/memory.schema";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { WorkspaceMemoryEntrySheet } from "./workspace-memory-entry-sheet";

const apiMocks = vi.hoisted(() => ({
  getEntry: vi.fn(),
  patchEntry: vi.fn(),
  restoreEntry: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: {
      memory: {
        entries: {
          get: (...args: unknown[]) => apiMocks.getEntry(...args),
          update: (...args: unknown[]) => apiMocks.patchEntry(...args),
          restore: (...args: unknown[]) => apiMocks.restoreEntry(...args),
        },
      },
    },
  }),
}));

function createDetail(overrides?: Partial<MemoryEntryDetailResponse>): MemoryEntryDetailResponse {
  const emptyActor = {
    userId: null as string | null,
    displayName: null as string | null,
    at: null as string | null,
    source: "created" as const,
  };
  return {
    memoryEntry: {
      id: "33333333-3333-4333-8333-333333333333",
      memoryId: "mem_1",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Checkout",
      targetText: "Paiement",
      matchScore: 100,
      provenance: "manual",
      reviewStatus: "approved",
      version: 1,
      externalKey: null,
      createdByUserId: "11111111-1111-4111-8111-111111111111",
      modifiedByUserId: null,
      reviewedByUserId: null,
      importBatchId: null,
      metadata: { context: "cart header" },
      createdAt: "2026-08-01T00:00:00.000Z",
      updatedAt: "2026-08-01T00:00:00.000Z",
      reviewedAt: null,
    },
    provenance: {
      origin: "manual",
      provider: null,
      importBatchId: null,
      context: "cart header",
      created: {
        userId: "11111111-1111-4111-8111-111111111111",
        displayName: "Ada Lovelace",
        at: "2026-08-01T00:00:00.000Z",
        source: "created",
      },
      modified: { ...emptyActor, at: "2026-08-01T00:00:00.000Z", source: "modified" },
      reviewed: { ...emptyActor, source: "reviewed" },
      imported: { ...emptyActor, source: "imported" },
      providerSupplied: { ...emptyActor, source: "provider" },
    },
    variants: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        sourceLocale: "en-US",
        targetLocale: "es-ES",
        sourceText: "Checkout",
        targetText: "Pago",
        context: "cart header",
        reviewStatus: "approved",
      },
    ],
    auditEvents: [
      {
        id: "evt-1",
        eventType: "created",
        actorKind: "user",
        actorUserId: "11111111-1111-4111-8111-111111111111",
        actorDisplayName: "Ada Lovelace",
        version: 1,
        changedFields: ["sourceText"],
        attributes: { provenance: "manual" },
        occurredAt: "2026-08-01T00:00:00.000Z",
      },
    ],
    capabilities: { canEdit: true, readOnlyReason: null },
    ...overrides,
  };
}

function renderSheet(props?: {
  canEdit?: boolean;
  canReview?: boolean;
  startInEditMode?: boolean;
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const ui: ReactElement = (
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceMemoryEntrySheet
          organizationSlug="acme"
          memoryId="mem_1"
          entryId="33333333-3333-4333-8333-333333333333"
          localeCoverage={["en-US", "fr-FR"]}
          canEdit={props?.canEdit ?? true}
          canReview={props?.canReview ?? true}
          open
          onOpenChange={vi.fn()}
          onOpenVariant={vi.fn()}
          startInEditMode={props?.startInEditMode}
        />
      </QueryClientProvider>
    </IntlProvider>
  );
  return render(ui);
}

describe("WorkspaceMemoryEntrySheet", () => {
  beforeEach(() => {
    apiMocks.getEntry.mockReset();
    apiMocks.patchEntry.mockReset();
    apiMocks.restoreEntry.mockReset();
  });

  it("shows provenance, variants, and ordered audit events", async () => {
    apiMocks.getEntry.mockResolvedValue(createDetail());

    renderSheet();

    await waitFor(() => {
      expect(screen.getByText("Checkout")).toBeInTheDocument();
    });
    expect(screen.getAllByText(/cart header/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Ada Lovelace/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Pago/)).toBeInTheDocument();
    expect(screen.getByText("Provenance")).toBeInTheDocument();
    expect(screen.getByText("History")).toBeInTheDocument();
    expect(screen.getAllByText("Created").length).toBeGreaterThan(0);
  });

  it("hides the editor for a read-only provider entry", async () => {
    apiMocks.getEntry.mockResolvedValue(
      createDetail({
        capabilities: { canEdit: false, readOnlyReason: "external_tms" },
      }),
    );

    renderSheet();

    await waitFor(() => {
      expect(screen.getByText("Change this entry in the connected TMS.")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("shows a recoverable conflict when a stale edit is rejected", async () => {
    const user = userEvent.setup();
    apiMocks.getEntry.mockResolvedValue(createDetail());
    apiMocks.patchEntry.mockRejectedValue(
      new GoSvcClientError({
        code: "stale_memory_entry",
        message: "This entry changed after it was loaded",
        status: 409,
      }),
    );

    renderSheet({ startInEditMode: true });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "This entry changed while you were editing. Load the latest version to continue.",
        ),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Load latest" })).toBeInTheDocument();
  });

  it("warns about a missing placeholder and puts it in at the caret", async () => {
    const user = userEvent.setup();
    const detail = createDetail();
    apiMocks.getEntry.mockResolvedValue({
      ...detail,
      memoryEntry: { ...detail.memoryEntry, sourceText: "Hi {name}", targetText: "Salut !" },
    });

    renderSheet({ startInEditMode: true });

    const target = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Target" });
    target.setSelectionRange(6, 6);
    await user.click(screen.getByRole("button", { name: "Insert {name}" }));
    expect(target).toHaveValue("Salut {name}!");
    expect(screen.getByText("The placeholder or tag matches the source")).toBeInTheDocument();
  });

  it("says that an approved entry goes back to draft, and saves it as one", async () => {
    const user = userEvent.setup();
    const detail = createDetail();
    apiMocks.getEntry.mockResolvedValue(detail);
    apiMocks.patchEntry.mockResolvedValue(detail);

    renderSheet({ startInEditMode: true });

    expect(await screen.findByText(/is approved and stays approved/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Draft" }));
    expect(screen.getByText(/Saving sends it back to draft/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(apiMocks.patchEntry).toHaveBeenCalledOnce());
    expect(apiMocks.patchEntry.mock.calls[0]?.[3]).toMatchObject({
      expectedVersion: 1,
      reviewStatus: "pending",
      targetText: "Paiement",
    });
  });

  function detailWithHistory() {
    const detail = createDetail({
      usage: {
        countedSince: "2026-08-02T00:00:00.000Z",
        unusedKnownFrom: "2027-02-02T00:00:00.000Z",
      },
    });
    const texts = (targetText: string) => ({
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Checkout",
      targetText,
    });
    const [created] = detail.auditEvents;
    return {
      ...detail,
      memoryEntry: {
        ...detail.memoryEntry,
        version: 3,
        suggestedCount: 128,
        lastSuggestedAt: "2026-08-03T00:00:00.000Z",
        metadata: { segmentKey: "cart.checkout", sourcePath: "locales/en.json" },
      },
      auditEvents: [
        { ...created!, after: texts("Passer la commande"), restorable: true },
        {
          ...created!,
          id: "evt-2",
          eventType: "updated" as const,
          version: 2,
          changedFields: ["targetText"],
        },
        {
          ...created!,
          id: "evt-3",
          eventType: "updated" as const,
          version: 3,
          changedFields: ["targetText"],
          before: texts("Payer la commande"),
          after: texts("Paiement"),
          restorable: false,
        },
      ],
    };
  }

  it("shows the usage, where the entry came from and what changed", async () => {
    apiMocks.getEntry.mockResolvedValue(detailWithHistory());
    renderSheet();

    expect(await screen.findByText(/Suggested 128 times/)).toBeInTheDocument();
    expect(screen.getByText(/Counted since .*Earlier suggestions are not known/)).toBeVisible();
    expect(screen.getByText("cart.checkout")).toBeInTheDocument();
    expect(screen.getByText("locales/en.json")).toBeInTheDocument();
    const [, unknown, changed] = screen.getAllByRole("listitem");
    expect(unknown).toHaveTextContent("The texts of this version were not kept.");
    expect(changed!.querySelector("del")).toHaveTextContent("Payer la commande");
    expect(changed!.querySelector("ins")).toHaveTextContent("Paiement");
    expect(changed).toHaveTextContent("Current version");
  });

  it("says above Save why an entry was not saved", async () => {
    const user = userEvent.setup();
    apiMocks.getEntry.mockResolvedValue(createDetail());
    apiMocks.patchEntry.mockRejectedValue(new Error("The translation is too long"));
    renderSheet({ startInEditMode: true });

    await user.click(await screen.findByRole("button", { name: "Save changes" }));
    const failure = await screen.findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't save the entry");
    expect(failure).toHaveTextContent("The translation is too long");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says under a version why it was not restored", async () => {
    const user = userEvent.setup();
    apiMocks.getEntry.mockResolvedValue(detailWithHistory());
    apiMocks.restoreEntry.mockRejectedValue(new Error("This memory is archived"));
    renderSheet();

    const restore = await screen.findByRole("button", { name: "Restore this version" });
    await user.click(restore);
    const failure = await screen.findByRole("alert");
    expect(failure).toHaveTextContent("Couldn't restore this version");
    expect(restore.closest("li")).toContainElement(failure);
  });

  it("restores a version whose texts are known, and says when someone saved first", async () => {
    const user = userEvent.setup();
    apiMocks.getEntry.mockResolvedValue(detailWithHistory());
    apiMocks.restoreEntry.mockRejectedValue(
      new GoSvcClientError({ code: "stale_memory_entry", message: "Changed", status: 409 }),
    );
    renderSheet();

    // Only the first of the three versions can be restored.
    await user.click(await screen.findByRole("button", { name: "Restore this version" }));
    expect(apiMocks.restoreEntry).toHaveBeenCalledExactlyOnceWith(
      "acme",
      "mem_1",
      "33333333-3333-4333-8333-333333333333",
      { version: 1, expectedVersion: 3 },
    );
    expect(await screen.findByRole("button", { name: "Load latest" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore this version" })).not.toBeInTheDocument();
  });

  it("offers no restore to someone who cannot edit", async () => {
    apiMocks.getEntry.mockResolvedValue(detailWithHistory());
    renderSheet({ canEdit: false });
    expect(await screen.findByText("History")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore this version" })).not.toBeInTheDocument();
  });

  it("lets a reviewer change the review state only", async () => {
    const user = userEvent.setup();
    const detail = createDetail();
    apiMocks.getEntry.mockResolvedValue(detail);
    apiMocks.patchEntry.mockResolvedValue(detail);

    renderSheet({ canEdit: false });

    await user.click(await screen.findByRole("button", { name: "Change review state" }));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Rejected" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(apiMocks.patchEntry).toHaveBeenCalledOnce());
    expect(apiMocks.patchEntry.mock.calls[0]?.[3]).toEqual({
      expectedVersion: 1,
      reviewStatus: "rejected",
    });
  });
});
