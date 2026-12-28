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

import { screen, waitFor } from "@testing-library/react";
import userEvent, { PointerEventsCheckLevel } from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  insertMarkdownEditorImageViaSourceDialog,
  promptMarkdownEditorImageSource,
} from "./image-source-dialog";

const intl = createIntl({ locale: "en", messages: {} });

describe("promptMarkdownEditorImageSource", () => {
  it("resolves the file that is uploaded", async () => {
    // The input is hidden, and the button in the drop area opens it.
    const user = userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never });
    const resultPromise = promptMarkdownEditorImageSource(intl, { allowUpload: true });
    const file = new File(["example"], "chart.png", { type: "image/png" });

    const dialog = await screen.findByRole("dialog", { name: "Insert image" });
    await user.upload(dialog.querySelector<HTMLInputElement>("input[type=file]")!, file);

    await expect(resultPromise).resolves.toEqual({ kind: "upload", file });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("resolves a valid link", async () => {
    const user = userEvent.setup();
    const resultPromise = promptMarkdownEditorImageSource(intl, { allowUpload: true });

    await user.type(
      await screen.findByRole("textbox", { name: "Enter image URL" }),
      "https://cdn.example/a.png",
    );
    await user.click(screen.getByRole("button", { name: "Insert" }));

    await expect(resultPromise).resolves.toEqual({
      kind: "url",
      src: "https://cdn.example/a.png",
    });
  });

  it("asks for a link alone when upload is disabled", async () => {
    const user = userEvent.setup();
    const resultPromise = promptMarkdownEditorImageSource(intl, { allowUpload: false });

    expect(await screen.findByRole("textbox", { name: "Enter image URL" })).toBeInTheDocument();
    expect(screen.queryByText("Drop an image to upload")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(resultPromise).resolves.toBeNull();
  });

  it("says when the link is wrong", async () => {
    const user = userEvent.setup();
    const resultPromise = promptMarkdownEditorImageSource(intl, { allowUpload: false });

    const input = await screen.findByRole("textbox", { name: "Enter image URL" });
    await user.type(input, "javascript:alert(1)");
    await user.click(screen.getByRole("button", { name: "Insert" }));
    expect(
      screen.getByText("Enter a link to an image that starts with https://."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    await expect(resultPromise).resolves.toBeNull();
  });
});

describe("insertMarkdownEditorImageViaSourceDialog", () => {
  it("inserts at the remapped anchor when the doc changes while the dialog is open", async () => {
    const user = userEvent.setup();
    const editor = new Editor({
      extensions: [StarterKit, Image.configure({ inline: false, allowBase64: false }), Markdown],
      content: "First paragraph\n\nSecond paragraph",
      contentType: "markdown",
    });

    let secondParagraphPos: number | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (
        secondParagraphPos === null &&
        node.type.name === "paragraph" &&
        node.textContent === "Second paragraph"
      ) {
        secondParagraphPos = pos + 1;
      }
    });
    expect(secondParagraphPos).not.toBeNull();

    const insertPromise = insertMarkdownEditorImageViaSourceDialog(editor, intl, {
      allowUpload: false,
      pos: secondParagraphPos!,
    });

    const input = await screen.findByRole("textbox", { name: "Enter image URL" });
    editor.view.dispatch(editor.state.tr.insertText("PREFIX ", 1));
    editor.commands.setTextSelection(1);

    await user.clear(input);
    await user.type(input, "https://cdn.example/a.png");
    await user.click(screen.getByRole("button", { name: "Insert" }));

    await expect(insertPromise).resolves.toBe(true);

    const markdown = editor.getMarkdown();
    expect(markdown).toContain("PREFIX");
    expect(markdown.indexOf("First paragraph")).toBeLessThan(markdown.indexOf("![]("));
    expect(markdown.indexOf("![](")).toBeLessThan(markdown.indexOf("Second paragraph"));
    expect(markdown).toContain("https://cdn.example/a.png");

    editor.destroy();
  });
});
