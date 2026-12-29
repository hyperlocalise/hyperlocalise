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
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import {
  contentEditorQueueSortValues,
  type ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";

import { ContentEditorMoreMenu } from "./more-menu";
import { ContentEditorStringsToolbar } from "./strings-toolbar";
import { ContentEditorDisplayMenu, type ContentEditorGroupingViewMode } from "./view-menu";

type Args = {
  selecting: boolean;
  selectedCount: number;
  oneTask: boolean;
  isSearching: boolean;
  isImporting: boolean;
  copyTranslationProgress?: { completed: number; total?: number };
  onFindReplace: () => void;
};

function Toolbar({ selecting, oneTask, isImporting, onFindReplace, ...toolbar }: Args) {
  const [store] = useState(() => new ViewToolbarStore());
  const [search, setSearch] = useState("");
  const [wholeWord, setWholeWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [selectionMode, setSelectionMode] = useState(selecting);
  const [sort, setSort] = useState<ContentEditorQueueSort>("file_order");
  const [filesShown, setFilesShown] = useState(true);
  const [preference, setPreference] = useState<ContentEditorGroupingViewMode | null>(null);
  return (
    <ContentEditorStringsToolbar
      {...toolbar}
      search={search}
      onSearchChange={setSearch}
      wholeWord={wholeWord}
      onWholeWordChange={setWholeWord}
      regex={regex}
      onRegexChange={setRegex}
      selectionMode={selectionMode}
      onSelectionModeChange={setSelectionMode}
      visibleCount={48}
      onSelectAllVisible={fn()}
      onBulkApprove={fn()}
      onBulkCreateTask={fn()}
      onShowAllStrings={oneTask ? fn() : undefined}
      onDismissNewTaskHint={selecting ? fn() : undefined}
      isImportingBilingualFile={isImporting}
      viewMenu={
        <ContentEditorDisplayMenu
          toolbar={store}
          queueSort={sort}
          availableQueueSorts={contentEditorQueueSortValues}
          onQueueSortChange={setSort}
          grouping={{ view: preference ?? "individual", preference, changeView: setPreference }}
          filesPanelShown={filesShown}
          onFilesPanelShownChange={setFilesShown}
        />
      }
      moreMenu={
        <ContentEditorMoreMenu
          onFindReplace={onFindReplace}
          onExport={fn()}
          onCopyTranslation={fn()}
          isCopyingTranslation={Boolean(toolbar.copyTranslationProgress)}
          onImport={fn()}
          isImporting={isImporting}
          onShowActivity={fn()}
        />
      }
    />
  );
}

const meta = {
  title: "Packages/Content editor/Using the toolbar",
  component: Toolbar,
  args: {
    selecting: false,
    selectedCount: 0,
    oneTask: false,
    isSearching: false,
    isImporting: false,
    onFindReplace: fn(),
  },
} satisfies Meta<typeof Toolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.type(canvas.getByRole("searchbox"), "checkout");
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    const item = await screen.findByRole("menuitem", { name: /^Find and replace/ });
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);
    await expect(args.onFindReplace).toHaveBeenCalled();
  },
};

/** Once there is something to search for, it can be a whole word. */
export const WholeWords: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("searchbox"), "cat");
    await userEvent.click(canvas.getByRole("button", { name: "Whole words only" }));
    await expect(canvas.getByRole("button", { name: "Whole words only" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

/** The search can be a regular expression, here one that finds "color" and "colour". */
export const RegularExpression: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("searchbox"), "colou?r");
    await userEvent.click(canvas.getByRole("button", { name: "Regular expression" }));
    await expect(canvas.getByRole("button", { name: "Regular expression" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

/** An expression that can't be read says so while the search box is in use. */
export const InvalidRegularExpression: Story = {
  play: async ({ canvas }) => {
    const search = canvas.getByRole("searchbox");
    await userEvent.type(search, "(colour");
    await userEvent.click(canvas.getByRole("button", { name: "Regular expression" }));
    await userEvent.click(search);
    await expect(canvas.getByRole("alert")).toBeVisible();
    await expect(search).toHaveAttribute("aria-invalid", "true");
  },
};

/** Sort, merging identical strings, and the files panel. */
export const ViewOptions: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "View options" }));
    const files = await screen.findByText(/^Files panel/);
    await waitFor(() => expect(files).toBeVisible());
    const ordering = screen.getByRole("combobox", { name: "Ordering" });
    await userEvent.selectOptions(ordering, "Longest translation first");
    await expect(ordering).toHaveValue("target_length_desc");
  },
};

/** Opened from a task, so the list has only its strings. */
export const OneTask: Story = { args: { oneTask: true } };

/** Opened to make a task: tick boxes are on and a line says what to do. */
export const NewTask: Story = { args: { selecting: true } };

/** The bar for ticked strings takes the place of the search. */
export const StringsSelected: Story = { args: { selecting: true, selectedCount: 3 } };

export const Importing: Story = { args: { isImporting: true, isSearching: true } };

/** Reading a long file takes a moment, so the toolbar says how far it is. */
export const CopyingTranslation: Story = {
  args: { copyTranslationProgress: { completed: 300, total: 1240 } },
};
