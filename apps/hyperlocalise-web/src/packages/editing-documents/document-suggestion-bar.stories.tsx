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
import { expect, fn, userEvent } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import { DocumentEditor } from "./document-editor";
import { DocumentSuggestionBar } from "./document-suggestion-bar";
import { addDocumentSuggestions } from "./document-suggestions";
import type { DocumentTranslationProgress } from "./use-document-translation";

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
  title: "Packages/Editing documents/Document Suggestion Bar",
  component: SuggestedDocument,
  args: { progress: null, onStop: fn() },
} satisfies Meta<typeof SuggestedDocument>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReviewSuggestions: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Accept all" }));
    const text = canvas.getByLabelText("Translated document");
    await expect(text).toHaveTextContent("Lade zuerst Personen ein.");
    await expect(canvas.queryByRole("button", { name: "Accept all" })).not.toBeInTheDocument();
  },
};

export const Translating: Story = {
  args: { progress: { done: 2, total: 6 } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Stop" })).toBeInTheDocument();
  },
};
