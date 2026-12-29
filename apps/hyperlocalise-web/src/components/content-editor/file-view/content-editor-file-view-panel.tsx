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
import { BackIcon, ForwardIcon } from "@/components/ui/app-icons";
import { FilePickerButton, FileRow } from "@/components/ui/file-drop-area";
import { useFileProgress } from "@/hooks/use-file-progress";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { AskReviewerNote } from "@/packages/content-editor/translating-media/ask-reviewer-note";
import { ContentEditorOutsideTaskBadge } from "@/packages/strings/describing-strings/outside-task-badge";
import { ContentEditorSourceReviewBadge } from "@/packages/strings/describing-strings/source-review";
import { ContentEditorWorkspaceVideo } from "./content-editor-workspace-video";
import { imageViewerMessages } from "@/packages/content-editor/editing-images/image-viewer.messages";
import type { StudioLanguages } from "@/packages/content-editor/arranging-pictures/picture-studio";
import type { StudioViews } from "@/packages/content-editor/arranging-pictures/use-studio-keys";
import { ContentEditorWorkspaceImage } from "./content-editor-workspace-image";

import type { MarkdownSelectionAiConfig } from "@/packages/ai/rewriting-with-ai/rewriting-with-ai.types";
import type { DocumentAssistantServices } from "@/packages/documents/editing-documents/document-assistant.types";
import { useCallback, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { observer } from "mobx-react-lite";
import { DotsThreeIcon, UploadSimpleIcon, EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ContentEditorHiddenStringBadge } from "@/packages/strings/describing-strings/hidden-string-badge";
import { ContentEditorLockedStringBadge } from "@/packages/strings/describing-strings/locked-string-badge";
import { ContentEditorSourceChangedBadge } from "@/packages/strings/describing-strings/source-changed-badge";
import {
  SegmentStatusBadge,
  shouldShowSegmentStatusBadge,
} from "@/packages/strings/describing-strings/string-status";
import {
  ContentEditorStaleFileError,
  type ContentEditorFileSaveOptions,
  type ContentEditorSaveFile,
  type ContentEditorStaleFile,
} from "@/packages/content-editor/working-together/file-save";
import { contentEditorStaleFileNoticeMessages } from "@/packages/content-editor/working-together/stale-file-notice.messages";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import type { ContentEditorFileViewerId } from "@/packages/content-editor/showing-files/file-viewer-id";
import type { ContentEditorImageEditInput } from "@/packages/content-editor/editing-images/image-edit-drawing";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { SteadyLabel } from "@/components/ui/steady-label";
import { Title } from "@/components/ui/typography";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { Language, LanguageRoute } from "@/components/ui/language";
import { cn } from "@/lib/primitives/cn";

import {
  ContentEditorPresenceDocumentAvatars,
  ContentEditorPresenceRowAvatars,
} from "@/packages/content-editor/working-together/presence-avatars";
import { ContentEditorPanelErrorBoundary } from "@/components/content-editor/workspace/content-editor-panel-error-boundary";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { ContentEditorWorkspaceUiStore } from "@/components/content-editor/workspace/store/content-editor-workspace-ui-store";

import { ContentEditorWorkspaceAddToGlossary } from "@/components/content-editor/intelligence/content-editor-workspace-add-to-glossary";
import { hubspotEmailPreviewSrcDoc } from "./content-editor-hubspot-email-preview";
import { useAiActionCost } from "@/components/ai-cost/use-ai-action-cost";
import { useAiRefusal } from "./use-ai-refusal";
import { contentEditorFileViewMessages } from "./content-editor-file-view.messages";
import { showingFilesMessages } from "@/packages/content-editor/showing-files/showing-files.messages";
import { fileGenerateDialogMessages } from "@/packages/content-editor/generating-files/file-generate-dialog.messages";
import { ContentEditorFileGenerateDialog } from "@/packages/content-editor/generating-files/file-generate-dialog";
import {
  FileViewFields,
  FileViewHeader,
  FileViewLocalePill,
  FileViewPane,
  FileViewPaneColumn,
  FileViewUnsupportedPreview,
  FileViewWorkspace,
  FileViewWorkspaceContent,
} from "@/packages/content-editor/showing-files/file-view-layout";
import {
  CAT_IMAGE_FILE_UPLOAD_ACCEPT,
  ContentEditorImageFileViewerPane,
} from "@/packages/content-editor/showing-files/image-file-viewer";
import { ContentEditorStringFileViewerPane } from "@/packages/content-editor/showing-files/string-file-viewer";
import {
  CAT_VIDEO_FILE_UPLOAD_ACCEPT,
  ContentEditorVideoFileViewerPane,
} from "@/packages/content-editor/showing-files/video-file-viewer";
import {
  CONTENT_EDITOR_DOCUMENT_FILE_UPLOAD_ACCEPT,
  ContentEditorDocumentEditorPane,
} from "@/packages/content-editor/editing-text-files/document-editor-pane";
import {
  CONTENT_EDITOR_HTML_FILE_UPLOAD_ACCEPT,
  ContentEditorHtmlEditorPane,
} from "@/packages/content-editor/editing-text-files/html-editor-pane";
import { contentEditorOfficeUploadAccept } from "@/packages/content-editor/editing-office-files/office-mime";
import {
  ContentEditorOfficeSegmentFieldsPane,
  type ContentEditorOfficeSegmentFieldsConfig,
} from "@/packages/content-editor/editing-office-files/office-segment-fields-pane";
import type { ContentEditorOfficeKind } from "@/packages/content-editor/editing-office-files/office-mime";
import type {
  PreviewBlockClick,
  PreviewSegmentCandidate,
} from "@/packages/strings/describing-strings/string-in-page";

const ContentEditorOfficeFileViewerPane = dynamic(
  () =>
    import("@/packages/content-editor/editing-office-files/office-file-viewer").then((module) => ({
      default: module.ContentEditorOfficeFileViewerPane,
    })),
  {
    ssr: false,
    loading: () => (
      <Box
        display="flex"
        minHeight="frame"
        alignX="center"
        alignY="center"
        border="standard"
        borderStyle="dashed"
      >
        <Spinner size="lg" tone="subtle" />
      </Box>
    ),
  },
);

const ContentEditorPdfFileViewerPane = dynamic(
  () =>
    import("@/packages/content-editor/showing-files/pdf-file-viewer").then((module) => ({
      default: module.ContentEditorPdfFileViewerPane,
    })),
  {
    ssr: false,
    loading: () => (
      <Box
        display="flex"
        minHeight="frame"
        alignX="center"
        alignY="center"
        border="standard"
        borderStyle="dashed"
      >
        <Spinner size="lg" tone="subtle" />
      </Box>
    ),
  },
);

async function readAnimation(sourceBytes: ArrayBuffer, sourcePath: string) {
  if (!/\.(lottie|json)$/i.test(sourcePath)) return null;
  const { loadLottiePreviewBase } = await import("@/lib/translation/lottie/lottie-preview-load");
  return (await loadLottiePreviewBase({ sourceBytes, sourcePath }))?.payload ?? null;
}

function isOfficeViewerId(
  viewerId: ContentEditorFileViewerId | null,
): viewerId is ContentEditorOfficeKind {
  return viewerId === "docx" || viewerId === "xlsx" || viewerId === "pptx";
}

/** Generated Office downloads are rebuilt on request, so a new query forces a fresh copy. */
function withPreviewRevision(src: string | null, revision: string) {
  if (!src || !revision) {
    return src;
  }
  return `${src}${src.includes("?") ? "&" : "?"}revision=${encodeURIComponent(revision)}`;
}

function useFileViewUiStore() {
  const workspace = useOptionalCatWorkspace();
  const [localStore] = useState(() => new ContentEditorWorkspaceUiStore());
  return workspace?.ui ?? localStore;
}

export const ContentEditorFileViewPanel = observer(function ContentEditorFileViewPanel({
  segment,
  selectedSegmentId = segment.id,
  viewerId,
  filename,
  canEdit = true,
  needsReviewer = false,
  canApprove = true,
  isApproving = false,
  isImageBusy = false,
  isImageGenerating = false,
  isSegmentTargetLoading = false,
  primaryActionLabel,
  hasPreviousSegment = false,
  hasNextSegment = false,
  onPrevious,
  onNext,
  onApprove,
  onUpload,
  onRegenerate,
  onEditImage,
  pictureLanguages,
  pictureViews,
  canAskAgent,
  selectionAi,
  documentAssistant,
  className,
  officeSegments,
  stringFile,
  savedTranslationsRevision = "",
  onDocumentBlockClick,
  isWholeDocument = false,
  documentSegments,
}: {
  segment: ContentEditorSegment;
  /** The selected string, when `segment` stands for the whole document. */
  selectedSegmentId?: string;
  viewerId: ContentEditorFileViewerId | null;
  filename?: string;
  canEdit?: boolean;
  /** `canEdit` is false because the file is approved and the person cannot approve it. */
  needsReviewer?: boolean;
  canApprove?: boolean;
  isApproving?: boolean;
  isImageBusy?: boolean;
  isImageGenerating?: boolean;
  isSegmentTargetLoading?: boolean;
  primaryActionLabel?: string;
  hasPreviousSegment?: boolean;
  hasNextSegment?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
  onApprove?: () => void;
  onUpload?: ContentEditorSaveFile;
  selectionAi?: MarkdownSelectionAiConfig;
  documentAssistant?: DocumentAssistantServices;
  onRegenerate?: (input: { instructions?: string }) => void | Promise<void>;
  /** Runs a targeted AI edit on the localised image. */
  onEditImage?: (input: ContentEditorImageEditInput) => Promise<void>;
  /** An image or a video in every language, beside it. */
  pictureLanguages?: StudioLanguages;
  /** How much room an image or a video gets. */
  pictureViews?: StudioViews;
  /** Whether people can ask the agent about the words of an image or a video. */
  canAskAgent?: boolean;
  className?: string;
  /** Edits a generated Office file through its segments instead of the file itself. */
  officeSegments?: ContentEditorOfficeSegmentFieldsConfig;
  /**
   * A file made of strings and its translated copy, to look at while the strings are translated in
   * their list. For files with no viewer.
   */
  stringFile?: { sourceAssetUrl: string; targetAssetUrl: string } | null;
  /**
   * Changes when a string of a file written from its strings is saved, so the preview loads
   * the file again. Empty for other files.
   */
  savedTranslationsRevision?: string;
  /** Called with the block of a translated HTML or Markdown document the reader clicked. */
  onDocumentBlockClick?: (click: PreviewBlockClick) => void;
  /** `segment` is a document edited as a whole, so the header names everyone in its file. */
  isWholeDocument?: boolean;
  /** The strings an HTML or Markdown document is written from, to mark where other people are. */
  documentSegments?: readonly PreviewSegmentCandidate[];
}) {
  const intl = useIntl();
  const describeRefusal = useAiRefusal();
  const uploadFailure = useFailureNotice();
  const [savedDraftsRevision, setSavedDraftsRevision] = useState(0);
  const previewRevision = [
    savedTranslationsRevision,
    savedDraftsRevision > 0 ? String(savedDraftsRevision) : "",
  ]
    .filter(Boolean)
    .join(".");
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const ui = useFileViewUiStore();
  ui.applyFileViewViewer(viewerId);
  const setImageLayersDirty = useCallback(
    (dirty: boolean) => ui.setFileViewImageLayersDirty(dirty),
    [ui],
  );
  const setVideoDirty = useCallback((dirty: boolean) => ui.setFileViewVideoDirty(dirty), [ui]);
  const setDocumentReviewBlocked = useCallback(
    (blocked: boolean) => ui.setFileViewDocumentReviewBlocked(blocked),
    [ui],
  );
  const imageLayersDirty = ui.fileViewImageLayersDirty;
  const videoDirty = ui.fileViewVideoDirty;
  const documentReviewBlocked = ui.fileViewDocumentReviewBlocked;
  const [saveActionsContainer, setSaveActionsContainer] = useState<HTMLDivElement | null>(null);
  const generateDialogOpen = ui.fileViewGenerateDialogOpen;
  const isDocumentViewer = viewerId === "markdown" || viewerId === "html";
  const isPdfViewer = viewerId === "pdf";
  const sourcePaneVisible = ui.fileViewSourcePaneVisible;
  // A file translated in fields beside it has room for one copy. It opens on the translated one,
  // which each save changes.
  const showsOneCopy = Boolean(officeSegments && (isPdfViewer || isOfficeViewerId(viewerId)));
  const [showsSourceCopy, setShowsSourceCopy] = useState(false);
  const isSourceShown = showsOneCopy ? showsSourceCopy : sourcePaneVisible;
  const resolvedPrimaryActionLabel =
    primaryActionLabel ?? intl.formatMessage(contentEditorFileViewMessages.approve);
  const hasTarget = Boolean(segment.targetAssetUrl || segment.targetText.trim());
  const canTriggerApprove = Boolean(canApprove && hasTarget && !isApproving && !isImageBusy);
  const uploadAccept =
    viewerId === "image"
      ? CAT_IMAGE_FILE_UPLOAD_ACCEPT
      : viewerId === "video"
        ? CAT_VIDEO_FILE_UPLOAD_ACCEPT
        : viewerId === "markdown"
          ? CONTENT_EDITOR_DOCUMENT_FILE_UPLOAD_ACCEPT
          : viewerId === "html"
            ? CONTENT_EDITOR_HTML_FILE_UPLOAD_ACCEPT
            : contentEditorOfficeUploadAccept(viewerId);
  const displayName = segment.sourcePath || filename || segment.key;
  const officeKind = isOfficeViewerId(viewerId) ? viewerId : null;
  const isMediaViewer = viewerId === "image" || viewerId === "video";
  const generateCost = useAiActionCost("document", {
    enabled: generateDialogOpen && !isMediaViewer,
  });

  const sourceSrc =
    isMediaViewer || officeKind || isDocumentViewer || isPdfViewer
      ? (segment.sourceAssetUrl ?? null)
      : null;
  const targetSrc =
    isMediaViewer || officeKind || isDocumentViewer || isPdfViewer
      ? (segment.targetAssetUrl ??
        (/^https?:\/\//i.test(segment.targetText) ? segment.targetText : null))
      : null;
  const documentPresence =
    isWholeDocument && documentSegments
      ? { fileId: segment.id, targetLocale: segment.targetLocale, segments: documentSegments }
      : undefined;
  const generateMode = hasTarget ? "regenerate" : "generate";

  // Kept here: a pane starts again when a string of its document is saved.
  const documentKey = `${segment.id}:${segment.targetLocale}`;
  const [refusedSave, setRefusedSave] = useState<
    (ContentEditorStaleFile & { documentKey: string }) | null
  >(null);
  const staleFile = refusedSave?.documentKey === documentKey ? refusedSave : null;
  const clearStaleFile = () => setRefusedSave(null);
  const saveFile = useCallback(
    async (file: File, options?: ContentEditorFileSaveOptions) => {
      try {
        const result = await onUpload?.(file, options);
        setRefusedSave((current) => (current?.documentKey === documentKey ? null : current));
        return result;
      } catch (error) {
        if (error instanceof ContentEditorStaleFileError) {
          setRefusedSave({ ...error.staleFile, documentKey });
        }
        throw error;
      }
    },
    [documentKey, onUpload],
  );

  const uploads = useFileProgress<File>();
  const [sending, setSending] = useState<{ file: File; documentKey: string } | null>(null);

  async function uploadPickedFile(file: File) {
    uploadFailure.clear();
    setSending({ file, documentKey });
    try {
      await uploads.track(file, async (onSent) =>
        onUpload?.(file, { shownSrc: targetSrc, onSent }),
      );
    } catch (error) {
      uploadFailure.show(
        intl.formatMessage(contentEditorStaleFileNoticeMessages.uploadFailed),
        error instanceof ContentEditorStaleFileError
          ? intl.formatMessage(contentEditorStaleFileNoticeMessages.uploadRefused)
          : error,
      );
    } finally {
      setSending(null);
    }
  }

  async function handleGenerateSubmit(instructions: string) {
    if (!onRegenerate) {
      return;
    }

    // The dialog stays open and says why when this fails.
    await onRegenerate({ instructions: instructions || undefined });
    ui.setFileViewGenerateDialogOpen(false);
  }

  function toggleSourcePane() {
    if (showsOneCopy) {
      setShowsSourceCopy((shows) => !shows);
      return;
    }
    ui.toggleFileViewSourcePane();
  }

  const sourceToggleMessages = [
    contentEditorFileViewMessages.showSource,
    showsOneCopy
      ? contentEditorFileViewMessages.showTranslated
      : contentEditorFileViewMessages.hideSource,
  ];
  if (isDocumentViewer || isMediaViewer) {
    sourceToggleMessages.splice(
      0,
      2,
      contentEditorFileViewMessages.compareOriginal,
      contentEditorFileViewMessages.closeComparison,
    );
  }

  const targetFileActions = (
    <>
      {onUpload && uploadAccept && canEdit ? (
        <FilePickerButton
          size="xs"
          accept={uploadAccept}
          disabled={isImageBusy}
          onFiles={([file]) => {
            if (file) void uploadPickedFile(file);
          }}
        >
          <UploadSimpleIcon data-icon="inline-start" aria-hidden />
          <FormattedMessage
            {...(viewerId === "image"
              ? imageViewerMessages.upload
              : contentEditorFileViewMessages.uploadFile)}
          />
        </FilePickerButton>
      ) : null}
    </>
  );

  const hasTargetFileActions = canEdit && Boolean(onRegenerate || (onUpload && uploadAccept));

  const sourcePane = (
    <FileViewPane
      size={showsOneCopy ? "page" : "half"}
      title={
        <FormattedMessage
          {...showingFilesMessages.sourceHeading}
          values={{ locale: <Language locale={segment.sourceLocale} show="code" /> }}
        />
      }
    >
      {viewerId === "image" ? (
        <ContentEditorImageFileViewerPane role="source" src={sourceSrc} />
      ) : viewerId === "video" ? (
        <ContentEditorVideoFileViewerPane role="source" src={sourceSrc} />
      ) : officeKind ? (
        <ContentEditorOfficeFileViewerPane
          kind={officeKind}
          role="source"
          src={sourceSrc}
          filename={displayName}
          canEdit={false}
        />
      ) : isPdfViewer ? (
        <ContentEditorPdfFileViewerPane
          role="source"
          filename={displayName}
          src={sourceSrc}
          isLoading={isSegmentTargetLoading}
        />
      ) : stringFile ? (
        <ContentEditorStringFileViewerPane
          role="source"
          src={stringFile.sourceAssetUrl}
          filename={displayName}
          locale={segment.sourceLocale}
          readAnimation={readAnimation}
          onBlockClick={onDocumentBlockClick}
        />
      ) : null}
    </FileViewPane>
  );

  const targetHeading = (
    <FormattedMessage
      {...showingFilesMessages.targetHeading}
      values={{ locale: <Language locale={segment.targetLocale} show="code" /> }}
    />
  );

  return (
    <div className={cn("flex h-full min-h-0 flex-col bg-background", className)}>
      <FileViewHeader>
        <Box
          display="flex"
          width="full"
          minWidth="0"
          flexWrap="wrap"
          alignY="center"
          spacing="1.5u"
        >
          {onPrevious || onNext ? (
            <Column width="content">
              <Row spacing="1u" alignY="center">
                <Button
                  variant="outline"
                  size="icon-xs"
                  onClick={onPrevious}
                  disabled={!hasPreviousSegment || !onPrevious}
                  aria-label={intl.formatMessage(contentEditorFileViewMessages.previousFileAria)}
                >
                  <BackIcon aria-hidden />
                </Button>
                <Button
                  variant="outline"
                  size="icon-xs"
                  onClick={onNext}
                  disabled={!hasNextSegment || !onNext}
                  aria-label={intl.formatMessage(contentEditorFileViewMessages.nextFileAria)}
                >
                  <ForwardIcon aria-hidden />
                </Button>
              </Row>
            </Column>
          ) : null}

          {/* Wide enough for the badges and avatars, so that the buttons wrap instead of covering them. */}
          <div className="min-w-[min(100%,17rem)] flex-1">
            <Row spacing="1u" alignY="center">
              <Box minWidth="0">
                <Title tagName="h2" typographyRole="group-title">
                  <MiddleCutText>{displayName}</MiddleCutText>
                </Title>
              </Box>
              <FileViewLocalePill>
                <LanguageRoute
                  source={segment.sourceLocale}
                  targets={[segment.targetLocale]}
                  show="code"
                />
              </FileViewLocalePill>
              {/* The status of the selected string says nothing about a file of many. */}
              {!officeSegments &&
              !stringFile &&
              shouldShowSegmentStatusBadge(segment.status, segment.isHidden) ? (
                <SegmentStatusBadge status={segment.status} />
              ) : null}
              {isMediaViewer && segment.sourceOutdated ? (
                <ContentEditorSourceChangedBadge file />
              ) : null}
              {segment.isHidden ? <ContentEditorHiddenStringBadge /> : null}
              {segment.isLocked ? <ContentEditorLockedStringBadge /> : null}
              {segment.outsideTask && !segment.isLocked ? <ContentEditorOutsideTaskBadge /> : null}
              {segment.sourceReviewPending ? <ContentEditorSourceReviewBadge /> : null}
              {isWholeDocument ? (
                <ContentEditorPresenceDocumentAvatars
                  fileId={segment.id}
                  targetLocale={segment.targetLocale}
                />
              ) : (
                <ContentEditorPresenceRowAvatars
                  segmentId={selectedSegmentId}
                  targetLocale={segment.targetLocale}
                />
              )}
            </Row>
          </div>

          <Column width="containedContent">
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              {/* What it says changes, so it stands where that moves no button: before them where they
                  end the header, and after them where they start a line of their own. */}
              {isDocumentViewer || officeKind ? (
                // oxlint-disable-next-line hyperlocalise/no-raw-html -- no layout component sets an order
                <div ref={setSaveActionsContainer} className="max-sm:order-last" />
              ) : null}
              {viewerId || stringFile ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  // A button that switches between two copies says which one it shows next.
                  aria-pressed={showsOneCopy ? undefined : sourcePaneVisible}
                  onClick={toggleSourcePane}
                >
                  {isSourceShown && !showsOneCopy ? (
                    <EyeSlashIcon data-icon="inline-start" aria-hidden />
                  ) : (
                    <EyeIcon data-icon="inline-start" aria-hidden />
                  )}
                  <SteadyLabel shown={isSourceShown ? 1 : 0}>
                    {sourceToggleMessages.map((message) => (
                      <FormattedMessage key={message.id} {...message} />
                    ))}
                  </SteadyLabel>
                </Button>
              ) : null}
              {!isMediaViewer && hasTargetFileActions ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={intl.formatMessage(
                          contentEditorFileViewMessages.documentActions,
                        )}
                      />
                    }
                  >
                    <DotsThreeIcon aria-hidden />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuGroup>
                      {onRegenerate ? (
                        <DropdownMenuItem
                          disabled={isImageBusy}
                          onClick={() => ui.setFileViewGenerateDialogOpen(true)}
                        >
                          <FormattedMessage
                            {...(hasTarget
                              ? fileGenerateDialogMessages.regenerate
                              : fileGenerateDialogMessages.generate)}
                          />
                        </DropdownMenuItem>
                      ) : null}
                      {onUpload && uploadAccept ? (
                        <DropdownMenuItem
                          disabled={isImageBusy}
                          onClick={() => uploadInputRef.current?.click()}
                        >
                          <FormattedMessage {...contentEditorFileViewMessages.uploadFile} />
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {onApprove ? (
                <Button
                  variant="default"
                  size="xs"
                  pending={isApproving}
                  disabled={
                    !canTriggerApprove ||
                    (isDocumentViewer && documentReviewBlocked) ||
                    (viewerId === "image" && imageLayersDirty) ||
                    (viewerId === "video" && videoDirty)
                  }
                  onClick={onApprove}
                >
                  {resolvedPrimaryActionLabel}
                </Button>
              ) : null}
            </Row>
          </Column>
        </Box>
      </FileViewHeader>
      {/* An image or a video says so in its own panel. */}
      {needsReviewer && !isMediaViewer ? (
        <Box flexSize="fixed" border="bottom" padding="1.5u">
          <AskReviewerNote />
        </Box>
      ) : null}
      {/* Over the preview: a line above it would push it down, and up again when the upload ends. */}
      <Box position="relative" flexSize="fixed">
        <div className="absolute end-3 top-3 z-20 flex w-[min(100%-1.5rem,24rem)] flex-col gap-2 *:rounded-xl *:bg-background *:shadow-floating">
          {sending?.documentKey === documentKey ? (
            <Box entrance="fade">
              <FileRow file={sending.file} progress={uploads.progress.get(sending.file)} />
            </Box>
          ) : null}
          {uploadFailure.notice ? <Box entrance="fade">{uploadFailure.notice}</Box> : null}
        </div>
      </Box>

      <ContentEditorPanelErrorBoundary
        scope="editor"
        className="flex-1"
        resetKeys={[segment.id, segment.targetLocale, viewerId]}
      >
        {viewerId === "image" ? (
          <ContentEditorWorkspaceImage
            key={`${segment.id}:${sourceSrc}:${segment.targetLocale}`}
            segmentId={segment.id}
            canAskAgent={canAskAgent}
            sourceSrc={sourceSrc}
            targetSrc={targetSrc}
            sourceLocale={segment.sourceLocale}
            targetLocale={segment.targetLocale}
            sourcePaneVisible={sourcePaneVisible}
            canEdit={canEdit}
            needsReviewer={needsReviewer}
            isBusy={isImageBusy}
            isGenerating={isImageGenerating}
            isLoading={isSegmentTargetLoading}
            actions={hasTargetFileActions ? targetFileActions : null}
            languages={pictureLanguages}
            views={pictureViews}
            onDirtyChange={setImageLayersDirty}
            onRegenerate={onRegenerate}
            onEdit={onEditImage}
            isApproved={segment.status === "reviewed"}
            onSourcePaneVisibleChange={(visible) => ui.setFileViewSourcePaneVisible(visible)}
          />
        ) : viewerId === "video" ? (
          <ContentEditorWorkspaceVideo
            key={`${segment.id}:${sourceSrc}:${segment.targetLocale}`}
            segmentId={segment.id}
            canAskAgent={canAskAgent}
            sourceSrc={sourceSrc}
            targetSrc={targetSrc}
            sourceLocale={segment.sourceLocale}
            targetLocale={segment.targetLocale}
            sourcePaneVisible={sourcePaneVisible}
            canEdit={canEdit}
            needsReviewer={needsReviewer}
            isBusy={isImageBusy}
            isLoading={isSegmentTargetLoading}
            actions={hasTargetFileActions ? targetFileActions : null}
            languages={pictureLanguages}
            views={pictureViews}
            onDirtyChange={setVideoDirty}
            onRegenerate={onRegenerate}
          />
        ) : viewerId === "html" ? (
          <ContentEditorHtmlEditorPane
            // A saved string changes the generated file: load it again.
            key={`${segment.id}:${savedTranslationsRevision}`}
            documentKey={documentKey}
            sourceSrc={sourceSrc}
            targetSrc={targetSrc}
            filename={displayName}
            sourceLocale={segment.sourceLocale}
            targetLocale={segment.targetLocale}
            isLoading={isSegmentTargetLoading}
            canEdit={canEdit}
            splitView={sourcePaneVisible}
            onSave={onUpload ? saveFile : undefined}
            staleFile={staleFile}
            onStaleFileResolved={clearStaleFile}
            saveActionsContainer={saveActionsContainer}
            onReviewBlockedChange={setDocumentReviewBlocked}
            onBlockClick={onDocumentBlockClick}
            presence={documentPresence}
            toPreviewSrcDoc={hubspotEmailPreviewSrcDoc}
          />
        ) : isDocumentViewer ? (
          <ContentEditorDocumentEditorPane
            key={`${segment.id}:${savedTranslationsRevision}`}
            documentKey={documentKey}
            sourceSrc={sourceSrc}
            targetSrc={targetSrc}
            filename={displayName}
            sourceLocale={segment.sourceLocale}
            targetLocale={segment.targetLocale}
            isLoading={isSegmentTargetLoading}
            canEdit={canEdit}
            splitView={sourcePaneVisible}
            onSave={onUpload ? saveFile : undefined}
            staleFile={staleFile}
            onStaleFileResolved={clearStaleFile}
            saveActionsContainer={saveActionsContainer}
            onReviewBlockedChange={setDocumentReviewBlocked}
            selectionAi={selectionAi}
            assistant={documentAssistant}
            onBlockClick={onDocumentBlockClick}
            presence={documentPresence}
            renderAddToGlossary={({ glossary, sourceTerm, targetTerm, onAdded, onClose }) => (
              <ContentEditorWorkspaceAddToGlossary
                key={`${sourceTerm}\n${targetTerm}`}
                {...glossary}
                sourceLocale={segment.sourceLocale}
                targetLocale={segment.targetLocale}
                sourceTerm={sourceTerm}
                targetTerm={targetTerm}
                onClose={onClose}
                onAdded={onAdded}
              />
            )}
          />
        ) : officeSegments && (isPdfViewer || officeKind) ? (
          <FileViewWorkspace>
            <FileViewWorkspaceContent>
              <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
                <Columns
                  spacing="3u"
                  height="full"
                  alignY="stretch"
                  align="start"
                  collapseBelow="large"
                >
                  <Column width="1/2">
                    <FileViewFields>
                      <ContentEditorOfficeSegmentFieldsPane
                        {...officeSegments}
                        onSaveDrafts={async (segmentIds) => {
                          await officeSegments.onSaveDrafts(segmentIds);
                          setSavedDraftsRevision((revision) => revision + 1);
                        }}
                      />
                    </FileViewFields>
                  </Column>
                  <Column width="1/2">
                    <FileViewPaneColumn>
                      {isSourceShown ? (
                        sourcePane
                      ) : (
                        <FileViewPane title={targetHeading} size="page">
                          {officeKind ? (
                            <ContentEditorOfficeFileViewerPane
                              kind={officeKind}
                              role="target"
                              src={withPreviewRevision(targetSrc, previewRevision)}
                              seedSrc={sourceSrc}
                              filename={displayName}
                              isLoading={isSegmentTargetLoading}
                              canEdit={false}
                            />
                          ) : (
                            <ContentEditorPdfFileViewerPane
                              role="target"
                              filename={displayName}
                              src={withPreviewRevision(targetSrc, previewRevision)}
                              seedSrc={sourceSrc}
                              isLoading={isSegmentTargetLoading}
                            />
                          )}
                        </FileViewPane>
                      )}
                    </FileViewPaneColumn>
                  </Column>
                </Columns>
              </Box>
            </FileViewWorkspaceContent>
          </FileViewWorkspace>
        ) : !officeKind && !stringFile ? (
          <FileViewUnsupportedPreview />
        ) : (
          <FileViewWorkspace>
            <FileViewWorkspaceContent>
              <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
                <Columns
                  spacing="3u"
                  height="full"
                  alignY="stretch"
                  align="start"
                  collapseBelow="large"
                >
                  {sourcePaneVisible ? (
                    <Column width="1/2">
                      <FileViewPaneColumn>{sourcePane}</FileViewPaneColumn>
                    </Column>
                  ) : null}
                  <Column width={sourcePaneVisible ? "1/2" : "fluid"}>
                    <FileViewPaneColumn>
                      <FileViewPane title={targetHeading}>
                        {officeKind ? (
                          <ContentEditorOfficeFileViewerPane
                            key={documentKey}
                            kind={officeKind}
                            role="target"
                            src={targetSrc}
                            seedSrc={sourceSrc}
                            filename={displayName}
                            isLoading={isSegmentTargetLoading}
                            canEdit={canEdit}
                            isBusy={isImageBusy}
                            onSave={onUpload ? saveFile : undefined}
                            staleFile={staleFile}
                            onStaleFileResolved={clearStaleFile}
                            saveActionsContainer={saveActionsContainer}
                          />
                        ) : stringFile ? (
                          <ContentEditorStringFileViewerPane
                            role="target"
                            src={withPreviewRevision(
                              stringFile.targetAssetUrl,
                              savedTranslationsRevision,
                            )}
                            filename={displayName}
                            locale={segment.targetLocale}
                            readAnimation={readAnimation}
                            onBlockClick={onDocumentBlockClick}
                          />
                        ) : null}
                      </FileViewPane>
                    </FileViewPaneColumn>
                  </Column>
                </Columns>
              </Box>
            </FileViewWorkspaceContent>
          </FileViewWorkspace>
        )}
      </ContentEditorPanelErrorBoundary>
      {canEdit && !isMediaViewer && onUpload && uploadAccept ? (
        <input
          ref={uploadInputRef}
          type="file"
          accept={uploadAccept}
          className="sr-only"
          aria-label={intl.formatMessage(contentEditorFileViewMessages.uploadFile)}
          disabled={isImageBusy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadPickedFile(file);
            event.currentTarget.value = "";
          }}
        />
      ) : null}
      {onRegenerate && !isMediaViewer ? (
        <ContentEditorFileGenerateDialog
          open={generateDialogOpen}
          onOpenChange={(open) => ui.setFileViewGenerateDialogOpen(open)}
          mode={generateMode}
          viewerId={viewerId}
          isSubmitting={isImageBusy}
          onSubmit={handleGenerateSubmit}
          describeRefusal={describeRefusal}
          aiCost={generateCost}
        />
      ) : null}
    </div>
  );
});
