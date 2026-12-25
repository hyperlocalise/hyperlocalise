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
import { CodeIcon, TextTIcon } from "@phosphor-icons/react";
import { Text } from "@/components/ui/typography";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { FileViewPaneState } from "@/components/content-editor/file-view/content-editor-file-view-layout";
import { ContentEditorStaleFileNotice } from "@/components/content-editor/conflicts/content-editor-stale-file-notice";
import type {
  ContentEditorSaveFile,
  ContentEditorStaleFile,
} from "@/components/content-editor/shared/content-editor-file-save";
import { useContentEditorDocumentSave } from "@/components/content-editor/file-view/use-content-editor-document-save";
import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import {
  readPreviewBlockClick,
  type PreviewBlockClick,
} from "@/components/content-editor/file-view/content-editor-preview-segment-link";
import {
  ContentEditorPresenceBlocks,
  type PresenceBlocksDocument,
} from "@/components/content-editor/presence/content-editor-presence-blocks";
import { useReportPresenceEdited } from "@/components/content-editor/presence/content-editor-presence-edited";
import { hubspotEmailPreviewSrcDoc } from "@/components/content-editor/file-view/content-editor-hubspot-email-preview";
import {
  isFullHtmlDocument,
  serializeDesignModeDocument,
} from "@/components/content-editor/file-view/content-editor-html-design-mode";
import {
  forgetDocumentAutosaveDraft,
  peekDocumentAutosaveDraft,
  settleDocumentAutosave,
  useDocumentAutosave,
} from "@/packages/documents/editing-documents/document-autosave";
import { DocumentSaveStatus } from "@/packages/documents/editing-documents/document-save-status";
import { contentEditorDocumentPaneMessages as paneMessages } from "@/components/content-editor/file-view/content-editor-document-pane.messages";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

export const CONTENT_EDITOR_HTML_FILE_UPLOAD_ACCEPT = ".html,.htm";

type LoadedDocument = { status: "missing" } | { status: "ok"; text: string } | { status: "error" };

async function loadDocumentText(src: string | null | undefined): Promise<LoadedDocument> {
  if (!src) {
    return { status: "missing" };
  }
  try {
    const response = await fetch(src);
    if (!response.ok) {
      return { status: "error" };
    }
    return { status: "ok", text: await response.text() };
  } catch {
    return { status: "error" };
  }
}

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; sourceText: string };

export type HtmlPreviewFrameHandle = {
  flush: () => string | null;
};

export function ContentEditorHtmlEditorPane({
  documentKey,
  sourceSrc,
  targetSrc,
  filename,
  sourceLocale,
  targetLocale,
  isLoading = false,
  canEdit = true,
  splitView = false,
  onSave,
  staleFile = null,
  onStaleFileResolved,
  saveActionsContainer,
  onReviewBlockedChange,
  onBlockClick,
  presence,
}: {
  documentKey: string;
  sourceSrc: string | null;
  targetSrc: string | null;
  filename: string;
  sourceLocale: string;
  targetLocale: string;
  isLoading?: boolean;
  canEdit?: boolean;
  splitView?: boolean;
  onSave?: ContentEditorSaveFile;
  /** Someone else saved the file first, so the last save was refused. */
  staleFile?: ContentEditorStaleFile | null;
  /** The person took the other version, so there is nothing left to choose. */
  onStaleFileResolved?: () => void;
  saveActionsContainer?: HTMLElement | null;
  onReviewBlockedChange?: (blocked: boolean) => void;
  /** Called with the block of the translated document the reader clicked. */
  onBlockClick?: (click: PreviewBlockClick) => void;
  /** Marks where other people are. Only for a document written from its strings. */
  presence?: PresenceBlocksDocument;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const editable = canEdit && Boolean(onSave);
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [body, setBody] = useState("");
  const [baseline, setBaseline] = useState<string | null>(null);
  const [codeMode, setCodeMode] = useState(false);
  const [restoreSaveError, setRestoreSaveError] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const targetPreviewRef = useRef<HtmlPreviewFrameHandle>(null);
  const targetSrcRef = useRef(targetSrc);
  /** Bumped to load the document again, from `theirsSrcRef`. */
  const [reloads, setReloads] = useState(0);
  const theirsSrcRef = useRef<string | null>(null);
  const documentSave = useContentEditorDocumentSave({ onSave, staleFile });
  const { save: saveDocument, setOpened } = documentSave;
  const saveNowRef = useRef(async () => {});
  const openedKeyRef = useRef<string | null>(null);
  const readyRef = useRef(false);
  const bodyRef = useRef(body);
  const baselineRef = useRef(baseline);
  const hasUnsavedChangesRef = useRef(false);
  const sentSnapshotsRef = useRef(new Set<string>());
  targetSrcRef.current = targetSrc;
  bodyRef.current = body;
  baselineRef.current = baseline;

  useEffect(() => {
    if (isLoading) return;
    let cancelled = false;
    void (async () => {
      if (openedKeyRef.current !== null && openedKeyRef.current !== documentKey) {
        await saveNowRef.current();
      }
      if (cancelled) return;
      openedKeyRef.current = documentKey;
      readyRef.current = false;
      sentSnapshotsRef.current.clear();
      setLoad({ status: "loading" });
      setBaseline(null);
      setRestoreSaveError(false);
      await settleDocumentAutosave(documentKey);
      if (cancelled) return;
      const shownSrc = theirsSrcRef.current ?? targetSrcRef.current;
      theirsSrcRef.current = null;
      const [source, target] = await Promise.all([
        loadDocumentText(sourceSrc),
        loadDocumentText(shownSrc),
      ]);
      if (cancelled) return;
      if (source.status !== "ok" || !source.text) {
        setLoad({
          status: "error",
          message: intl.formatMessage(contentEditorFileViewMessages.sourceEmpty),
        });
        return;
      }
      if (target.status === "error") {
        setLoad({
          status: "error",
          message: intl.formatMessage(contentEditorFileViewMessages.documentLoadFailed),
        });
        return;
      }
      const serverText = target.status === "ok" ? target.text : source.text;
      const draft = peekDocumentAutosaveDraft(documentKey);
      setOpened(
        { text: target.status === "ok" ? target.text : source.text, src: shownSrc },
        draft?.base,
      );
      if (draft) {
        setBody(draft.value);
        setBaseline(serverText);
        setRestoreSaveError(draft.failed);
      } else {
        setBody(serverText);
        setBaseline(serverText);
      }
      readyRef.current = true;
      setLoad({ status: "ready", sourceText: source.text });
    })();
    return () => {
      cancelled = true;
    };
    // Own-save URL bumps are handled below so generate/upload still reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentKey, isLoading, reloads, sourceSrc]);

  useEffect(() => {
    if (isLoading || !readyRef.current) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const target = await loadDocumentText(targetSrc);
      if (cancelled || target.status !== "ok") {
        return;
      }
      if (
        target.text === bodyRef.current ||
        target.text === baselineRef.current ||
        sentSnapshotsRef.current.has(target.text)
      ) {
        sentSnapshotsRef.current.delete(target.text);
        setOpened({ text: target.text, src: targetSrc });
        setBaseline(target.text);
        return;
      }
      if (hasUnsavedChangesRef.current) {
        // Someone else's version. Unsaved edits stay, and saving them asks which one to keep.
        return;
      }
      setOpened({ text: target.text, src: targetSrc });
      setBody(target.text);
      setBaseline(target.text);
    })();
    return () => {
      cancelled = true;
    };
  }, [targetSrc, isLoading, setOpened]);

  const save = useCallback(
    async (text: string, saved: string) => {
      sentSnapshotsRef.current.add(text);
      try {
        await saveDocument(new File([text], filename, { type: "text/html" }), saved);
      } catch (error) {
        sentSnapshotsRef.current.delete(text);
        throw error;
      }
    },
    [filename, saveDocument],
  );
  const autosave = useDocumentAutosave({
    id: documentKey,
    value: body,
    baseline,
    save,
    enabled: editable,
    restoreError: restoreSaveError,
    draftBase: documentSave.draftBase,
    onAbandonedSaveError: () => {
      toast.error(intl.formatMessage(paneMessages.saveAbandoned));
    },
  });
  saveNowRef.current = autosave.saveNow;
  hasUnsavedChangesRef.current = autosave.hasUnsavedChanges;
  // With no unsaved edits left there is nothing to choose between.
  const asksWhichVersion = staleFile !== null && autosave.hasUnsavedChanges;
  const takeTheirs = () => {
    forgetDocumentAutosaveDraft(documentKey);
    theirsSrcRef.current = staleFile?.theirsSrc ?? null;
    setReloads((count) => count + 1);
    onStaleFileResolved?.();
  };
  useReportPresenceEdited(editable && baseline !== null && body !== baseline);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = isMac ? event.metaKey : event.ctrlKey;
      if (mod && event.key.toLowerCase() === "s" && !event.shiftKey) {
        event.preventDefault();
        void autosave.saveNow();
      }
    };
    root.addEventListener("keydown", onKeyDown);
    return () => root.removeEventListener("keydown", onKeyDown);
  });

  const toggleCodeMode = useCallback(() => {
    if (!codeMode) {
      const flushed = targetPreviewRef.current?.flush();
      if (flushed != null) {
        setBody(flushed);
      }
    }
    setCodeMode((open) => !open);
  }, [codeMode]);

  const reviewBlocked =
    load.status !== "ready" ||
    baseline === null ||
    autosave.hasUnsavedChanges ||
    autosave.status.kind === "saving" ||
    autosave.status.kind === "error";
  useEffect(() => {
    onReviewBlockedChange?.(reviewBlocked);
  }, [onReviewBlockedChange, reviewBlocked]);

  const saveStatus =
    !asksWhichVersion && editable && load.status === "ready" && baseline !== null ? (
      <DocumentSaveStatus status={autosave.status} onRetry={() => void autosave.retry()} />
    ) : null;

  if (isLoading || load.status === "loading") {
    return (
      <Box
        display="flex"
        flexSize="grow"
        alignY="center"
        alignX="center"
        paddingY="12u"
        textTone="subtle"
      >
        <Spinner size="lg" />
      </Box>
    );
  }
  if (load.status === "error") {
    return <FileViewPaneState>{load.message}</FileViewPaneState>;
  }

  return (
    <Box ref={rootRef} display="flex" minHeight="0" flexSize="grow">
      {saveActionsContainer && saveStatus ? createPortal(saveStatus, saveActionsContainer) : null}
      <div className="@container relative min-h-0 min-w-0 flex-1 overflow-y-auto bg-background scrollbar-gutter-stable">
        {asksWhichVersion ? (
          <ContentEditorStaleFileNotice
            staleFile={staleFile}
            onKeepMine={() => documentSave.keepMine(autosave.saveNow)}
            onTakeTheirs={takeTheirs}
          />
        ) : null}
        <div className="sticky top-0 z-20 flex items-center gap-1 border-b border-border-faint bg-background/90 px-4 py-1.5 backdrop-blur">
          {!saveActionsContainer ? saveStatus : null}
          <Row spacing="0.5u" pushToEnd alignY="center" width="auto">
            {editable ? (
              <Button size="xs" variant="ghost" aria-pressed={codeMode} onClick={toggleCodeMode}>
                {codeMode ? (
                  <TextTIcon data-icon="inline-start" />
                ) : (
                  <CodeIcon data-icon="inline-start" />
                )}
                {intl.formatMessage(codeMode ? paneMessages.viewDocument : paneMessages.viewCode)}
              </Button>
            ) : null}
          </Row>
        </div>

        <div
          className={cn(
            "mx-auto grid w-full items-stretch gap-8 px-2 pt-6 pb-10 sm:px-6",
            splitView && !codeMode
              ? "max-w-[100rem] @4xl:grid-cols-2 @4xl:gap-y-0 @4xl:[&>section]:row-span-2 @4xl:[&>section]:grid @4xl:[&>section]:grid-rows-subgrid"
              : "max-w-[60rem]",
          )}
        >
          {splitView && !codeMode ? (
            <HtmlPreviewFrame
              srcDoc={load.sourceText}
              toPreviewSrcDoc={hubspotEmailPreviewSrcDoc}
              label={intl.formatMessage(contentEditorFileViewMessages.sourceHeading, {
                locale: sourceLocale,
              })}
            />
          ) : null}
          {codeMode ? (
            <Textarea
              value={body}
              disabled={!editable}
              spellCheck={false}
              font="mono"
              minHeight="page"
              aria-label={intl.formatMessage(contentEditorFileViewMessages.targetHeading, {
                locale: targetLocale,
              })}
              onChange={(event) => setBody(event.currentTarget.value)}
            />
          ) : (
            <HtmlPreviewFrame
              ref={targetPreviewRef}
              srcDoc={body}
              toPreviewSrcDoc={hubspotEmailPreviewSrcDoc}
              editable={editable}
              loadedAsFullDocument={isFullHtmlDocument(body)}
              onHtmlChange={setBody}
              onSaveShortcut={() => void autosave.saveNow()}
              onBlockClick={onBlockClick}
              presence={presence}
              label={intl.formatMessage(contentEditorFileViewMessages.targetHeading, {
                locale: targetLocale,
              })}
            />
          )}
        </div>
      </div>
    </Box>
  );
}

const HtmlPreviewFrame = forwardRef<
  HtmlPreviewFrameHandle,
  {
    srcDoc: string;
    label: string;
    editable?: boolean;
    loadedAsFullDocument?: boolean;
    onHtmlChange?: (html: string) => void;
    onSaveShortcut?: () => void;
    onBlockClick?: (click: PreviewBlockClick) => void;
    presence?: PresenceBlocksDocument;
    /** Maps stored file bytes to display bytes (e.g. a preview-only canvas).
     * The stored value stays the source of truth; the frame compares display
     * strings so its own serialized output never triggers a reload. */
    toPreviewSrcDoc?: (html: string) => string;
  }
>(function HtmlPreviewFrame(
  {
    srcDoc,
    label,
    editable = false,
    loadedAsFullDocument = false,
    onHtmlChange,
    onSaveShortcut,
    onBlockClick,
    presence,
    toPreviewSrcDoc,
  },
  ref,
) {
  const displaySrcDoc = toPreviewSrcDoc?.(srcDoc) ?? srcDoc;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  /** Another one after each load. */
  const [frameBody, setFrameBody] = useState<HTMLElement | null>(null);
  const lastEmittedRef = useRef(displaySrcDoc);
  const paintSrcDocRef = useRef(displaySrcDoc);
  const loadedAsFullDocumentRef = useRef(loadedAsFullDocument);
  const onHtmlChangeRef = useRef(onHtmlChange);
  const onSaveShortcutRef = useRef(onSaveShortcut);
  const onBlockClickRef = useRef(onBlockClick);
  const skipSerializeOnLoadRef = useRef(true);
  const teardownRef = useRef<(() => void) | null>(null);

  loadedAsFullDocumentRef.current = loadedAsFullDocument;
  onHtmlChangeRef.current = onHtmlChange;
  onSaveShortcutRef.current = onSaveShortcut;
  onBlockClickRef.current = onBlockClick;

  const readSerializedHtml = useCallback(() => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) {
      return null;
    }
    return serializeDesignModeDocument(doc, loadedAsFullDocumentRef.current);
  }, []);

  const emitChange = useCallback(() => {
    const html = readSerializedHtml();
    if (html == null) {
      return;
    }
    lastEmittedRef.current = toPreviewSrcDoc?.(html) ?? html;
    onHtmlChangeRef.current?.(html);
  }, [readSerializedHtml, toPreviewSrcDoc]);

  useImperativeHandle(
    ref,
    () => ({
      flush: () => {
        const html = readSerializedHtml();
        if (html != null) {
          lastEmittedRef.current = toPreviewSrcDoc?.(html) ?? html;
        }
        return html;
      },
    }),
    [readSerializedHtml, toPreviewSrcDoc],
  );

  useEffect(() => {
    if (displaySrcDoc === lastEmittedRef.current) {
      return;
    }
    lastEmittedRef.current = displaySrcDoc;
    skipSerializeOnLoadRef.current = true;
    const iframe = iframeRef.current;
    if (iframe) {
      iframe.srcdoc = displaySrcDoc;
    }
  }, [displaySrcDoc]);

  const handleLoad = useCallback(() => {
    teardownRef.current?.();
    teardownRef.current = null;

    const doc = iframeRef.current?.contentDocument;
    if (!doc) {
      return;
    }
    setFrameBody(doc.body);

    const onClick = (event: MouseEvent) => {
      if (!editable && (event.target as Element | null)?.closest?.("a[href]")) {
        // A link would load its page into the preview.
        event.preventDefault();
      }
      const click = readPreviewBlockClick(event);
      if (click) {
        onBlockClickRef.current?.(click);
      }
    };
    doc.addEventListener("click", onClick);

    if (editable) {
      doc.designMode = "on";

      const onInput = () => {
        emitChange();
      };
      const onKeyDown = (event: KeyboardEvent) => {
        const mod = event.metaKey || event.ctrlKey;
        if (mod && event.key.toLowerCase() === "s" && !event.shiftKey) {
          event.preventDefault();
          emitChange();
          onSaveShortcutRef.current?.();
        }
      };

      doc.addEventListener("input", onInput);
      doc.addEventListener("keydown", onKeyDown);
      teardownRef.current = () => {
        doc.removeEventListener("click", onClick);
        doc.removeEventListener("input", onInput);
        doc.removeEventListener("keydown", onKeyDown);
        doc.designMode = "off";
      };
    } else {
      teardownRef.current = () => doc.removeEventListener("click", onClick);
    }

    if (skipSerializeOnLoadRef.current) {
      skipSerializeOnLoadRef.current = false;
      return;
    }
    emitChange();
  }, [editable, emitChange]);

  useEffect(() => {
    return () => {
      teardownRef.current?.();
    };
  }, []);

  return (
    <section className="flex min-h-[32rem] min-w-0 flex-col" aria-label={label}>
      <Box paddingBottom="1.5u">
        <Text size="xsmall" weight="medium" capitalization="label" tone="subtle">
          {label}
        </Text>
      </Box>
      <Box position="relative" display="flex" flexDirection="column" flexSize="fill" minHeight="0">
        <iframe
          ref={iframeRef}
          title={label}
          // Never `allow-scripts`: a translation's markup must not run. Same origin only lets
          // this page read the document, to edit it and to find the row a click points to.
          sandbox="allow-same-origin"
          // Keep srcDoc stable while typing. Updating it remounts the document and drops the caret.
          srcDoc={editable ? paintSrcDocRef.current : displaySrcDoc}
          onLoad={handleLoad}
          className={cn(
            "min-h-[32rem] w-full flex-1 rounded-xl border border-border bg-white",
            editable &&
              "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          )}
        />
        {presence ? <ContentEditorPresenceBlocks document={presence} root={frameBody} /> : null}
      </Box>
    </section>
  );
});
