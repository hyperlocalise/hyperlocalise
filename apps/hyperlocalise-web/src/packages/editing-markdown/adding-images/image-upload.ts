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
import type { Editor } from "@tiptap/core";

import type { MarkdownImages } from "../markdown-editor.types";

export type MarkdownEditorUploadImageFiles = (
  editor: Editor,
  files: File[],
  options?: { pos?: number },
) => Promise<boolean>;

export const MARKDOWN_EDITOR_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";
export const MARKDOWN_EDITOR_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const ALLOWED_IMAGE_CONTENT_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export function isAllowedMarkdownEditorImageFile(file: File) {
  if (ALLOWED_IMAGE_CONTENT_TYPES.has(file.type)) {
    return true;
  }
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp")
  );
}

export function isValidMarkdownEditorImageSrc(src: string) {
  const trimmed = src.trim();
  if (!trimmed) {
    return false;
  }
  // An address in the app itself, which is what an upload usually returns.
  if (trimmed.startsWith("/") && !/^\/[/\\]/.test(trimmed)) {
    return true;
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function clampMarkdownEditorInsertPos(editor: Editor, pos: number) {
  const max = editor.state.doc.content.size;
  return Math.max(0, Math.min(pos, max));
}

export type MarkdownEditorMappedPosTracker = {
  getPos: () => number;
  setPos: (pos: number) => void;
  stop: () => void;
};

/**
 * Keeps a document position valid across concurrent edits by remapping it
 * through ProseMirror transaction mappings until `stop()` is called.
 */
export function createMarkdownEditorMappedPosTracker(
  editor: Editor,
  initialPos: number,
): MarkdownEditorMappedPosTracker {
  let pos = clampMarkdownEditorInsertPos(editor, initialPos);
  const onTransaction = ({
    transaction,
  }: {
    transaction: { docChanged: boolean; mapping: { map: (position: number) => number } };
  }) => {
    if (!transaction.docChanged) {
      return;
    }
    pos = clampMarkdownEditorInsertPos(editor, transaction.mapping.map(pos));
  };
  editor.on("transaction", onTransaction);
  return {
    getPos: () => clampMarkdownEditorInsertPos(editor, pos),
    setPos: (nextPos: number) => {
      pos = clampMarkdownEditorInsertPos(editor, nextPos);
    },
    stop: () => {
      editor.off("transaction", onTransaction);
    },
  };
}

export function insertMarkdownEditorImage(
  editor: Editor,
  input: { src: string; alt?: string | null; pos?: number },
): number | false {
  const src = input.src.trim();
  if (!isValidMarkdownEditorImageSrc(src)) {
    return false;
  }
  const attrs = {
    src,
    alt: input.alt?.trim() || undefined,
  };
  if (typeof input.pos === "number") {
    editor.commands.setTextSelection(clampMarkdownEditorInsertPos(editor, input.pos));
  }
  const inserted = editor.commands.setImage(attrs);
  if (!inserted) {
    return false;
  }
  // Capture the post-insert caret before focus(), which may restore a live click/caret.
  const nextPos = editor.state.selection.from;
  editor.commands.focus();
  return nextPos;
}

export async function uploadMarkdownEditorImage(file: File, images: MarkdownImages) {
  if (!isAllowedMarkdownEditorImageFile(file)) {
    throw new Error("unsupported_image_type");
  }
  if (file.size > MARKDOWN_EDITOR_IMAGE_MAX_BYTES) {
    throw new Error("image_too_large");
  }
  return images.upload(file);
}

export function pickMarkdownEditorImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = MARKDOWN_EDITOR_IMAGE_ACCEPT;
    let settled = false;
    const finish = (file: File | null) => {
      if (settled) {
        return;
      }
      settled = true;
      window.removeEventListener("focus", onWindowFocus);
      resolve(file);
    };
    const onWindowFocus = () => {
      // Most browsers do not fire `cancel` when the picker is dismissed.
      window.setTimeout(() => {
        finish(input.files?.[0] ?? null);
      }, 300);
    };
    input.onchange = () => {
      finish(input.files?.[0] ?? null);
    };
    input.oncancel = () => {
      finish(null);
    };
    window.addEventListener("focus", onWindowFocus, { once: true });
    input.click();
  });
}

export function collectImageFilesFromDataTransfer(dataTransfer: DataTransfer | null) {
  if (!dataTransfer) {
    return [];
  }
  return Array.from(dataTransfer.files).filter(isAllowedMarkdownEditorImageFile);
}
