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
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FormattedMessage, useIntl } from "react-intl";

import {
  emptyOfficeSnapshot,
  exportOfficeSnapshotToFile,
  loadOfficeSnapshotFromUrl,
  type ContentEditorOfficeKind,
  type ContentEditorOfficeSnapshot,
} from "@/components/content-editor/file-view/content-editor-office-convert";
import { ContentEditorStaleFileNotice } from "@/components/content-editor/conflicts/content-editor-stale-file-notice";
import {
  ContentEditorStaleFileError,
  type ContentEditorSaveFile,
  type ContentEditorStaleFile,
} from "@/components/content-editor/shared/content-editor-file-save";
import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { ContentEditorOfficeFilePreview } from "@/components/content-editor/file-view/content-editor-office-file-preview";
import { isCatStoryOfficeAssetUrl } from "@/components/content-editor/file-view/content-editor-office-story-assets";
import {
  isCatOfficeKind,
  mountCatUniverHost,
  type ContentEditorUniverHostHandle,
} from "@/components/content-editor/file-view/content-editor-univer-host";
import { useReportPresenceEdited } from "@/components/content-editor/presence/content-editor-presence-edited";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";

export function ContentEditorOfficeFileViewerPane({
  kind,
  role,
  src: latestSrc = null,
  seedSrc,
  filename,
  isLoading,
  canEdit = true,
  isBusy = false,
  onSave,
  staleFile = null,
  onStaleFileResolved,
  saveActionsContainer,
}: {
  kind: ContentEditorOfficeKind;
  role: "source" | "target";
  src?: string | null;
  /** Source file an editable target starts from when no translated file exists. */
  seedSrc?: string | null;
  filename: string;
  isLoading?: boolean;
  canEdit?: boolean;
  isBusy?: boolean;
  onSave?: ContentEditorSaveFile;
  /** Someone else saved the file first, so the last save was refused. */
  staleFile?: ContentEditorStaleFile | null;
  /** The person took the other version, so there is nothing left to choose. */
  onStaleFileResolved?: () => void;
  /** Element outside the pane that hosts the Save button, such as the File view header. */
  saveActionsContainer?: HTMLElement | null;
}) {
  const intl = useIntl();
  const containerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<ContentEditorUniverHostHandle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isMounting, setIsMounting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isEdited, setIsEdited] = useState(false);
  useReportPresenceEdited(isEdited);
  const [previewSnapshot, setPreviewSnapshot] = useState<ContentEditorOfficeSnapshot | null>(null);
  // Someone else's newer file must not replace unsaved edits, so it waits until there are none.
  const [shown, setShown] = useState({ latest: latestSrc, src: latestSrc });
  if (latestSrc !== shown.latest) {
    setShown({ latest: latestSrc, src: isEdited ? shown.src : latestSrc });
  }
  const { src } = shown;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const showFile = (nextSrc: string | null) => {
    setShown((current) => ({ ...current, src: nextSrc }));
    setIsEdited(false);
  };
  const readOnly = role === "source" || !canEdit;
  const loadSrc = src ?? (readOnly ? null : seedSrc);
  const useStoryPreview = isCatStoryOfficeAssetUrl(loadSrc);

  const emptyLabel =
    role === "source"
      ? intl.formatMessage(contentEditorFileViewMessages.sourceEmpty)
      : intl.formatMessage(contentEditorFileViewMessages.targetEmpty);

  useEffect(() => {
    const abortController = new AbortController();
    const { signal } = abortController;

    async function mountEditor(snapshot: ContentEditorOfficeSnapshot) {
      const container = containerRef.current;
      if (!container) {
        return;
      }
      const host = await mountCatUniverHost({
        container,
        snapshot,
        readOnly,
        signal,
        onEdit: readOnly ? undefined : () => setIsEdited(true),
      });
      if (signal.aborted) {
        host.dispose();
        return;
      }
      hostRef.current = host;
    }

    async function run() {
      setPreviewSnapshot(null);
      setIsEdited(false);

      if (isLoading) {
        setIsMounting(false);
        setError(null);
        return;
      }

      if (!loadSrc) {
        if (readOnly) {
          setIsMounting(false);
          setError(null);
          return;
        }

        setIsMounting(true);
        setError(null);
        try {
          const snapshot = emptyOfficeSnapshot(kind, filename);
          if (signal.aborted) {
            return;
          }
          await mountEditor(snapshot);
        } catch (mountError) {
          if (signal.aborted) {
            return;
          }
          setError(mountError instanceof Error ? mountError.message : String(mountError));
        } finally {
          if (!signal.aborted) {
            setIsMounting(false);
          }
        }
        return;
      }

      setIsMounting(true);
      setError(null);
      try {
        const snapshot = await loadOfficeSnapshotFromUrl({
          kind,
          src: loadSrc,
          filename,
        });
        if (signal.aborted) {
          return;
        }
        if (useStoryPreview) {
          setPreviewSnapshot(snapshot);
          return;
        }
        await mountEditor(snapshot);
      } catch (mountError) {
        if (signal.aborted) {
          return;
        }
        setError(mountError instanceof Error ? mountError.message : String(mountError));
      } finally {
        if (!signal.aborted) {
          setIsMounting(false);
        }
      }
    }

    void run();

    return () => {
      abortController.abort();
      hostRef.current?.dispose();
      hostRef.current = null;
    };
  }, [filename, isLoading, kind, loadSrc, readOnly, useStoryPreview]);

  async function handleSave(options?: { keepMine: boolean }) {
    if (!onSave) {
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const snapshot =
        useStoryPreview && previewSnapshot ? previewSnapshot : hostRef.current?.getSnapshot();
      if (!snapshot) {
        return;
      }
      const file = await exportOfficeSnapshotToFile({ snapshot, filename });
      const keepMine = options?.keepMine && staleFile;
      const result = await onSave(file, {
        shownSrc: keepMine ? staleFile.theirsSrc : src,
        ...(keepMine ? { keepMine: true } : {}),
      });
      showFile(result?.targetAssetUrl ?? shownRef.current.latest);
    } catch (saveError) {
      if (saveError instanceof ContentEditorStaleFileError) {
        // The notice says why.
        return;
      }
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setIsSaving(false);
    }
  }

  if (!isCatOfficeKind(kind)) {
    return null;
  }

  const saveButton =
    role === "target" && onSave ? (
      <Button
        type="button"
        variant="outline"
        size="xs"
        pending={isSaving}
        disabled={
          !canEdit ||
          isBusy ||
          isMounting ||
          Boolean(isLoading) ||
          (useStoryPreview && !previewSnapshot)
        }
        onClick={() => void handleSave()}
      >
        <FloppyDiskIcon className="size-3" aria-hidden data-icon="inline-start" />
        <FormattedMessage {...contentEditorFileViewMessages.saveEdits} />
      </Button>
    ) : null;

  return (
    <div className="flex h-full min-h-56 flex-col gap-2">
      {saveActionsContainer ? (
        createPortal(saveButton, saveActionsContainer)
      ) : saveButton ? (
        <Row spacing="0" alignX="end">
          {saveButton}
        </Row>
      ) : null}
      {staleFile && role === "target" ? (
        <ContentEditorStaleFileNotice
          staleFile={staleFile}
          onKeepMine={() => handleSave({ keepMine: true })}
          onTakeTheirs={() => {
            showFile(staleFile.theirsSrc);
            onStaleFileResolved?.();
          }}
        />
      ) : null}
      <div
        className={cn(
          "relative min-h-72 flex-1 overflow-hidden border border-border bg-background",
          !src && readOnly && role === "target" ? "border-dashed" : "",
        )}
      >
        {(isLoading || isMounting) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/70 text-sm text-muted-foreground">
            <Spinner size="lg" />
          </div>
        )}
        {!src && !isLoading && readOnly ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center px-6 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </div>
        ) : null}
        {error ? (
          <div className="absolute inset-x-0 bottom-2 z-10 px-3 text-center text-xs text-destructive">
            {error}
          </div>
        ) : null}
        {useStoryPreview && previewSnapshot ? (
          <ContentEditorOfficeFilePreview
            snapshot={previewSnapshot}
            className="absolute inset-0 overflow-y-auto"
          />
        ) : (
          // Univer sizes itself to its container, so the container fills the pane.
          <div ref={containerRef} className="absolute inset-0" />
        )}
      </div>
    </div>
  );
}
