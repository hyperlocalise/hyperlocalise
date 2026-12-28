"use client";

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
import { useCallback, useState } from "react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { ViewToolbarExtensionActiveFilters } from "@/components/ui/view-toolbar-connected";
import { ViewToolbarStore } from "@/components/ui/view-toolbar-store";

import { noStringsReasonMessages } from "@/packages/content-editor/browsing-strings/no-strings-reason.messages";

import type { ContentEditorQueueFilters } from "./filter-fields";
import { ContentEditorQueueFilterMenu, ContentEditorQueueFilterRegistration } from "./filter-menu";
import { ContentEditorQueueEmptyState } from "./no-strings";
import type { RenderTranslatedByOptions, TranslatedByOption } from "./translated-by-options";
import { useContentEditorTagSearch } from "./tag-search";

const LABELS = [
  { id: "checkout", title: "checkout" },
  { id: "release-7", title: "release-7" },
  { id: "onboarding", title: "onboarding" },
];

const AUTHORS: TranslatedByOption[] = [
  {
    qualifier: "user:11111111-2222-4333-8444-555555555555",
    label: "Ada Lovelace",
    person: { userId: "11111111-2222-4333-8444-555555555555", avatarUrl: null },
  },
  { qualifier: "job:job_spring", label: "Spring launch" },
];

const renderAuthors: RenderTranslatedByOptions = (children) => children(AUTHORS, false);

function Filters({ initial }: { initial: ContentEditorQueueFilters }) {
  const [toolbar] = useState(() => new ViewToolbarStore());
  const [filters, setFilters] = useState(initial);
  const openLabels = useCallback(() => undefined, []);
  return (
    <Box padding="3u">
      <Row spacing="1u">
        <ContentEditorQueueFilterRegistration
          toolbar={toolbar}
          filters={filters}
          providerKind="native"
          labels={LABELS}
          onOpenLabels={openLabels}
          renderTranslatedByOptions={renderAuthors}
          onChange={setFilters}
        />
        <ContentEditorQueueFilterMenu toolbar={toolbar} />
      </Row>
      <ViewToolbarExtensionActiveFilters store={toolbar} />
    </Box>
  );
}

const meta = { title: "CAT/Filtering Strings" } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Menu: Story = {
  render: () => <Filters initial={{ filter: "all" }} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Filter queue/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Translated by" }));
    // The values fade in.
    await waitFor(() =>
      expect(screen.getByRole("menuitemradio", { name: "Ada Lovelace" })).toBeVisible(),
    );
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Spring launch" }));
  },
};

/** Several statuses, and strings that match any of the filters. */
export const MatchAnyFilter: Story = {
  render: () => (
    <Filters initial={{ filter: "untranslated", advanced: { includeLabelIds: ["checkout"] } }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Status: Untranslated. Change" }));
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Not approved" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await canvas.findByRole("button", { name: "Match all filters. Change" }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Match any filter" }));
    await expect(
      await canvas.findByRole("button", { name: "Match any filter. Change" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Status: Untranslated, Not approved. Change" }),
    ).toBeVisible();
  },
};

/** Leaves out strings that repeat, and strings that are only numbers. */
export const RepetitionsAndNumbers: Story = {
  render: () => <Filters initial={{ filter: "all", advanced: { numbers: "not_only" } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Filter queue/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Repetitions" }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Not repeated" }));
    await expect(
      await canvas.findByRole("button", { name: /Not repeated/, hidden: true }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: /Not only numbers/, hidden: true }),
    ).toBeVisible();
  },
};

/** Keeps the strings with tags in their text, such as bold or links. Labels are another field. */
export const InlineTags: Story = {
  render: () => <Filters initial={{ filter: "all" }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Filter queue/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Inline tags" }));
    // The values fade in.
    await waitFor(() =>
      expect(screen.getByRole("menuitemradio", { name: "No inline tags" })).toBeVisible(),
    );
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Has inline tags" }));
    await expect(
      await canvas.findByRole("button", { name: /Has inline tags/, hidden: true }),
    ).toBeVisible();
  },
};

/** Finds strings by how close the memory match was that filled them: a band, or typed scores. */
export const MemoryMatch: Story = {
  render: () => <Filters initial={{ filter: "all" }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Filter queue/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Memory match" }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Fuzzy · 85–94%" }));
    await expect(
      await canvas.findByRole("button", { name: /Fuzzy · 85–94%/, hidden: true }),
    ).toBeVisible();
  },
};

/** Typed scores apply once both can be scores, and in either order. */
export const MemoryMatchScores: Story = {
  render: () => (
    <Filters initial={{ filter: "all", advanced: { memoryMatchFrom: 85, memoryMatchTo: 94 } }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Fuzzy · 85–94%/ }));
    const from = await screen.findByRole("textbox", { name: "From" });
    const to = screen.getByRole("textbox", { name: "To" });
    await expect(from).toHaveValue("85");
    await expect(to).toHaveValue("94");
    await userEvent.clear(from);
    await userEvent.type(from, "9");
    await expect(from).toBeInvalid();
    await userEvent.type(from, "9");
    await userEvent.clear(to);
    await userEvent.type(to, "80{Enter}");
    await expect(await screen.findByRole("menuitemradio", { name: "80–99%" })).toBeChecked();
    await expect(await canvas.findByRole("button", { name: /80–99%/, hidden: true })).toBeVisible();
  },
};

/** Finds strings by the words in their comments, in the same menu as With comments. */
export const WordsInComments: Story = {
  render: () => <Filters initial={{ filter: "all" }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Filter queue/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Comments" }));
    const words = await screen.findByRole("searchbox", { name: "Words in comments" });
    // The pause after "wrong " applies the filter, and the space must still be there for "price".
    await userEvent.type(words, "wrong ");
    await expect(
      await screen.findByRole("menuitemradio", { name: "Containing “wrong”" }),
    ).toBeChecked();
    await userEvent.type(words, "price{Enter}");
    await expect(words).toHaveValue("wrong price");
    await expect(
      await canvas.findByRole("button", { name: /Containing “wrong price”/, hidden: true }),
    ).toBeVisible();
  },
};

/** Clear empties the field too, so the words don't come back. */
export const ClearWordsInComments: Story = {
  tags: ["!autodocs"],
  render: () => <Filters initial={{ filter: "all", advanced: { commentText: "wrong price" } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Containing “wrong price”/ }));
    const words = await screen.findByRole("searchbox", { name: "Words in comments" });
    await expect(words).toHaveValue("wrong price");
    await userEvent.click(screen.getByRole("menuitemradio", { name: "With comments" }));
    await expect(words).toHaveValue("");
  },
};

export const NothingFoundInText: Story = {
  render: () => (
    <Box padding="3u">
      <ContentEditorQueueEmptyState
        copy={{ message: noStringsReasonMessages.emptyQueue }}
        filters={{ queueFilter: "all", search: "wrong price", tagsShown: true }}
        onSearchComments={fn()}
        onClearSearch={fn()}
        onClearFilters={fn()}
      />
    </Box>
  ),
};

export const NoWholeWordOfAnyStatus: Story = {
  render: () => (
    <Box padding="3u">
      <ContentEditorQueueEmptyState
        copy={{ message: noStringsReasonMessages.emptyQueue }}
        filters={{
          queueFilter: "all",
          search: "cat",
          queueAdvanced: { statuses: ["untranslated", "needs_review"], wholeWord: true },
          tagsShown: true,
        }}
        onClearSearch={fn()}
        onClearFilters={fn()}
      />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Status: Untranslated or Not approved")).toBeVisible();
    await expect(canvas.getByText("Whole words only")).toBeVisible();
  },
};

export const NoMatchOfARegularExpression: Story = {
  render: () => (
    <Box padding="3u">
      <ContentEditorQueueEmptyState
        copy={{ message: noStringsReasonMessages.emptyQueue }}
        filters={{
          queueFilter: "all",
          search: "colou?r",
          queueAdvanced: { regex: true },
          tagsShown: true,
        }}
        onClearSearch={fn()}
        onClearFilters={fn()}
      />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Regular expression")).toBeVisible();
  },
};

export const NoStringsWithFilters: Story = {
  render: () => (
    <Box padding="3u">
      <ContentEditorQueueEmptyState
        copy={{ message: noStringsReasonMessages.emptyQueue }}
        filters={{
          queueFilter: "translated_by",
          queueFilterQualifier: "job:job_spring",
          search: "delete workspace",
          queueAdvanced: { includeLabelIds: ["checkout", "release-7"] },
          tagsShown: true,
        }}
        renderTranslatedByOptions={renderAuthors}
        onClearSearch={fn()}
        onClearFilters={fn()}
      />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Spring launch/)).toBeVisible();
    await expect(canvas.getByText(/checkout and release-7/)).toBeVisible();
  },
};

function TagSearch() {
  const [search, setSearch] = useState("");
  const tagSearch = useContentEditorTagSearch({
    enabled: true,
    search,
    onSearchChange: setSearch,
    onQueueAdvancedChange: fn(),
    knownTags: LABELS.map((label) => label.id),
  });
  return (
    <Box padding="3u">
      <Box position="relative">
        <input
          {...tagSearch.inputProps}
          aria-label="Search strings"
          value={tagSearch.inputValue}
          onChange={(event) => tagSearch.onInputChange(event.target.value)}
          onKeyDown={tagSearch.onInputKeyDown}
        />
        {tagSearch.suggestions}
      </Box>
    </Box>
  );
}

export const SearchByTag: Story = {
  render: () => <TagSearch />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("combobox"), "tag:re");
    await expect(await canvas.findByRole("option", { name: "release-7" })).toBeVisible();
  },
};
