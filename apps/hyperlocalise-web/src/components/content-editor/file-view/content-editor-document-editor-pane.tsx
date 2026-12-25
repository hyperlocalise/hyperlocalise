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
import {
  CaretDownIcon,
  CodeIcon,
  TextTIcon,
  TranslateIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { Alert } from "@/components/ui/alert";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type { Editor } from "@tiptap/core";
import {
  Fragment,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import {
  joinContentEditorDocument,
  splitContentEditorDocument,
  type ContentEditorDocumentFrontmatterField,
} from "@/components/content-editor/file-view/content-editor-document-frontmatter";
import { FileViewPaneState } from "@/components/content-editor/file-view/content-editor-file-view-layout";
import { ContentEditorStaleFileNotice } from "@/components/content-editor/conflicts/content-editor-stale-file-notice";
import type {
  ContentEditorSaveFile,
  ContentEditorStaleFile,
} from "@/components/content-editor/shared/content-editor-file-save";
import { useContentEditorDocumentSave } from "@/components/content-editor/file-view/use-content-editor-document-save";
import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import {
  ContentEditorPresenceBlocks,
  type PresenceBlocksDocument,
} from "@/components/content-editor/presence/content-editor-presence-blocks";
import { useReportPresenceEdited } from "@/components/content-editor/presence/content-editor-presence-edited";
import { ContentEditorAddToGlossary } from "@/components/content-editor/intelligence/content-editor-add-to-glossary";
import { DocumentEditor } from "@/packages/documents/editing-documents/document-editor";
import {
  readPreviewBlockClick,
  type PreviewBlockClick,
} from "@/components/content-editor/file-view/content-editor-preview-segment-link";
import {
  DocumentEditorAssistantPanel,
  type DocumentAssistantFocus,
} from "@/packages/documents/editing-documents/document-assistant-panel";
import type { DocumentAssistantServices } from "@/packages/documents/editing-documents/document-assistant.types";
import { glossaryEntryFromTargetSelection } from "@/packages/documents/editing-documents/document-glossary";
import {
  forgetDocumentAutosaveDraft,
  peekDocumentAutosaveDraft,
  settleDocumentAutosave,
  useDocumentAutosave,
} from "@/packages/documents/editing-documents/document-autosave";
import {
  alignDocumentBlocks,
  documentBlocksFromJson,
} from "@/packages/documents/editing-documents/document-blocks";
import {
  createDocumentMarkdownManager,
  isLossyDocumentRoundTrip,
  isAsciidocFilename,
  isMdxFilename,
  isPlainTextFilename,
  serializeDocumentBlock,
} from "@/packages/documents/editing-documents/document-syntax";
import { getDocumentSuggestions } from "@/packages/documents/editing-documents/document-suggestions";
import { DocumentSaveStatus } from "@/packages/documents/editing-documents/document-save-status";
import {
  documentBlockRange,
  documentBlocksFromNode,
  planDocumentTranslation,
  untranslatedDocumentBlocks,
  type DocumentTranslateScope,
} from "@/packages/documents/editing-documents/document-translation-plan";
import { DocumentSuggestionBar } from "@/packages/documents/editing-documents/document-suggestion-bar";
import { DocumentTranslateDialog } from "@/packages/documents/editing-documents/document-translate-dialog";
import { useDocumentTranslation } from "@/packages/documents/editing-documents/use-document-translation";
import { contentEditorDocumentPaneMessages as paneMessages } from "@/components/content-editor/file-view/content-editor-document-pane.messages";
import { documentEditorMessages as messages } from "@/packages/documents/editing-documents/document-editor.messages";
import type { MarkdownSelectionAiConfig } from "@/packages/ai/rewriting-with-ai/rewriting-with-ai.types";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

export const CONTENT_EDITOR_DOCUMENT_FILE_UPLOAD_ACCEPT =
  ".md,.markdown,.mdx,.adoc,.asciidoc,.asc,.txt";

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

type LoadedTarget = {
  fields: ContentEditorDocumentFrontmatterField[];
  hasFrontmatter: boolean;
  rawFrontmatter: string;
  body: string;
};

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; sourceBody: string; target: LoadedTarget; isTargetMissing: boolean };

const EMPTY_TRANSLATE_COUNTS: Record<DocumentTranslateScope, number> = { untranslated: 0, all: 0 };

export function ContentEditorDocumentEditorPane({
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
  selectionAi,
  assistant,
  onBlockClick,
  presence,
}: {
  /** Changes when a different document opens; the pane loads once per key. */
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
  selectionAi?: MarkdownSelectionAiConfig;
  assistant?: DocumentAssistantServices;
  /** Called with the block of the translated document the reader clicked. */
  onBlockClick?: (click: PreviewBlockClick) => void;
  /** Marks where other people are. Only for a document written from its strings. */
  presence?: PresenceBlocksDocument;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const syntax = isMdxFilename(filename) ? "mdx" : "markdown";
  const isAsciidoc = isAsciidocFilename(filename);
  const isPlainText = isPlainTextFilename(filename);
  const isRawDocument = isAsciidoc || isPlainText;
  const editable = canEdit && Boolean(onSave);
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [fields, setFields] = useState<ContentEditorDocumentFrontmatterField[]>([]);
  const [body, setBody] = useState("");
  const [baseline, setBaseline] = useState<string | null>(null);
  const [hasSavedTarget, setHasSavedTarget] = useState(false);
  const [parseLossy, setParseLossy] = useState(false);
  const [codeMode, setCodeMode] = useState(false);
  const [restoreSaveError, setRestoreSaveError] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [focusedBlock, setFocusedBlock] = useState<number | null>(null);
  const [pendingSuggestionCount, setPendingSuggestionCount] = useState(0);
  const [glossaryEntry, setGlossaryEntry] = useState<{
    sourceTerm: string;
    targetTerm: string;
  } | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [concordanceSeed, setConcordanceSeed] = useState<{ query: string; nonce: number } | null>(
    null,
  );
  const [translateOpen, setTranslateOpen] = useState(false);
  const [translateCounts, setTranslateCounts] = useState(EMPTY_TRANSLATE_COUNTS);
  const rootRef = useRef<HTMLDivElement>(null);
  const targetDocumentRef = useRef<HTMLDivElement>(null);
  const onBlockClickRef = useRef(onBlockClick);
  onBlockClickRef.current = onBlockClick;
  const targetSrcRef = useRef(targetSrc);
  /** Bumped to load the document again, from `theirsSrcRef`. */
  const [reloads, setReloads] = useState(0);
  const theirsSrcRef = useRef<string | null>(null);
  const documentSave = useContentEditorDocumentSave({ onSave, staleFile });
  const { save: saveDocument, setOpened } = documentSave;
  const saveNowRef = useRef(async () => {});
  const openedKeyRef = useRef<string | null>(null);
  targetSrcRef.current = targetSrc;

  useEffect(() => {
    if (isLoading) return;
    let cancelled = false;
    void (async () => {
      if (openedKeyRef.current !== null && openedKeyRef.current !== documentKey) {
        await saveNowRef.current();
      }
      if (cancelled) return;
      openedKeyRef.current = documentKey;
      setLoad({ status: "loading" });
      setBaseline(null);
      setHasSavedTarget(false);
      setRestoreSaveError(false);
      const rawDocument = isAsciidocFilename(filename) || isPlainTextFilename(filename);
      setCodeMode(rawDocument);
      setParseLossy(false);
      setPendingSuggestionCount(0);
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
      const sourceSplit = rawDocument
        ? { fields: [], body: source.text, hasFrontmatter: false, rawFrontmatter: "" }
        : splitContentEditorDocument(source.text);
      const targetSplit = rawDocument
        ? {
            fields: [],
            body: target.status === "ok" ? target.text : source.text,
            hasFrontmatter: false,
            rawFrontmatter: "",
          }
        : splitContentEditorDocument(target.status === "ok" ? target.text : source.text);
      const serverText = joinContentEditorDocument(targetSplit);
      const draft = peekDocumentAutosaveDraft(documentKey);
      setOpened(
        { text: target.status === "ok" ? target.text : source.text, src: shownSrc },
        draft?.base,
      );
      if (draft) {
        const split = rawDocument
          ? { fields: [], body: draft.value, hasFrontmatter: false, rawFrontmatter: "" }
          : splitContentEditorDocument(draft.value);
        setFields(split.fields);
        setBody(split.body);
        setBaseline(serverText);
        setRestoreSaveError(draft.failed);
      } else {
        setFields(targetSplit.fields);
        setBody(targetSplit.body);
        if (rawDocument) {
          setBaseline(serverText);
        }
      }
      setLoad({
        status: "ready",
        sourceBody: sourceSplit.body,
        target: targetSplit,
        isTargetMissing: target.status !== "ok",
      });
    })();
    return () => {
      cancelled = true;
    };
    // Reload only when another document opens, not when our own save bumps the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentKey, isLoading, reloads, sourceSrc]);

  const target = load.status === "ready" ? load.target : null;
  const fullText = target
    ? joinContentEditorDocument({
        fields,
        body,
        hasFrontmatter: target.hasFrontmatter,
        rawFrontmatter: target.rawFrontmatter,
      })
    : "";

  const save = useCallback(
    async (text: string, saved: string) => {
      await saveDocument(
        new File([text], filename, {
          type: isPlainText ? "text/plain" : isAsciidoc ? "text/asciidoc" : "text/markdown",
        }),
        saved,
      );
    },
    [filename, isAsciidoc, isPlainText, saveDocument],
  );
  const autosave = useDocumentAutosave({
    id: documentKey,
    value: fullText,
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
  // With no unsaved edits left there is nothing to choose between.
  const asksWhichVersion = staleFile !== null && autosave.hasUnsavedChanges;
  const takeTheirs = () => {
    forgetDocumentAutosaveDraft(documentKey);
    theirsSrcRef.current = staleFile?.theirsSrc ?? null;
    setReloads((count) => count + 1);
    onStaleFileResolved?.();
  };
  useReportPresenceEdited(editable && baseline !== null && fullText !== baseline);

  const handleInitialValue = useCallback(
    (normalized: string) => {
      if (!target || isRawDocument) return;
      const original = target.body;
      const lossy = isLossyDocumentRoundTrip(syntax, original, normalized);
      setParseLossy(lossy);
      if (lossy) {
        setCodeMode(true);
        setBaseline(
          (current) =>
            current ??
            joinContentEditorDocument({
              fields: target.fields,
              body: original,
              hasFrontmatter: target.hasFrontmatter,
              rawFrontmatter: target.rawFrontmatter,
            }),
        );
        return;
      }
      setBody((current) => (current === original ? normalized : current));
      setBaseline(
        (current) =>
          current ??
          joinContentEditorDocument({
            fields: target.fields,
            body: normalized,
            hasFrontmatter: target.hasFrontmatter,
            rawFrontmatter: target.rawFrontmatter,
          }),
      );
    },
    [syntax, target, isRawDocument],
  );

  const sourceManager = useMemo(() => createDocumentMarkdownManager(syntax), [syntax]);
  const sourceDoc = useMemo(
    () => (load.status === "ready" ? sourceManager.parse(load.sourceBody) : null),
    [load, sourceManager],
  );
  const sourceBlocks = useMemo(
    () => (sourceDoc ? documentBlocksFromJson(sourceDoc) : []),
    [sourceDoc],
  );
  const translation = useDocumentTranslation({
    editor,
    sourceDoc,
    sourceManager,
    services: editable ? (assistant ?? null) : null,
  });

  const deferredBody = useDeferredValue(body);
  const flaggedBlocks = useMemo(() => {
    if (!editor || editor.isDestroyed || sourceBlocks.length === 0) return new Set<number>();
    return untranslatedDocumentBlocks(sourceBlocks, editor.state.doc);
    // deferredBody tracks edits; the editor document is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredBody, editor, sourceBlocks]);

  const assistantFocus = useMemo((): DocumentAssistantFocus => {
    if (!assistantOpen || !editor || editor.isDestroyed || !sourceDoc || focusedBlock === null) {
      return { status: "none" };
    }
    const doc = editor.state.doc;
    if (focusedBlock >= doc.childCount) return { status: "none" };
    const sourceIndex = alignDocumentBlocks(sourceBlocks, documentBlocksFromNode(doc))[
      focusedBlock
    ];
    const sourceBlock = sourceIndex === null ? undefined : sourceDoc.content?.[sourceIndex];
    if (sourceIndex === null || !sourceBlock) return { status: "no-source" };
    const node = doc.child(focusedBlock);
    return {
      status: "ok",
      sourceMarkdown: serializeDocumentBlock(sourceManager, sourceBlock),
      sourceText: sourceBlocks[sourceIndex].text,
      targetMarkdown: editor.markdown ? serializeDocumentBlock(editor.markdown, node.toJSON()) : "",
      targetText: node.textBetween(0, node.content.size, "\n", "\n"),
    };
    // deferredBody tracks edits; the editor document is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assistantOpen, deferredBody, editor, focusedBlock, sourceBlocks, sourceDoc, sourceManager]);

  const replaceFocusedBlock = useCallback(
    (markdown: string) => {
      if (!editor || !editor.markdown || focusedBlock === null) return;
      const range = documentBlockRange(editor.state.doc, focusedBlock);
      const content = editor.markdown.parse(markdown).content ?? [];
      if (!range || content.length === 0) return;
      editor.chain().focus().insertContentAt(range, content).run();
    },
    [editor, focusedBlock],
  );

  const translateBlock = useCallback(
    (blockIndex: number) => {
      if (!editor || !sourceDoc) return;
      const tasks = planDocumentTranslation(sourceDoc, editor.state.doc, "all").filter(
        (task) => task.targetIndex === blockIndex,
      );
      if (tasks.length === 0) {
        toast.info(intl.formatMessage(paneMessages.translateNothing));
        return;
      }
      void translation.start(tasks);
    },
    [editor, intl, sourceDoc, translation],
  );

  const openTranslateDialog = () => {
    if (!editor || !sourceDoc) return;
    setTranslateCounts({
      untranslated: planDocumentTranslation(sourceDoc, editor.state.doc, "untranslated").length,
      all: planDocumentTranslation(sourceDoc, editor.state.doc, "all").length,
    });
    setTranslateOpen(true);
  };

  const openConcordance = () => {
    const selection = editor?.state.selection;
    const query =
      editor && selection && !selection.empty
        ? editor.state.doc.textBetween(selection.from, selection.to, " ")
        : "";
    setAssistantOpen(true);
    setConcordanceSeed((current) => ({ query, nonce: (current?.nonce ?? 0) + 1 }));
  };

  useEffect(() => {
    if (!editor || editor.isDestroyed) {
      setPendingSuggestionCount(0);
      return;
    }
    const sync = () => {
      setPendingSuggestionCount(getDocumentSuggestions(editor.state).length);
    };
    sync();
    editor.on("transaction", sync);
    return () => {
      editor.off("transaction", sync);
    };
  }, [editor]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = isMac ? event.metaKey : event.ctrlKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === "s" && !event.shiftKey) {
        event.preventDefault();
        void autosave.saveNow();
      } else if (key === "j" && assistant) {
        event.preventDefault();
        setAssistantOpen((open) => !open);
      } else if (key === "f" && event.shiftKey && assistant) {
        event.preventDefault();
        openConcordance();
      }
    };
    root.addEventListener("keydown", onKeyDown);
    return () => root.removeEventListener("keydown", onKeyDown);
  });

  const isReady = load.status === "ready";
  useEffect(() => {
    const element = targetDocumentRef.current;
    if (!element) return;
    const onClick = (event: MouseEvent) => {
      const click = readPreviewBlockClick(event);
      if (click) {
        onBlockClickRef.current?.(click);
      }
    };
    element.addEventListener("click", onClick);
    return () => element.removeEventListener("click", onClick);
  }, [isReady]);

  const showUntranslatedBanner =
    isRawDocument && load.status === "ready" && load.isTargetMissing && !hasSavedTarget;
  const untranslatedBlocked =
    showUntranslatedBanner && load.status === "ready" && body === load.sourceBody;

  const reviewBlocked =
    load.status !== "ready" ||
    baseline === null ||
    untranslatedBlocked ||
    autosave.hasUnsavedChanges ||
    autosave.status.kind === "saving" ||
    autosave.status.kind === "error" ||
    translation.progress !== null ||
    pendingSuggestionCount > 0;
  useEffect(() => {
    onReviewBlockedChange?.(reviewBlocked);
  }, [onReviewBlockedChange, reviewBlocked]);

  useEffect(() => {
    if (autosave.status.kind === "saved") {
      setHasSavedTarget(true);
    }
  }, [autosave.status]);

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

  const modShortcut = isMac ? "⌘" : "Ctrl+";
  const canTranslate = Boolean(editable && assistant && sourceDoc && !codeMode);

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
            {canTranslate ? (
              <Button
                size="xs"
                variant="ghost"
                disabled={translation.progress !== null}
                onClick={openTranslateDialog}
              >
                <TranslateIcon data-icon="inline-start" />
                {intl.formatMessage(messages.translateDocument)}
              </Button>
            ) : null}
            {assistant ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-pressed={assistantOpen}

                      onClick={() => setAssistantOpen((open) => !open)}
                    />
                  }
                >
                  <UnicornIcon data-icon="inline-start" className="text-category-2" />
                  {intl.formatMessage(messages.assistant)}
                </TooltipTrigger>
                <TooltipContent>
                  {intl.formatMessage(paneMessages.shortcutHint, { shortcut: `${modShortcut}J` })}
                </TooltipContent>
              </Tooltip>
            ) : null}
            {editable && !isRawDocument ? (
              <Button
                size="xs"
                variant="ghost"
                aria-pressed={codeMode}
                onClick={() => setCodeMode((open) => !open)}
              >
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

        {parseLossy ? (
          <Box maxWidth="document" centered paddingTop="2u">
            <Alert announce="static" intent="warning" size="compact">
              <WarningIcon />
              <Row spacing="1u" alignY="start">
                <Text flexSize="grow" tone="content" size="inherit">
                  {intl.formatMessage(paneMessages.parseFallback)}
                </Text>
                {!codeMode ? (
                  <Button size="xs" variant="outline" onClick={() => setCodeMode(true)}>
                    {intl.formatMessage(paneMessages.viewCode)}
                  </Button>
                ) : null}
              </Row>
            </Alert>
          </Box>
        ) : null}
        {pendingSuggestionCount > 0 ? (
          <div className="mx-auto mt-4 flex max-w-[46rem] items-start gap-2 rounded-lg border border-category-2-border bg-category-2-muted px-3 py-2 text-sm">
            <WarningIcon className="mt-0.5 size-4 shrink-0 text-category-2" />
            <Text flexSize="grow" size="inherit">
              {intl.formatMessage(paneMessages.reviewPendingSuggestions)}
            </Text>
          </div>
        ) : null}

        <div
          className={cn(
            "mx-auto grid w-full items-start gap-x-8 px-2 sm:px-6",
            splitView && codeMode ? "pt-6" : "pt-10",
            splitView ? "max-w-[100rem] @4xl:grid-cols-2" : "max-w-[60rem]",
          )}
        >
          {/* File details and warnings occupy their own row above both panes. */}
          {showUntranslatedBanner || (target?.hasFrontmatter && fields.length > 0) ? (
            <div className={cn(splitView && "@4xl:col-start-2")}>
              {showUntranslatedBanner ? (
                <Box maxWidth="document" centered paddingBottom="2u">
                  <Alert announce="static" intent="info" size="compact">
                    <WarningIcon />
                    <Text tone="content" size="inherit">
                      {intl.formatMessage(contentEditorFileViewMessages.targetUntranslatedHint)}
                    </Text>
                  </Alert>
                </Box>
              ) : null}
              {target?.hasFrontmatter && fields.length > 0 ? (
                <div className="mx-auto mb-6 max-w-[46rem] ps-14 pe-6">
                  {" "}
                  <Collapsible open={propertiesOpen} onOpenChange={setPropertiesOpen}>
                    <CollapsibleTrigger render={<Button variant="quiet" size="xs" flushStart />}>
                      <CaretDownIcon
                        data-icon="inline-start"
                        className={cn("transition-transform", !propertiesOpen && "-rotate-90")}
                      />
                      {intl.formatMessage(contentEditorFileViewMessages.documentDetails)}
                    </CollapsibleTrigger>
                    <CollapsibleContent paddingTop="1u">
                      <dl className="grid grid-cols-[minmax(6rem,10rem)_1fr] gap-x-4 gap-y-1 text-sm">
                        {fields.map((field, index) => (
                          <Fragment key={`${field.key}-${index}`}>
                            <dt className="truncate py-1.5 font-mono text-xs text-muted-foreground">
                              <label htmlFor={`document-property-${index}`}>{field.key}</label>
                            </dt>
                            <dd>
                              <Input
                                id={`document-property-${index}`}
                                value={field.value}
                                disabled={!editable}
                                size="sm"
                                variant="inline"
                                onChange={(event) => {
                                  const value = event.currentTarget.value;
                                  setFields((current) =>
                                    current.map((entry, entryIndex) =>
                                      entryIndex === index ? { ...entry, value } : entry,
                                    ),
                                  );
                                }}
                              />
                            </dd>
                          </Fragment>
                        ))}
                      </dl>
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              ) : null}
            </div>
          ) : null}
          {splitView ? (
            <section
              className={cn(
                "mb-8 min-w-0 rounded-xl bg-muted-faint @4xl:mb-0",
                codeMode ? "py-4" : "py-6",
              )}
              aria-label={intl.formatMessage(contentEditorFileViewMessages.sourceHeading, {
                locale: sourceLocale,
              })}
            >
              <p
                className={cn(
                  "text-xs font-medium tracking-wide text-muted-foreground",
                  codeMode ? "mb-2 ps-6" : "mb-4 ps-14",
                )}
              >
                <FormattedMessage
                  {...contentEditorFileViewMessages.sourceHeading}
                  values={{
                    locale: <Language locale={sourceLocale} show="code" />,
                  }}
                />
              </p>
              {codeMode ? (
                <Box paddingX="3u">
                  <Textarea
                    value={load.status === "ready" ? load.sourceBody : ""}
                    readOnly
                    tabIndex={-1}
                    aria-label={intl.formatMessage(contentEditorFileViewMessages.sourceHeading, {
                      locale: sourceLocale,
                    })}
                    spellCheck={false}
                    font="mono"
                    minHeight="page"
                    resize="vertical"
                  />
                </Box>
              ) : (
                <DocumentEditor
                  key={`source-${documentKey}`}
                  value={load.status === "ready" ? load.sourceBody : ""}
                  syntax={syntax}
                  editable={false}
                  showOutline={false}
                  ariaLabel={intl.formatMessage(contentEditorFileViewMessages.sourceHeading, {
                    locale: sourceLocale,
                  })}
                  onChange={() => undefined}
                />
              )}
            </section>
          ) : null}
          <Box
            tagName="section"
            minWidth="0"
            aria-label={intl.formatMessage(contentEditorFileViewMessages.targetHeading, {
              locale: targetLocale,
            })}
          >
            {codeMode ? (
              splitView ? (
                <Box
                  display="flex"
                  flexDirection="column"
                  spacing="1u"
                  borderRadius="panel"
                  background="faint"
                  paddingX="3u"
                  paddingY="2u"
                >
                  <p className="text-xs font-medium tracking-wide text-muted-foreground">
                    <FormattedMessage
                      {...contentEditorFileViewMessages.targetHeading}
                      values={{
                        locale: <Language locale={targetLocale} show="code" />,
                      }}
                    />
                  </p>
                  <Textarea
                    value={body}
                    onChange={(event) => setBody(event.currentTarget.value)}
                    aria-label={intl.formatMessage(paneMessages.codeAria)}
                    spellCheck={false}
                    font="mono"
                    minHeight="page"
                    resize="vertical"
                  />
                </Box>
              ) : (
                <Box centered width="full" maxWidth="document" paddingX="3u" paddingBottom="8u">
                  <Textarea
                    value={body}
                    onChange={(event) => setBody(event.currentTarget.value)}
                    aria-label={intl.formatMessage(paneMessages.codeAria)}
                    spellCheck={false}
                    font="mono"
                    minHeight="page"
                    resize="vertical"
                  />
                </Box>
              )
            ) : null}
            <div
              ref={targetDocumentRef}
              hidden={codeMode}
              inert={codeMode || undefined}
              className={cn("relative", splitView && "py-6")}
            >
              {splitView ? (
                <p className="mb-4 ps-14 text-xs font-medium tracking-wide text-muted-foreground">
                  <FormattedMessage
                    {...contentEditorFileViewMessages.targetHeading}
                    values={{
                      locale: <Language locale={targetLocale} show="code" />,
                    }}
                  />
                </p>
              ) : null}
              <DocumentEditor
                key={`target-${documentKey}`}
                value={body}
                syntax={syntax}
                editable={editable && !codeMode}
                ariaLabel={intl.formatMessage(contentEditorFileViewMessages.documentEditorAria)}
                onChange={setBody}
                onInitialValue={handleInitialValue}
                onEditorChange={setEditor}
                onFocusedBlockChange={setFocusedBlock}
                onTranslateBlock={canTranslate ? translateBlock : undefined}
                onAddToGlossary={
                  editable && assistant?.glossary && editor
                    ? (text) =>
                        setGlossaryEntry(
                          glossaryEntryFromTargetSelection(editor, sourceBlocks, text),
                        )
                    : undefined
                }
                selectionAi={selectionAi}
                flaggedBlocks={flaggedBlocks}
              />
              {presence && editor && !editor.isDestroyed && !codeMode ? (
                <ContentEditorPresenceBlocks document={presence} root={editor.view.dom} />
              ) : null}
            </div>
          </Box>
        </div>
        {translation.failure ? (
          <Box flexSize="fixed" padding="1.5u">
            {translation.failure}
          </Box>
        ) : null}
        {editor && !codeMode ? (
          <DocumentSuggestionBar
            editor={editor}
            progress={translation.progress}
            onStop={translation.stop}
          />
        ) : null}
      </div>
      {assistant && assistantOpen ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-panel bg-overlay md:hidden"
            aria-label={intl.formatMessage(messages.assistantClose)}
            onClick={() => setAssistantOpen(false)}
          />
          <aside className="fixed inset-y-0 end-0 z-panel flex w-[min(22rem,100%)] flex-col border-s border-border bg-background md:static md:z-auto md:w-[22rem] md:shrink-0">
            <DocumentEditorAssistantPanel
              services={assistant}
              focus={assistantFocus}
              canEdit={editable}
              onReplaceBlock={replaceFocusedBlock}
              onClose={() => setAssistantOpen(false)}
              concordanceSeed={concordanceSeed}
            />
          </aside>
        </>
      ) : null}
      {assistant?.glossary && glossaryEntry ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setGlossaryEntry(null);
          }}
        >
          <DialogContent size="lg">
            <DialogHeader>
              <DialogTitle>{intl.formatMessage(messages.addToGlossary)}</DialogTitle>
            </DialogHeader>
            <ContentEditorAddToGlossary
              key={`${glossaryEntry.sourceTerm}\n${glossaryEntry.targetTerm}`}
              organizationSlug={assistant.glossary.organizationSlug}
              projectId={assistant.glossary.projectId}
              teamId={assistant.glossary.teamId}
              teamName={assistant.glossary.teamName}
              sourceLocale={sourceLocale}
              targetLocale={targetLocale}
              sourceTerm={glossaryEntry.sourceTerm}
              targetTerm={glossaryEntry.targetTerm}
              teamGlossaries={assistant.glossary.teamGlossaries}
              canContribute={assistant.glossary.canContribute}
              showTitle={false}
              onAdded={() => setGlossaryEntry(null)}
            />
          </DialogContent>
        </Dialog>
      ) : null}
      <DocumentTranslateDialog
        open={translateOpen}
        onOpenChange={setTranslateOpen}
        counts={translateCounts}
        onStart={(scope, instructions) => {
          if (!editor || !sourceDoc) return;
          const tasks = planDocumentTranslation(sourceDoc, editor.state.doc, scope);
          if (tasks.length === 0) {
            toast.info(intl.formatMessage(paneMessages.translateNothing));
            return;
          }
          void translation.start(tasks, instructions || undefined);
        }}
      />
    </Box>
  );
}
