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
import { useCallback, useRef } from "react";
import { useIntl } from "react-intl";

import {
  failureReason,
  useContentEditorFailures,
} from "@/components/content-editor/failures/content-editor-failures";
import { contentEditorConflictNoticeMessages } from "@/components/content-editor/conflicts/content-editor-conflict-notice.messages";
import {
  ContentEditorStaleFileError,
  type ContentEditorSaveFile,
  type ContentEditorStaleFile,
} from "@/components/content-editor/shared/content-editor-file-save";
import type { DocumentDraftBase } from "@/packages/documents/editing-documents/document-autosave";

/**
 * Saves a document with the version the person started from, so the server can refuse a save over
 * someone else's newer one.
 */
export function useContentEditorDocumentSave({
  onSave,
  staleFile,
}: {
  onSave?: ContentEditorSaveFile;
  staleFile?: ContentEditorStaleFile | null;
}) {
  const intl = useIntl();
  const failures = useContentEditorFailures();
  const baseRef = useRef<{ content: string | null; opened: string; src: string | null }>({
    content: null,
    opened: "",
    src: null,
  });
  const keepMineRef = useRef(false);
  const staleFileRef = useRef(staleFile);
  staleFileRef.current = staleFile;

  /** Call when the pane shows another version. A restored draft brings its own base. */
  const setOpened = useCallback(
    (opened: { text: string; src: string | null }, draftBase?: DocumentDraftBase) => {
      baseRef.current = draftBase ?? { content: null, opened: opened.text, src: opened.src };
    },
    [],
  );

  const draftBase = useCallback((saved: string): DocumentDraftBase => {
    const { content, opened, src } = baseRef.current;
    return { content: content ?? saved, opened, src };
  }, []);

  const save = useCallback(
    async (file: File, saved: string) => {
      const base = draftBase(saved);
      const stale = staleFileRef.current;
      const keepMine = keepMineRef.current && Boolean(stale);
      const options = {
        // Paragraphs are compared by text. A whole file is kept over the version the person saw.
        shownSrc: keepMine && stale?.paragraphCount === undefined ? stale?.theirsSrc : base.src,
        baseContent: base.content,
        openedContent: base.opened,
        ...(keepMine ? { keepMine } : {}),
      };
      let result: Awaited<ReturnType<ContentEditorSaveFile>>;
      try {
        result = await onSave?.(file, options);
      } catch (error) {
        if (keepMine && !(error instanceof ContentEditorStaleFileError)) {
          // The notice is in the place of the save status, so say it above the file.
          failures.showOnPage({
            title: intl.formatMessage(contentEditorConflictNoticeMessages.keepFailed),
            reason: failureReason(error),
          });
        }
        throw error;
      }
      baseRef.current = {
        content: result?.hasUnsavedParagraphs ? base.content : null,
        opened: base.opened,
        src: result?.targetAssetUrl ?? base.src,
      };
    },
    [draftBase, failures, intl, onSave],
  );

  /** Runs `saveNow` as the person's answer to the notice. */
  const keepMine = useCallback(async (saveNow: () => Promise<void>) => {
    keepMineRef.current = true;
    try {
      await saveNow();
    } finally {
      keepMineRef.current = false;
    }
  }, []);

  return { draftBase, keepMine, save, setOpened };
}
