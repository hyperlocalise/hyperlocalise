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
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorEditTmSegmentButton,
  ContentEditorEditTmSegmentDialog,
  type ContentEditorEditTmSegmentDialogProps,
} from "./edit-tm-segment";
import { ContentEditorPluralSuggestionCoverage } from "./plural-suggestion-coverage";
import { ContentEditorTmFragmentList } from "./tm-fragment-list";
import type { ContentEditorTmMatchDetail } from "./tm-match-details";
import { ContentEditorTmMatchDetailsMenu } from "./tm-match-details-menu";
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

/** A name that is not known, or that the memory hides from this person, is left out. */
export const Provenance: Story = {
  args: {
    matches: [
      {
        ...matches[0]!,
        provenance: {
          approvedBy: "Ada Lovelace",
          projectName: "Mobile app",
          lastChangedAt: "2026-12-03T12:00:00.000Z",
        },
      },
      {
        ...matches[1]!,
        provenance: { addedBy: "Grace Hopper", lastChangedAt: "2026-11-18T12:00:00.000Z" },
      },
      { ...matches[2]!, provenance: { lastChangedAt: "2025-06-02T12:00:00.000Z" } },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Approved by Ada Lovelace")).toBeVisible();
    await expect(canvas.getByText("Project: Mobile app")).toBeVisible();
    await expect(canvas.getByText("Added by Grace Hopper")).toBeVisible();
  },
};

/** The translation says something else than the exact match: the badge says so, the words show how. */
export const DiffersFromTranslation: Story = {
  args: {
    currentTranslation: "Dashboard-Karte mit der Anzahl der Texte, die geprüft werden müssen.",
    differentMatchIds: new Set(["exact"]),
    targetLocale: "de-DE",
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getAllByText("Differs")).toHaveLength(1);
    await expect(
      [...canvasElement.querySelectorAll("li:first-child mark")].map((mark) => mark.textContent),
    ).toEqual(["Zahl", "Übersetzungen"]);
    await userEvent.hover(canvas.getByText("Differs"));
    await waitFor(() =>
      expect(screen.getByRole("tooltip")).toHaveTextContent("The memory has another translation"),
    );
  },
};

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

const editDialogArgs = {
  match: { ...matches[0]!, canDelete: true },
  segmentRef: matches[0]!.segmentRef!,
  onOpenChange: fn(),
} satisfies ContentEditorEditTmSegmentDialogProps;

const LONG_SOURCE =
  "Your payment of {amount} to Bartholomew Fitzgerald-Montgomery couldn't be reconciled with invoice {invoice}. Check the reference and try again, or contact billing@northwind-industries-holdings.example.com.";

/** The entry has no text in the language that is open, so people choose which one to change. */
export const EditEntryLanguage: Story = {
  render: () => (
    <ContentEditorEditTmSegmentDialog
      {...editDialogArgs}
      requests={{
        ...tmSegments,
        targetLocale: () => "ja",
        load: async () => ({
          source: { id: "en", locale: "en-US", text: LONG_SOURCE, isSource: true },
          records: [
            {
              id: "ar",
              locale: "ar",
              text: "تعذّرت مطابقة دفعتك مع الفاتورة. تحقّق من المرجع وحاول مرة أخرى.",
              isSource: false,
            },
            {
              id: "de",
              locale: "de",
              text: "Ihre Zahlung passt zu keiner Rechnung.",
              isSource: false,
            },
          ],
        }),
      }}
    />
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(await within(dialog).findByRole("button", { name: /^Language/ }));
    await userEvent.click(await screen.findByRole("option", { name: /German/ }));
    await expect(within(dialog).getByRole("textbox", { name: "German" })).toHaveValue(
      "Ihre Zahlung passt zu keiner Rechnung.",
    );
  },
};

/** What was typed stays, and the reason shows above the buttons. */
export const EditEntryNotSaved: Story = {
  render: () => (
    <ContentEditorEditTmSegmentDialog
      {...editDialogArgs}
      requests={{
        ...tmSegments,
        save: async () => {
          throw new Error("Someone else changed this entry. Open it again to see their text.");
        },
      }}
    />
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    const source = await within(dialog).findByRole("textbox", { name: "English" });
    const save = within(dialog).getByRole("button", { name: "Save" });
    await userEvent.clear(source);
    await userEvent.click(save);
    await expect(await within(dialog).findByText("Source text is required")).toBeInTheDocument();
    await userEvent.type(source, "Reviews today");
    await userEvent.click(save);
    await expect(await within(dialog).findByText(/Someone else changed/)).toBeInTheDocument();
    await expect(source).toHaveValue("Reviews today");
  },
};

export const EditEntryNotLoaded: Story = {
  render: () => {
    let tries = 0;
    return (
      <ContentEditorEditTmSegmentDialog
        {...editDialogArgs}
        requests={{
          ...tmSegments,
          load: async (ref) => {
            tries += 1;
            if (tries === 1) throw new Error("The memory is being updated.");
            return tmSegments.load(ref);
          },
        }}
      />
    );
  },
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(await within(dialog).findByRole("button", { name: /try again/i }));
    await expect(
      await within(dialog).findByDisplayValue(matches[0]!.targetText),
    ).toBeInTheDocument();
  },
};

function MatchesWithDetailsMenu() {
  const [hidden, setHidden] = useState<ContentEditorTmMatchDetail[]>(["memory"]);
  return (
    <Rows spacing="1u" align="stretch">
      <Rows spacing="0" align="end">
        <ContentEditorTmMatchDetailsMenu
          hidden={hidden}
          onShownChange={(detail, shown) =>
            setHidden(shown ? hidden.filter((other) => other !== detail) : [...hidden, detail])
          }
        />
      </Rows>
      <ContentEditorTmMatchList matches={matches} hiddenDetails={hidden} onUse={fn()} />
    </Rows>
  );
}

/** People choose what each match shows. The score and the warnings always do. */
export const ChooseDetails: Story = {
  render: () => <MatchesWithDetailsMenu />,
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("Dashboard card")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Match details" }));
    const source = await screen.findByRole("menuitemcheckbox", { name: "Source text" });
    await waitFor(() => expect(source).toBeVisible());
    await userEvent.click(source);
    await expect(canvas.queryByText(matches[0]!.sourceText)).not.toBeInTheDocument();
    await expect(canvas.getByText(matches[0]!.targetText)).toBeInTheDocument();
    await expect(source).toBeVisible();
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
