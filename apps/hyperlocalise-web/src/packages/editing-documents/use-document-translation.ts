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
import type { Editor, JSONContent } from "@tiptap/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import type { DocumentAssistantServices } from "./document-assistant.types";
import { documentBlocksFromJson } from "./document-blocks";
import { serializeDocumentBlock } from "./document-syntax";
import { addDocumentSuggestions } from "./document-suggestions";
import {
  buildDocumentBlockSuggestion,
  locateTargetBlock,
  type DocumentTranslationTask,
} from "./document-translation-plan";
import { documentEditorMessages as messages } from "./document-editor.messages";

const TRANSLATE_CONCURRENCY = 4;

export type DocumentTranslationProgress = { done: number; total: number };

type MarkdownSerializer = { serialize: (doc: JSONContent) => string };

/** Drafts blocks in parallel and lands each result as a pending suggestion. */
export function useDocumentTranslation({
  editor,
  sourceDoc,
  sourceManager,
  services,
}: {
  editor: Editor | null;
  sourceDoc: JSONContent | null;
  sourceManager: MarkdownSerializer | null;
  services: DocumentAssistantServices | null;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { show: showFailure, clear: clearFailure } = failure;
  const [progress, setProgress] = useState<DocumentTranslationProgress | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const start = useCallback(
    async (tasks: DocumentTranslationTask[], instructions?: string) => {
      if (!editor || !sourceDoc || !sourceManager || !services || tasks.length === 0) return;
      controllerRef.current?.abort();
      clearFailure();
      const controller = new AbortController();
      controllerRef.current = controller;
      const sourceBlocks = documentBlocksFromJson(sourceDoc);
      const sourceContent = sourceDoc.content ?? [];
      let done = 0;
      let failed = 0;
      let refusal: string | null = null;
      setProgress({ done, total: tasks.length });

      await mapWithConcurrency(tasks, TRANSLATE_CONCURRENCY, async (task) => {
        if (controller.signal.aborted || editor.isDestroyed) return;
        try {
          const markdown = editor.markdown;
          const sourceBlock = sourceContent[task.sourceIndex];
          if (!markdown || !sourceBlock) return;
          const targetIndex = locateTargetBlock(sourceBlocks, editor.state.doc, task.sourceIndex);
          const requestOriginalText =
            targetIndex === null
              ? ""
              : editor.state.doc
                  .child(targetIndex)
                  .textBetween(0, editor.state.doc.child(targetIndex).content.size, "\n", "\n");
          const result = await services.translateBlock({
            sourceMarkdown: serializeDocumentBlock(sourceManager, sourceBlock),
            targetMarkdown:
              targetIndex === null
                ? ""
                : serializeDocumentBlock(markdown, editor.state.doc.child(targetIndex).toJSON()),
            instructions,
          });
          if (controller.signal.aborted || editor.isDestroyed) return;
          const suggestion = buildDocumentBlockSuggestion({
            id: crypto.randomUUID(),
            doc: editor.state.doc,
            sourceBlocks,
            sourceIndex: task.sourceIndex,
            replacement: markdown.parse(result.suggestion).content ?? [],
            expectedOriginalText: requestOriginalText,
          });
          if (suggestion) addDocumentSuggestions(editor, [suggestion]);
        } catch (error) {
          failed += 1;
          refusal ??= services.getErrorMessage?.(error) ?? null;
        } finally {
          done += 1;
          if (!controller.signal.aborted) setProgress({ done, total: tasks.length });
        }
      });

      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setProgress(null);
      }
      if (failed > 0 && !controller.signal.aborted) {
        showFailure(intl.formatMessage(messages.translateFailed, { count: failed }), refusal);
      }
    },
    [clearFailure, editor, intl, services, showFailure, sourceDoc, sourceManager],
  );

  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setProgress(null);
  }, []);

  return { failure: failure.notice, progress, start, stop };
}
