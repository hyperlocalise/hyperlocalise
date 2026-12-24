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

function Example({
  sourceText,
  completion,
}: {
  sourceText: string;
  completion: WordCompletionSource;
}) {
  const [value, setValue] = useState("");
  return (
    <Box padding="3u" maxWidth="document">
      <ContentEditorTargetEditor
        sourceText={sourceText}
        value={value}
        completion={completion}
        onChange={setValue}
      />
    </Box>
  );
}

const meta = {
  title: "CAT/Word completion",
  component: Example,
  parameters: { layout: "fullscreen" },
  args: { sourceText: "Delete the workspace {workspaceName} for good?", completion: GERMAN },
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
  args: { completion: ARABIC },
  play: async ({ canvasElement }) => {
    const box = await within(canvasElement).findByRole("textbox");
    await userEvent.click(box);
    await userEvent.keyboard("حذف مسا");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(list).toBeVisible());
    await expect(list).toHaveAttribute("dir", "rtl");
  },
};
