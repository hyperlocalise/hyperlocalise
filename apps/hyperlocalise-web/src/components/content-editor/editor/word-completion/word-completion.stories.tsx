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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { ContentEditorTargetEditor } from "@/components/content-editor/editor/content-editor-target-editor";
import { Box } from "@/components/ui/layout/box";

import type { WordCompletionSource } from "./use-word-completion-source";

const GERMAN: WordCompletionSource = {
  targetLocale: "de-DE",
  getIntelligence: () => ({
    glossaryTerms: [
      { id: "1", source: "workspace", target: "Arbeitsbereich", approved: true, forbidden: false },
      { id: "2", source: "desk", target: "Arbeitstisch", approved: false, forbidden: true },
    ],
    aiSuggestion: "Möchten Sie den Arbeitsbereich {workspaceName} dauerhaft löschen?",
    translationMemoryMatches: [
      {
        id: "tm-1",
        sourceText: "Delete this work item?",
        targetText: "Dieses Arbeitselement löschen?",
        matchPercent: 74,
      },
    ] as never,
  }),
  getOtherTranslations: () => [
    "Die Arbeitszeit wird täglich erfasst.",
    "Legen Sie einen Arbeitsablauf für neue Arbeitszeit an.",
  ],
};

const ARABIC: WordCompletionSource = {
  targetLocale: "ar",
  getIntelligence: () => ({
    glossaryTerms: [
      { id: "1", source: "workspace", target: "مساحة العمل", approved: true, forbidden: false },
    ],
    aiSuggestion: "حذف مساحة العمل نهائيًا؟",
  }),
  getOtherTranslations: () => ["مساعدة فورية", "مساهمة جديدة"],
};

/** Real, but unkind: long phrases and compounds, a line break, markup, a match above 100%. */
const WORST_CASE: WordCompletionSource = {
  targetLocale: "de-DE",
  getIntelligence: () => ({
    glossaryTerms: [
      {
        id: "1",
        source: "Manage and approve notification settings for every customer account",
        target: "Benachrichtigungseinstellungen für alle Kundenkonten verwalten und freigeben",
        approved: true,
        forbidden: false,
      },
      {
        id: "2",
        source: "Named <b>user</b>",
        target: "  Benannter <b>Benutzer</b>\nmit Lizenz ",
        approved: true,
        forbidden: false,
      },
      { id: "3", source: "terms", target: "", approved: true, forbidden: false },
    ],
    aiSuggestion: "Benutzerkontensteuerungsrichtlinienverwaltungsoberfläche öffnen",
    translationMemoryMatches: [
      { id: "tm-1", sourceText: "", targetText: "Benötigt 🦊 Bestätigung", matchPercent: 101 },
    ] as never,
  }),
  getOtherTranslations: () => ["Bitte benachrichtigen", "Benannte benutzerdefinierte Felder"],
};

const ONE_WORD: WordCompletionSource = {
  targetLocale: "de-DE",
  getIntelligence: () => null,
  getOtherTranslations: () => ["Benutzer"],
};

const DATA = { demo: GERMAN, arabic: ARABIC, worst: WORST_CASE, one: ONE_WORD };

function Example({ sourceText, data }: { sourceText: string; data: keyof typeof DATA }) {
  const [value, setValue] = useState("");
  return (
    <Box padding="3u" maxWidth="document">
      <ContentEditorTargetEditor
        sourceText={sourceText}
        value={value}
        completion={DATA[data]}
        onChange={setValue}
      />
    </Box>
  );
}

const meta = {
  title: "CAT/Word completion",
  component: Example,
  parameters: { layout: "fullscreen" },
  args: { sourceText: "Delete the workspace {workspaceName} for good?", data: "demo" },
  argTypes: {
    data: {
      control: {
        type: "inline-radio",
        labels: { demo: "Demo data", arabic: "Arabic", worst: "Worst case", one: "One word" },
      },
      options: Object.keys(DATA),
    },
  },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Type a few letters of a German word to see the list. */
export const Default: Story = {};

/** Tab takes the highlighted word. */
export const WhileTyping: Story = {
  play: async ({ canvasElement }) => {
    const box = await within(canvasElement).findByRole("textbox");
    await userEvent.click(box);
    await userEvent.keyboard("Möchten Sie den Arb");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(list).toBeVisible());
    await expect(within(list).getAllByRole("option")[0]).toHaveTextContent("Arbeitsbereich");
    await expect(within(list).queryByText("Arbeitstisch")).toBeNull();
  },
};

export const RightToLeft: Story = {
  args: { data: "arabic" },
  play: async ({ canvasElement }) => {
    const box = await within(canvasElement).findByRole("textbox");
    await userEvent.click(box);
    await userEvent.keyboard("حذف مسا");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(list).toBeVisible());
    await expect(list).toHaveAttribute("dir", "rtl");
  },
};

/** Type `Ben` with **Worst case** picked under Controls to see what long words do. */
export const WorstCase: Story = {
  args: {
    data: "worst",
    sourceText:
      'Open <a href="https://example.com/workspaces/acme/projects/q3-launch/settings?tab=notifications&filter=unresolved">{notificationSettingsPageTitle}</a>',
  },
  play: async ({ canvasElement }) => {
    const box = await within(canvasElement).findByRole("textbox");
    await userEvent.click(box);
    await userEvent.keyboard("Ben");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(list).toBeVisible());
    await expect(within(list).getAllByRole("option")).toHaveLength(5);
  },
};
