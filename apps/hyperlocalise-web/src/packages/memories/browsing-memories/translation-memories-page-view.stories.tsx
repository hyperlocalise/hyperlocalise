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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PlugIcon } from "@phosphor-icons/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { DoneMark } from "@/components/ui/done-mark";

import { emptyMemoryCreateForm } from "./memory-list";
import {
  createMemoryListRow,
  emptyMemoryLibraryFixture,
  memoryLibraryFixture,
  translationMemoriesFixture,
} from "./translation-memories.fixture";
import { expectToLoadInPlace, LoadsInPlace } from "@/lib/primitives/loads-in-place/loads-in-place";
import { TranslationMemoriesPageView } from "./translation-memories-page-view";

const meta = {
  title: "Packages/Memories/Browsing memories/Page",
  component: TranslationMemoriesPageView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    ...memoryLibraryFixture,
    renderProviderIcon: () => <PlugIcon aria-hidden />,
    onLoadMore: fn(),
    onFiltersChange: fn(),
    onClearFilters: fn(),
    allowCreateMemories: true,
    hasConnectedProvider: true,
    importDialogOpen: false,
    onImportDialogOpenChange: fn(),
    createForm: emptyMemoryCreateForm(),
    onCreateFormChange: fn(),
    createErrors: {},
    isCreating: false,
    onSubmitCreateMemory: fn(),
    onCreateMemory: fn(),
    onImportMemory: fn(),
    onRenameMemory: fn(),
    onDeleteMemory: fn(),
  },
} satisfies Meta<typeof TranslationMemoriesPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Memories of the workspace and of every TMS share one table, below the totals of the library. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Translation Memories" })).toBeInTheDocument();
    const table = within(canvas.getByRole("table", { name: "Translation Memories" }));
    for (const name of ["Name", "Source", "Entries", "Languages", "Projects"]) {
      await expect(table.getByRole("columnheader", { name })).toBeInTheDocument();
    }
    for (const name of [/Product UI.*Workspace/, /Phrase TM.*Phrase/, /Crowdin Memory.*Crowdin/]) {
      await expect(table.getByRole("row", { name })).toBeInTheDocument();
    }
    await expect(canvas.getByText("1 workspace · 2 provider-managed")).toBeInTheDocument();
    await expect(canvas.getByText("59.7K")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "All sources 3" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Import file" })).toBeInTheDocument();
  },
};

export const RowMenu: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Actions for Product UI" }));
    for (const name of [
      "Open",
      "Rename",
      "Export",
      "Import history",
      "Delete translation memory",
    ]) {
      await expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument();
    }
  },
};

/** What was just done shows in the row it was done to. A deleted memory loses its link and menu. */
export const JustSavedAndDeleted: Story = {
  args: {
    markAt: (memoryId) =>
      memoryId === translationMemoriesFixture[0]!.id ? (
        <DoneMark>Saved</DoneMark>
      ) : memoryId === translationMemoriesFixture[1]!.id ? (
        <DoneMark>Deleted</DoneMark>
      ) : null,
    isDeleted: (memoryId) => memoryId === translationMemoriesFixture[1]!.id,
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await waitFor(() => expect(canvas.getByText("Deleted")).toBeVisible());
    const { name } = translationMemoriesFixture[1]!;
    await expect(canvas.queryByRole("link", { name })).toBeNull();
    await expect(canvas.queryByRole("button", { name: `Actions for ${name}` })).toBeNull();
  },
};

/** Every filter can be combined with the others, and with the search. */
export const Filtered: Story = {
  args: {
    memories: translationMemoriesFixture.slice(1, 2),
    sourceCounts: { native: 0, external_tms: 1 },
    filters: {
      ...memoryLibraryFixture.filters,
      searchQuery: "french",
      projectFilter: "project-1",
      syncFilter: "synced",
      accessFilter: "view",
    },
    hasOtherFilters: true,
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText("1 TM matches")).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Used in project: Product website. Change" }),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Remove Sync filter" }));
    await expect(args.onFiltersChange).toHaveBeenCalledWith({ syncFilter: "all" });

    await userEvent.click(canvas.getByRole("button", { name: "Filter 3" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /^Provider/ }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Phrase" }));
    await expect(args.onFiltersChange).toHaveBeenCalledWith({ providerFilter: "phrase" });
    await userEvent.click(await screen.findByRole("menuitem", { name: /^Drafts/ }));
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Has drafts to review" }),
    );
    await expect(args.onFiltersChange).toHaveBeenCalledWith({ draftsOnly: true });
  },
};

export const Loading: Story = {
  args: {
    memories: [],
    query: { isLoading: true, isError: false, isSuccess: false, error: null },
    sourceCounts: {},
    totals: { data: undefined, isLoading: true, isError: false, leavesOutProvider: false },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("table", { name: "Translation Memories" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await expect(canvas.getByRole("button", { name: "All sources" })).toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: { ...emptyMemoryLibraryFixture, hasConnectedProvider: false },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Translate each sentence once" }),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Import file" }).length).toBeGreaterThan(0);
    await expect(canvas.getByRole("link", { name: "Connect a provider" })).toHaveAttribute(
      "href",
      "/org/acme/integrations",
    );
  },
};

export const EmptyReadOnly: Story = {
  args: { ...emptyMemoryLibraryFixture, allowCreateMemories: false, hasConnectedProvider: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No translation memories yet")).toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Create translation memory" }),
    ).not.toBeInTheDocument();
  },
};

export const ImportDialogOpen: Story = {
  args: {
    importDialogOpen: true,
  },
  play: async () => {
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Create a translation memory from a file",
    });
    await expect(within(dialog).getByRole("button", { name: "Choose file" })).toBeInTheDocument();
  },
};

/** The new memory's file shows how much of it was sent. */
export const ImportDialogUploading: Story = {
  args: {
    importDialogOpen: true,
    isCreating: true,
    importProgress: { state: "sending", sent: 0.4 },
    createForm: {
      name: "product",
      description: "",
      importFile: new File(["en,fr\n".repeat(400)], "product.csv"),
    },
  },
  play: async () => {
    const dialog = await within(document.body).findByRole("dialog");
    await expect(within(dialog).getByText(/· 40%$/)).toBeInTheDocument();
  },
};

/** A long name wraps, and a file that can't be read says so below its own name. */
export const ImportDialogWrongFile: Story = {
  args: {
    importDialogOpen: true,
    createForm: {
      name: "Marketing launch memory for the winter campaign in Europe, the Middle East and Africa",
      description: "",
      importFile: new File(["%PDF"], "marketing-launch-memory-2026-Q4-emea-final-v12.pdf"),
    },
    createErrors: { importFile: "Choose a TMX, XLIFF, XLSX, or CSV file." },
  },
  play: async () => {
    const dialog = await within(document.body).findByRole("dialog");
    await expect(within(dialog).getByText(/^Choose a TMX/)).toBeInTheDocument();
  },
};

/** Nothing loaded, so neither the table nor the totals show a number. */
export const LoadError: Story = {
  args: {
    memories: [],
    sourceCounts: {},
    query: {
      isLoading: false,
      isError: true,
      isSuccess: false,
      error: new Error("The translation memories API returned a 500."),
      refetch: fn(),
    },
    totals: {
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: fn(),
      leavesOutProvider: false,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("The translation memories API returned a 500."),
    ).toBeInTheDocument();
    await expect(canvas.getByText("The totals did not load.")).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Try again" })).toHaveLength(2);
  },
};

/** The TMS did not answer. The workspace's own memories stay. */
export const ProviderFailed: Story = {
  args: {
    memories: translationMemoriesFixture.slice(0, 1),
    sourceCounts: { native: 1 },
    query: {
      isLoading: false,
      isError: true,
      isSuccess: false,
      error: new Error("Crowdin did not answer."),
      refetch: fn(),
    },
    totals: {
      ...memoryLibraryFixture.totals,
      data: {
        memories: { native: 1, external_tms: 0 },
        units: 1_200,
        uncountedMemories: 0,
        projects: 1,
      },
      leavesOutProvider: true,
    },
    liveProviderKind: "crowdin",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Product UI")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin did not answer.")).toBeInTheDocument();
    await expect(canvas.getByText("Without the TMs of Crowdin")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Workspace 1" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Provider" })).toBeInTheDocument();
  },
};

/** Some providers list the memories of one project only. */
export const TmsProjectNeeded: Story = {
  args: {
    memories: [createMemoryListRow()],
    sourceCounts: { native: 1, external_tms: 0 },
    totals: { ...memoryLibraryFixture.totals, leavesOutProvider: true },
    liveProviderKind: "lokalise",
    providerKinds: ["lokalise"],
    tmsProjects: { options: [{ id: "tms-1", name: "Mobile app" }], loading: false },
    needsTmsProject: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Choose a TMS project")).toBeInTheDocument();
    await expect(canvas.getByText("Without the projects in Lokalise")).toBeInTheDocument();
  },
};

export const NoFilterMatches: Story = {
  args: {
    memories: [],
    sourceCounts: { native: 0, external_tms: 0 },
    filters: { ...memoryLibraryFixture.filters, sourceFilter: "external_tms", searchQuery: "xyz" },
    hasOtherFilters: true,
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText("No translation memories match “xyz”")).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Provider 0", pressed: true }),
    ).toBeInTheDocument();
    // The totals are those of the whole library.
    await expect(canvas.getByText("1 workspace · 2 provider-managed")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Clear filters" }));
    await expect(args.onClearFilters).toHaveBeenCalledTimes(1);
  },
};

export const LoadMore: Story = {
  args: { hasMore: true },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Show( \d+)? more$/ }));
    await expect(args.onLoadMore).toHaveBeenCalledTimes(1);
  },
};

/** What shows while the page loads stays where it is once the data is there. */
export const LoadsWithoutJumps: Story = {
  render: (args) => (
    <LoadsInPlace>
      {(isLoading) => (
        <TranslationMemoriesPageView {...args} {...(isLoading ? Loading.args : null)} />
      )}
    </LoadsInPlace>
  ),
  play: async ({ canvasElement }) => {
    await expectToLoadInPlace(canvasElement, {
      selectors: ["h1", "[data-slot=view-toolbar]", "thead", "tbody tr:nth-child(2)"],
      loadedText: "Product UI",
    });
  },
};
