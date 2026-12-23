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
import type { Editor } from "@tiptap/core";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import { DocumentEditor } from "./document-editor";
import { addDocumentSuggestions } from "./document-suggestions";
import {
  DocumentSuggestionBar,
  DocumentTranslateDialog,
  type DocumentTranslationProgress,
} from "./document-translation";

/** A document whose first two paragraphs have a suggestion waiting. */
function SuggestedDocument({
  progress,
  onStop,
}: {
  progress: DocumentTranslationProgress | null;
  onStop: () => void;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);

  return (
    <Box padding="3u">
      <DocumentEditor
        value={"Invite people first.\n\nThen give each one a role."}
        syntax="markdown"
        editable
        ariaLabel="Translated document"
        showOutline={false}
        onChange={() => {}}
        onInitialValue={() => {}}
        onEditorChange={setEditor}
      />
      {editor ? (
        <DocumentSuggestionBar editor={editor} progress={progress} onStop={onStop} />
      ) : null}
      <SuggestOnce editor={editor} />
    </Box>
  );
}

const TRANSLATIONS = ["Lade zuerst Personen ein.", "Gib dann jeder eine Rolle."];

function SuggestOnce({ editor }: { editor: Editor | null }) {
  const [done, setDone] = useState<Editor | null>(null);
  if (editor && done !== editor) {
    setDone(editor);
    queueMicrotask(() => {
      const suggestions: Parameters<typeof addDocumentSuggestions>[1] = [];
      editor.state.doc.forEach((node, from, index) => {
        const text = TRANSLATIONS[index];
        if (!text) return;
        suggestions.push({
          id: `suggestion-${index}`,
          from,
          to: from + node.nodeSize,
          originalText: node.textContent,
          replacement: [{ type: "paragraph", content: [{ type: "text", text }] }],
          replacementText: text,
          status: "pending",
        });
      });
      addDocumentSuggestions(editor, suggestions);
    });
  }
  return null;
}

const meta = {
  title: "Packages/Editing documents/Document Translation",
  component: DocumentTranslateDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    counts: { untranslated: 4, all: 12 },
    onStart: fn(),
  },
} satisfies Meta<typeof DocumentTranslateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseWhatToTranslate: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.type(screen.getByRole("textbox"), "Use du, not Sie");
    await userEvent.click(screen.getByRole("button", { name: "Translate" }));
    await expect(args.onStart).toHaveBeenCalledWith("untranslated", "Use du, not Sie");
  },
};

/** Only the whole document can be translated again. */
export const EverythingTranslated: Story = {
  args: { counts: { untranslated: 0, all: 12 } },
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(screen.getAllByRole("radio")[0]).toBeDisabled();
  },
};

export const ReviewSuggestions: Story = {
  render: () => <SuggestedDocument progress={null} onStop={fn()} />,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Accept all" }));
    const text = canvas.getByLabelText("Translated document");
    await expect(text).toHaveTextContent("Lade zuerst Personen ein.");
    await expect(canvas.queryByRole("button", { name: "Accept all" })).not.toBeInTheDocument();
  },
};

export const Translating: Story = {
  render: () => <SuggestedDocument progress={{ done: 2, total: 6 }} onStop={fn()} />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Stop" })).toBeInTheDocument();
  },
};
