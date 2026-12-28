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
import type { ContentEditorOfficeKind } from "./office-mime";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FormattedMessage, useIntl } from "react-intl";

import {
  emptyOfficeSnapshot,
  exportOfficeSnapshotToFile,
  loadOfficeSnapshotFromUrl,
  type ContentEditorOfficeSnapshot,
} from "@/packages/content-editor/editing-office-files/converting/office-convert";
import { ContentEditorStaleFileNotice } from "@/packages/content-editor/working-together/stale-file-notice";
import {
  ContentEditorStaleFileError,
  type ContentEditorSaveFile,
  type ContentEditorStaleFile,
} from "@/packages/content-editor/working-together/file-save";
import { showingFilesMessages } from "@/packages/content-editor/showing-files/showing-files.messages";
import { OfficeFilePages } from "./office-file-pages";
import { officeFilesMessages } from "./office-files.messages";
import { ContentEditorOfficeFilePreview } from "@/packages/content-editor/editing-office-files/converting/office-file-preview";
import { isCatStoryOfficeAssetUrl } from "./office-story-assets";
import {
  isCatOfficeKind,
  mountCatUniverHost,
  type ContentEditorUniverHostHandle,
} from "@/packages/content-editor/editing-office-files/converting/univer-host";
import { useReportPresenceEdited } from "@/packages/content-editor/working-together/presence-edited";
import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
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
  const [error, setError] = useState<
    { action: "open" } | { action: "save"; reason: string } | null
  >(null);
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
  // A file nobody edits here is drawn as its pages. The editor below leaves out what it can't
  // edit, such as pictures and headers.
  const pagesSrc = readOnly && !isLoading ? loadSrc : null;
  const useStoryPreview = !readOnly && isCatStoryOfficeAssetUrl(loadSrc);

  const emptyLabel =
    role === "source"
      ? intl.formatMessage(showingFilesMessages.sourceEmpty)
      : intl.formatMessage(showingFilesMessages.targetEmpty);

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

      if (isLoading || pagesSrc) {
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
        } catch {
          if (signal.aborted) {
            return;
          }
          setError({ action: "open" });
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
      } catch {
        if (signal.aborted) {
          return;
        }
        setError({ action: "open" });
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
  }, [filename, isLoading, kind, loadSrc, pagesSrc, readOnly, useStoryPreview]);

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
      setError({
        action: "save",
        reason: saveError instanceof Error ? saveError.message : "",
      });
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
        <FormattedMessage {...officeFilesMessages.saveEdits} />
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
          <div className="absolute inset-x-3 top-3 z-20">
            <FailureNotice
              title={intl.formatMessage(
                error.action === "save"
                  ? officeFilesMessages.saveFailed
                  : officeFilesMessages.pagesFailed,
              )}
              reason={
                error.action === "save"
                  ? error.reason
                  : intl.formatMessage(officeFilesMessages.openFailedReason)
              }
              onDismiss={() => setError(null)}
            />
          </div>
        ) : null}
        {pagesSrc ? (
          <OfficeFilePages kind={kind} src={pagesSrc} emptyLabel={emptyLabel} />
        ) : useStoryPreview && previewSnapshot ? (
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
