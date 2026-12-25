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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorEditTmSegmentButton,
  ContentEditorEditTmSegmentDialog,
  type ContentEditorEditTmSegmentDialogProps,
} from "./edit-tm-segment";
import { ContentEditorPluralSuggestionCoverage } from "./plural-suggestion-coverage";
import { ContentEditorTmFragmentList } from "./tm-fragment-list";
import { ContentEditorTmMatchList } from "./tm-match-list";
import { ContentEditorTmNeedsReviewBadge } from "./tm-needs-review-badge";
import type { ContentEditorTmSegmentRequests } from "./tm-segment";

const editable = {
  canEdit: true,
  canDelete: true,
  segmentRef: { kind: "native", memoryId: "memory", entryId: "entry" },
} satisfies Partial<ContentEditorTranslationMemoryMatch>;

const matches: ContentEditorTranslationMemoryMatch[] = [
  {
    id: "exact",
    sourceText: "Dashboard card showing how many translations need review.",
    targetText: "Dashboard-Karte mit der Zahl der Übersetzungen, die geprüft werden müssen.",
    matchPercent: 100,
    contextLabel: "Dashboard card",
    ...editable,
  },
  {
    id: "fuzzy",
    sourceText: "Dashboard card showing how many jobs need review today.",
    targetText: "Dashboard-Karte mit der Zahl der Aufträge, die heute geprüft werden müssen.",
    matchPercent: 82,
    contextLabel: "Dashboard card",
  },
  {
    id: "weak",
    sourceText: "Reviews waiting for approval",
    targetText: "Prüfungen, die auf Freigabe warten",
    matchPercent: 61,
    contextLabel: "Review queue",
  },
];

const tmSegments: ContentEditorTmSegmentRequests = {
  targetLocale: () => "de",
  load: async () => ({
    source: { id: "en", locale: "en", text: matches[0]!.sourceText, isSource: true },
    records: [
      { id: "de", locale: "de", text: matches[0]!.targetText, isSource: false },
      { id: "fr", locale: "fr", text: "Carte du tableau de bord", isSource: false },
    ],
  }),
  save: fn(async () => {}),
  removeRecord: fn(async () => {}),
};

const renderEditDialog = (props: ContentEditorEditTmSegmentDialogProps) => (
  <ContentEditorEditTmSegmentDialog {...props} requests={tmSegments} />
);

const meta = {
  title: "Packages/Content editor/Reusing translations/Memory Matches",
  component: ContentEditorTmMatchList,
  args: {
    matches,
    currentSourceText: "Dashboard card showing how many translations need review.",
    onUse: fn(),
    renderEditDialog,
  },
} satisfies Meta<typeof ContentEditorTmMatchList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Words that differ from the current source are marked. */
export const Matches: Story = {};

export const ReadOnly: Story = { args: { onUse: undefined, renderEditDialog: undefined } };

/** Changing the entry changes it for everyone who uses the memory. */
export const EditEntry: Story = {
  render: () => (
    <ContentEditorEditTmSegmentButton match={matches[0]!} renderDialog={renderEditDialog} />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button"));
    const translation = await screen.findByDisplayValue(matches[0]!.targetText);
    await waitFor(() => expect(translation).toBeVisible());
  },
};

/** Parts of the string that a memory has, when it doesn't have the whole string. */
export const Fragments: Story = {
  render: () => (
    <ContentEditorTmFragmentList
      fragments={[
        { id: "card", sourceText: "Dashboard card", targetText: "Dashboard-Karte" },
        { id: "review", sourceText: "need review", targetText: "müssen geprüft werden" },
      ]}
      onInsert={fn()}
    />
  ),
};

/** Notes on a match: nobody reviewed it, or it lacks plural forms the language needs. */
export const Notes: Story = {
  render: () => (
    <Rows spacing="1u" align="start">
      <ContentEditorTmNeedsReviewBadge />
      <ContentEditorPluralSuggestionCoverage
        target={{ sourceText: "{count, plural, one {# file} other {# files}}", locale: "pl" }}
        suggestion="{count, plural, one {# plik} other {# pliku}}"
      />
    </Rows>
  ),
};
