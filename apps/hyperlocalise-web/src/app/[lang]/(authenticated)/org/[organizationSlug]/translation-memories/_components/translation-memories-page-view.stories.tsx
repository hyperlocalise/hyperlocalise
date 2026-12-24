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
import { expect, fn, screen, within } from "storybook/test";

import {
  createEmptyMemoryFormFixture,
  translationMemoriesFixture,
} from "./translation-memories.fixture";
import { TranslationMemoriesPageView } from "./translation-memories-page-view";

const nativeMemories = translationMemoriesFixture.filter((memory) => memory.source === "native");
const externalMemories = translationMemoriesFixture.filter(
  (memory) => memory.source === "external_tms",
);

const meta = {
  title: "App/TranslationMemories/Page",
  component: TranslationMemoriesPageView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    organizationSlug: "acme",
    nativeMemories,
    externalMemories,
    nativeTotal: nativeMemories.length,
    externalTotal: externalMemories.length,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    allowCreateMemories: true,
    hasConnectedProvider: true,
    connectedProviderKinds: ["phrase", "crowdin"],
    useLiveProviderMemories: false,
    selectedExternalProjectId: "",
    onSelectedExternalProjectIdChange: fn(),
    searchQuery: "",
    onSearchQueryChange: fn(),
    sourceFilter: "all",
    onSourceFilterChange: fn(),
    projectFilter: "all",
    onProjectFilterChange: fn(),
    projects: [],
    providerFilter: "all",
    onProviderFilterChange: fn(),
    syncFilter: "all",
    onSyncFilterChange: fn(),
    providerKinds: ["phrase", "crowdin"],
    hasExternalMemories: true,
    hasMemories: true,
    showNoFilterMatches: false,
    hasActiveFilters: false,
    onClearFilters: fn(),
    nativeHasMore: false,
    nativeIsLoadingMore: false,
    onNativeLoadMore: fn(),
    externalHasMore: false,
    externalIsLoadingMore: false,
    onExternalLoadMore: fn(),
    importDialogOpen: false,
    onImportDialogOpenChange: fn(),
    createForm: createEmptyMemoryFormFixture(),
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

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Translation Memories" })).toBeInTheDocument();
    await expect(canvas.getAllByRole("columnheader", { name: "Name" })).toHaveLength(3);
    await expect(canvas.getAllByRole("columnheader", { name: "Translation units" })).toHaveLength(
      3,
    );
    await expect(canvas.getAllByRole("columnheader", { name: "Languages" })).toHaveLength(3);
    await expect(canvas.getAllByRole("columnheader", { name: "Projects" })).toHaveLength(3);
    await expect(canvas.getByText("Hyperlocalise")).toBeInTheDocument();
    await expect(canvas.getByText("Phrase")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin")).toBeInTheDocument();
    await expect(canvas.getByText("Product UI")).toBeInTheDocument();
    await expect(canvas.getByText("No projects assigned")).toBeInTheDocument();
    await expect(canvas.getByText("Phrase TM")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin Memory")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Import file" })).toBeInTheDocument();
  },
};

export const RowMenu: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Actions for Product UI" }));
    for (const name of ["Open", "Rename", "Export", "Import history", "Delete memory"]) {
      await expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument();
    }
  },
};

export const Filtered: Story = {
  args: {
    projects: [
      { id: "project-ios", name: "iOS app" },
      { id: "project-web", name: "Marketing website" },
    ],
    projectFilter: "project-web",
    syncFilter: "synced",
    hasActiveFilters: true,
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(
      canvas.getByRole("button", { name: "Project: Marketing website. Change" }),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Remove Sync filter" }));
    await expect(args.onSyncFilterChange).toHaveBeenCalledWith("all");
    const page = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter 2" }));
    await userEvent.click(await page.findByRole("menuitem", { name: /^Provider/ }));
    await userEvent.click(await page.findByRole("menuitemradio", { name: "Phrase" }));
    await expect(args.onProviderFilterChange).toHaveBeenCalledWith("phrase");
  },
};

export const Loading: Story = {
  args: {
    nativeMemories: [],
    externalMemories: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: { isLoading: true, isError: false, isSuccess: false, error: null },
    externalQuery: { isLoading: true, isError: false, isSuccess: false, error: null },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("table", { name: "Translation Memories" })).toBeInTheDocument();
    await expect(canvas.getByText("Hyperlocalise")).toBeInTheDocument();
    await expect(canvas.getByText("Phrase")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin")).toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: {
    hasMemories: false,
    hasExternalMemories: false,
    hasConnectedProvider: false,
    nativeMemories: [],
    externalMemories: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Translate each sentence once" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText(
        "Create a workspace memory, upload a TMX, XLIFF, XLSX, or CSV file, then assign it to the projects that should use it.",
      ),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Import file" }).length).toBeGreaterThan(0);
  },
};

export const NoProviderConnected: Story = {
  args: {
    nativeMemories: [],
    externalMemories: [],
    nativeTotal: 0,
    externalTotal: 0,
    allowCreateMemories: false,
    hasConnectedProvider: false,
    connectedProviderKinds: [],
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Hyperlocalise")).toBeInTheDocument();
    await expect(canvas.getByText("TMS")).toBeInTheDocument();
    await expect(canvas.getByText("No Hyperlocalise memories")).toBeInTheDocument();
    await expect(canvas.getByText("Connect a TMS provider")).toBeInTheDocument();
    await expect(
      canvas.getAllByRole("link", { name: "Connect a provider" }).length,
    ).toBeGreaterThan(0);
  },
};

export const CanCreateWithoutProvider: Story = {
  args: {
    nativeMemories: [],
    externalMemories: [],
    nativeTotal: 0,
    externalTotal: 0,
    allowCreateMemories: true,
    hasConnectedProvider: false,
    connectedProviderKinds: [],
    hasMemories: false,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Connect a provider" })).toHaveAttribute(
      "href",
      "/org/acme/integrations",
    );
  },
};

export const ReadOnly: Story = {
  args: {
    allowCreateMemories: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Create memory" })).not.toBeInTheDocument();
  },
};

export const ImportDialogOpen: Story = {
  args: {
    importDialogOpen: true,
  },
  play: async () => {
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Create a memory from a file",
    });
    await expect(within(dialog).getByRole("button", { name: "File" })).toBeInTheDocument();
  },
};

export const LoadError: Story = {
  args: {
    nativeMemories: [],
    externalMemories: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: {
      isLoading: false,
      isError: true,
      isSuccess: false,
      error: new Error("The translation memories API returned a 500."),
    },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Could not load this group.")).toBeInTheDocument();
    await expect(
      canvas.getByText("The translation memories API returned a 500."),
    ).toBeInTheDocument();
  },
};

export const LoadMoreFailed: Story = {
  args: {
    nativeQuery: {
      isLoading: false,
      isError: true,
      isSuccess: false,
      error: new Error("The next page failed to load."),
    },
    nativeHasMore: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Product UI")).toBeInTheDocument();
    await expect(canvas.getByText("The next page failed to load.")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Load more" })).toBeNull();
  },
};

export const LiveProjectSelectionRequired: Story = {
  args: {
    nativeMemories: [],
    externalMemories: [],
    nativeTotal: 0,
    externalTotal: 0,
    useLiveProviderMemories: true,
    connectedProviderKinds: ["phrase"],
    allowCreateMemories: false,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Choose a TMS project")).toBeInTheDocument();
  },
};

export const NoFilterMatches: Story = {
  args: {
    nativeMemories: [],
    externalMemories: [],
    nativeTotal: 0,
    externalTotal: 0,
    hasMemories: false,
    hasActiveFilters: true,
    showNoFilterMatches: true,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText((content) =>
        content.includes("No translation memories match your filters."),
      ),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Clear filters" }).length).toBeGreaterThan(
      0,
    );
  },
};

export const ExternalSourceWithoutMatches: Story = {
  args: {
    nativeMemories: [],
    externalMemories: [],
    nativeTotal: 0,
    externalTotal: 0,
    hasMemories: false,
    projects: [],
    sourceFilter: "external_tms",
    hasActiveFilters: true,
    showNoFilterMatches: true,
    hasConnectedProvider: false,
    connectedProviderKinds: [],
    nativeQuery: { isLoading: false, isError: false, isSuccess: false, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: /^Provider/, pressed: true }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByText((content) =>
        content.includes("No translation memories match your filters."),
      ),
    ).toBeInTheDocument();
    await expect(
      (await canvas.findAllByRole("button", { name: "Clear filters" })).length,
    ).toBeGreaterThan(0);
  },
};

export const LoadMore: Story = {
  args: {
    nativeHasMore: true,
    externalHasMore: true,
  },
  play: async ({ canvas, args, userEvent }) => {
    const loadMoreButtons = canvas.getAllByRole("button", { name: "Load more" });
    await expect(loadMoreButtons).toHaveLength(2);
    await userEvent.click(loadMoreButtons[0]!);
    await expect(args.onNativeLoadMore).toHaveBeenCalledTimes(1);
    await userEvent.click(loadMoreButtons[1]!);
    await expect(args.onExternalLoadMore).toHaveBeenCalledTimes(1);
  },
};
