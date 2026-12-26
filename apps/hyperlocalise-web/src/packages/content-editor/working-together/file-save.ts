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
import type { SentBytes } from "@/components/ui/upload-dropzone";

/** What the person had in front of them when they edited a file, sent with its save. */
export type ContentEditorFileSaveOptions = {
  /** Address of the translated file the person started from. `null` when there was none. */
  shownSrc?: string | null;
  /** Text of a document before this edit: what differs from it is the person's own change. */
  baseContent?: string;
  /** Text of the document as it was loaded, before the editor wrote it in its own way. */
  openedContent?: string;
  /** The person saw that someone else changed the same text, and chose their own. */
  keepMine?: boolean;
  /** Called as the bytes of the file leave the browser. */
  onSent?: SentBytes;
  /** Called with each string of the file just before the save writes it. */
  onStringSave?: (externalStringId: string, text: string) => void;
};

export type ContentEditorFileSaveResult = {
  /** Address of the file this save stored. */
  targetAssetUrl?: string | null;
  /** Some paragraphs were not saved, so the next save must still count them as edited. */
  hasUnsavedParagraphs?: boolean;
};

export type ContentEditorSaveFile = (
  file: File,
  options?: ContentEditorFileSaveOptions,
) => void | Promise<void | ContentEditorFileSaveResult>;

/** What someone else saved while the person was editing the same file. */
export type ContentEditorStaleFile = {
  /** Address of their file, or `null` when it is gone. */
  theirsSrc: string | null;
  /** Set for a document saved paragraph by paragraph: how many of the person's were refused. */
  paragraphCount?: number;
};

/** A file save the server refused because someone changed the file after the person opened it. */
export class ContentEditorStaleFileError extends Error {
  override readonly name = "ContentEditorStaleFileError";

  constructor(
    message: string,
    readonly staleFile: ContentEditorStaleFile,
  ) {
    super(message);
  }
}

/**
 * The stored file behind an asset address: empty when no file was shown, and `undefined` for an
 * address that is not a stored file, such as a document written from its strings.
 */
export function storedFileIdFromAssetSrc(src: string | null | undefined): string | undefined {
  if (src === undefined) return undefined;
  if (src === null) return "";
  const id = /\/projects\/[^/?#]+\/assets\/([^/?#]+)/.exec(src)?.[1];
  return id === undefined ? undefined : decodeURIComponent(id);
}
