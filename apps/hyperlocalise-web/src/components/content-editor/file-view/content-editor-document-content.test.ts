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
// @vitest-environment happy-dom
import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { INTERCOM_ARTICLE_BODY_MARKDOWN } from "@/lib/intercom/intercom-article-markdown.fixture";
import {
  createDocumentSchemaExtensions,
  isLossyDocumentRoundTrip,
  normalizeDocumentMarkdown,
  parseDocumentMarkdown,
  type DocumentEditorSyntax,
} from "@/packages/documents/editing-documents/document-syntax";

import { splitContentEditorDocument } from "@/packages/content-editor/editing-text-files/document-frontmatter";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function jsonText(node: JSONContent | undefined): string {
  if (!node) {
    return "";
  }
  if (typeof node.text === "string") {
    return node.text;
  }
  return (node.content ?? []).map(jsonText).join("");
}

function roundTrip(markdown: string, syntax: DocumentEditorSyntax) {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: createDocumentSchemaExtensions(syntax),
    content: markdown,
    contentType: "markdown",
  });
  return normalizeDocumentMarkdown(editor.getMarkdown());
}

describe("files in the document editor", () => {
  it("does not force code mode for a Markdown body after YAML frontmatter", () => {
    const { body } = splitContentEditorDocument(`---
title: "AI Translation Is Not Enough"
---

AI has made translation faster. But for global teams, faster translation does not always mean better localisation.

## Translation quality is no longer just a language problem

See [translation intelligence](/blog/what-is-translation-intelligence).
`);
    const normalized = roundTrip(body, "markdown");

    expect(body.startsWith("\n")).toBe(true);
    expect(isLossyDocumentRoundTrip("markdown", body, normalized)).toBe(false);
  });

  it("hides Intercom heading ids and keeps the real article body", () => {
    const doc = parseDocumentMarkdown(INTERCOM_ARTICLE_BODY_MARKDOWN, "markdown");
    const headings = (doc.content ?? [])
      .filter((node) => node.type === "heading")
      .map((node) => ({
        level: node.attrs?.level,
        id: node.attrs?.id,
        text: jsonText(node),
      }));

    expect(headings).toEqual([
      { level: 1, id: "h_61bff2dd7a", text: "Build a comprehensive knowledge base" },
      {
        level: 3,
        id: "h_bb4813e5c6",
        text: "To make your content easy to find, you need to:",
      },
      {
        level: 1,
        id: "h_8b76258d80",
        text: "Use Articles to power Fin AI Agent and Fin AI Copilot",
      },
    ]);
    expect(jsonText(doc)).toContain("To make your content easy to find, you need to:");
    expect(jsonText(doc)).not.toContain("{#h_");
    expect(jsonText(doc)).toContain("part of a live Help Center and in a collection.");
  });

  it("round-trips Intercom body_markdown for draft push", () => {
    const serialized = roundTrip(INTERCOM_ARTICLE_BODY_MARKDOWN, "markdown");
    expect(serialized).toContain("{#h_61bff2dd7a}");
    expect(serialized).toContain("{#h_bb4813e5c6}");
    expect(serialized).toContain("{#h_8b76258d80}");
    expect(serialized).toContain(':::callout backgroundColor="#feedaf80" borderColor="#fbc91633"');
    expect(serialized).toContain(
      "[collection.](https://www.intercom.com/help/en/articles/56647-create-collections-in-your-help-center)",
    );
    expect(serialized).toContain("To make your content easy to find, you need to:");
    expect(serialized).not.toContain("[!NOTE]");
  });
});
