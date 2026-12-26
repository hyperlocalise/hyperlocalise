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
import { expect, fireEvent, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { ContentEditorDocumentEditorPane } from "./document-editor-pane";
import {
  CAT_STORY_DOCUMENT_ERROR_TARGET_URL,
  CAT_STORY_DOCUMENT_SOURCE_URL,
  CAT_STORY_DOCUMENT_TARGET_URL,
} from "./document-story-assets";
import { ContentEditorHtmlEditorPane } from "./html-editor-pane";

const markdown = (text: string) => `data:text/markdown,${encodeURIComponent(text)}`;
const html = (text: string) => `data:text/html,${encodeURIComponent(`<h1>${text}</h1>`)}`;

const meta = {
  title: "Packages/Content editor/Editing text files/Text Files",
  component: ContentEditorDocumentEditorPane,
  parameters: { layout: "fullscreen" },
  args: {
    documentKey: "intro:fr",
    sourceSrc: CAT_STORY_DOCUMENT_SOURCE_URL,
    targetSrc: CAT_STORY_DOCUMENT_TARGET_URL,
    filename: "intro.md",
    sourceLocale: "en",
    targetLocale: "fr",
    onSave: fn(async () => undefined),
  },
  render: (args) => (
    <div className="flex h-screen flex-col">
      <ContentEditorDocumentEditorPane {...args} />
    </div>
  ),
} satisfies Meta<typeof ContentEditorDocumentEditorPane>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Markdown: Story = {};

export const MarkdownSideBySide: Story = { args: { splitView: true } };

export const MarkdownReadOnly: Story = { args: { canEdit: false } };

/** A note the translator added has no source text, so its menu says so before the click. */
export const MarkdownNothingToTranslate: Story = {
  args: {
    sourceSrc: markdown("# Welcome\n\nInvite your team first."),
    targetSrc: markdown(
      "# Bienvenue\n\nInvitez d'abord votre équipe.\n\n> Pour nous joindre, écrivez à l'équipe France.",
    ),
    splitView: true,
    assistant: {
      sourceLocale: "en",
      targetLocale: "fr",
      lookupConcordance: async () => ({ glossaryTerms: [], translationMemoryMatches: [] }),
      translateBlock: async () => ({ suggestion: "Invitez votre équipe en premier." }),
    },
  },
  play: async ({ canvas }) => {
    const document = within(await canvas.findByRole("textbox", { name: "Translated document" }));
    const openMenu = async (text: RegExp) => {
      const block = await document.findByText(text);
      const { x, y } = block.getBoundingClientRect();
      await fireEvent.mouseMove(block, { clientX: x + 4, clientY: y + 4 });
      // `userEvent` would first move the pointer to 0, 0, away from the block.
      await fireEvent.click(
        await canvas.findByRole("button", { name: "Drag to move, or click for options" }),
      );
      return screen.findByRole("menuitem", { name: /^Translate block/ });
    };

    const translate = await openMenu(/^Invitez/);
    await waitFor(() => expect(translate).not.toHaveAttribute("aria-disabled", "true"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    const item = await openMenu(/^Pour nous joindre/);
    await waitFor(() => expect(item).toHaveAttribute("aria-disabled", "true"));
    await expect(item).toHaveTextContent("Nothing to translate");
  },
};

export const CouldNotLoad: Story = { args: { targetSrc: CAT_STORY_DOCUMENT_ERROR_TARGET_URL } };

export const Html: Story = {
  render: () => (
    <div className="flex h-screen flex-col">
      <ContentEditorHtmlEditorPane
        documentKey="welcome:de"
        sourceSrc={html("Welcome")}
        targetSrc={html("Willkommen")}
        filename="welcome.html"
        sourceLocale="en"
        targetLocale="de"
        splitView
        onSave={fn(async () => undefined)}
      />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByTitle("Source (en)")).toBeVisible();
  },
};
