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
import { expect, fn } from "storybook/test";

import { ContentEditorDocumentEditorPane } from "./document-editor-pane";
import {
  CAT_STORY_DOCUMENT_ERROR_TARGET_URL,
  CAT_STORY_DOCUMENT_SOURCE_URL,
  CAT_STORY_DOCUMENT_TARGET_URL,
} from "./document-story-assets";
import { ContentEditorHtmlEditorPane } from "./html-editor-pane";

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
