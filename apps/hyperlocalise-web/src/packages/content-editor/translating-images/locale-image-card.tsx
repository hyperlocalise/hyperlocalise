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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { ImageIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useIntl } from "react-intl";

import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { ImageGenerationLoadingCard } from "@/components/ui/image-generation-loading-card";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { useImageGenerationReveal } from "@/components/ui/use-image-generation-reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { contentEditorStaleFileNoticeMessages } from "@/packages/content-editor/working-together/stale-file-notice.messages";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { ContentEditorSourceChangedBadge } from "@/packages/strings/describing-strings/source-changed-badge";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { ContentEditorImageEditActions } from "@/packages/content-editor/editing-images/image-edit-actions";
import { ContentEditorImageEditOverlay } from "@/packages/content-editor/editing-images/image-edit-overlay";
import { ContentEditorImageEditStore } from "@/packages/content-editor/editing-images/image-edit-store";
import { imageEditMessages } from "@/packages/content-editor/editing-images/image-edit.messages";
import { AskReviewerNote } from "@/packages/content-editor/translating-media/ask-reviewer-note";
import { multilingualImageGalleryMessages as messages } from "./image-gallery.messages";
import type { ImageEditDrawing } from "@/packages/content-editor/editing-images/image-edit-drawing";
import type { ContentEditorImageGenerationStore } from "./image-generation-store";
import { multilingualMessages } from "@/packages/content-editor/translating-all-languages/all-languages.messages";
import { savedStatusMessages } from "@/packages/strings/describing-strings/saved-status.messages";

import type {
  ContentEditorSavedTranslation,
  ContentEditorSavedTranslationState,
} from "@/packages/content-editor/translating-all-languages/all-languages";
import {
  GalleryCard,
  HTTP_URL_PATTERN,
  ImageFrame,
  PreviewFrame,
} from "./showing-images/image-card";

/** The saved image of one string in one language. */
export interface ContentEditorSavedImage extends ContentEditorSavedTranslation {
  targetAssetUrl?: string | null;
  /** The image was made from an earlier source image. */
  sourceOutdated?: boolean;
}

/** What the gallery tells the card of each language. */
export interface ContentEditorLocaleImageNeeds {
  segment: ContentEditorSegment;
  locale: string;
  aspectRatio: number;
  sourceSize: { width: number; height: number } | null;
  generations: ContentEditorImageGenerationStore;
  editStore: ContentEditorImageEditStore;
  onGenerate?: (options?: { force?: boolean }) => void;
  /** Runs an AI edit on the locale's current image (`imageSrc`). */
  onEdit?: (imageSrc: string, drawing: ImageEditDrawing, options?: { force?: boolean }) => void;
  /** Without it, an approved image stays as it is and the card says to ask a reviewer. */
  canReplaceApproved?: boolean;
  onOpenTranslation?: () => void;
}

/** A string's image in one language, with what can be done with it. */
export const ContentEditorLocaleImageCard = observer(function ContentEditorLocaleImageCard({
  segment,
  locale,
  aspectRatio,
  sourceSize,
  generations,
  editStore,
  onGenerate: generate,
  onEdit: edit,
  canReplaceApproved = true,
  onOpenTranslation,
  saved,
  aiCreditExhaustedText,
}: ContentEditorLocaleImageNeeds & {
  saved: ContentEditorSavedTranslationState<ContentEditorSavedImage>;
  /** Says that the workspace has no AI credit left. */
  aiCreditExhaustedText: string;
}) {
  const intl = useIntl();
  const generation = generations.get(segment.id, locale);
  // What waits on confirming that an approved image may be replaced.
  const [pendingApproved, setPendingApproved] = useState<
    { kind: "regenerate" } | { kind: "edit"; imageSrc: string; drawing: ImageEditDrawing } | null
  >(null);
  const [lastAction, setLastAction] = useState<"generate" | "edit">("generate");
  const target = saved.data;
  const targetSrc =
    target?.targetAssetUrl ?? (target && HTTP_URL_PATTERN.test(target.text) ? target.text : null);
  const language = formatLocaleDisplayName(intl, locale);
  const isGenerating = generation?.isRunning === true;
  const generationReveal = useImageGenerationReveal({
    generating: isGenerating,
    src: targetSrc,
    failed: generation?.status === "failed",
  });
  const isApproved = Boolean(target?.isApproved);
  const needsReviewer = isApproved && !canReplaceApproved;
  const onGenerate = needsReviewer ? undefined : generate;
  const onEdit = needsReviewer ? undefined : edit;
  const drawingTool = editStore.toolFor(segment.id, locale);

  const runGenerate = (options?: { force?: boolean }) => {
    setLastAction("generate");
    onGenerate?.(options);
  };
  const runEdit = (imageSrc: string, drawing: ImageEditDrawing, options?: { force?: boolean }) => {
    setLastAction("edit");
    onEdit?.(imageSrc, drawing, options);
  };
  const requestEdit = (drawing: ImageEditDrawing) => {
    if (!targetSrc) return;
    if (isApproved) {
      setPendingApproved({ kind: "edit", imageSrc: targetSrc, drawing });
      return;
    }
    runEdit(targetSrc, drawing);
  };

  let body: ReactNode;
  if (generationReveal.showLoader) {
    body = (
      <ImageGenerationLoadingCard
        width={sourceSize?.width}
        height={sourceSize?.height}
        startedAt={generation?.startedAt}
        revealSrc={generationReveal.revealSrc}
        revealAlt={intl.formatMessage(messages.imageAlt, { language })}
        onRevealComplete={generationReveal.onRevealComplete}
        shape="control"
      />
    );
  } else if (saved.isPending) {
    body = <Skeleton shape="control" width="full" aspectRatio={aspectRatio} />;
  } else if (saved.isError && target === undefined) {
    body = (
      <ImageFrame aspectRatio={aspectRatio}>
        <Box
          display="flex"
          flexDirection="column"
          alignY="center"
          spacing="1u"
          paddingX="2u"
          textAlign="center"
          textSize="small"
          textTone="subtle"
        >
          <Text tagName="span" size="inherit">
            {intl.formatMessage(multilingualMessages.failed)}
          </Text>
          <Button size="xs" variant="outline" onClick={() => void saved.refetch()}>
            {intl.formatMessage(multilingualMessages.retry)}
          </Button>
        </Box>
      </ImageFrame>
    );
  } else if (targetSrc) {
    const alt = intl.formatMessage(messages.imageAlt, { language });
    body = drawingTool ? (
      <ImageFrame aspectRatio={aspectRatio}>
        {/* CAT asset URLs are session-authenticated API paths */}
        <img src={targetSrc} alt={alt} className="size-full object-contain" draggable={false} />
        <ContentEditorImageEditOverlay store={editStore} tool={drawingTool} />
      </ImageFrame>
    ) : (
      <PreviewFrame src={targetSrc} alt={alt} aspectRatio={aspectRatio} />
    );
  } else {
    body = (
      <ImageFrame aspectRatio={aspectRatio}>
        <Box
          display="flex"
          flexDirection="column"
          alignY="center"
          spacing="1u"
          paddingX="2u"
          textAlign="center"
          textSize="small"
          textTone="subtle"
        >
          <ImageIcon className="size-6" aria-hidden />
          <Text tagName="span" size="inherit">
            {intl.formatMessage(messages.missing)}
          </Text>
        </Box>
      </ImageFrame>
    );
  }

  return (
    <>
      <ContentEditorPresenceField segmentIds={[segment.id]} targetLocale={locale}>
        <GalleryCard
          locale={locale}
          badge={
            !isGenerating && (isApproved || target?.sourceOutdated) ? (
              <Row spacing="0.5u" alignY="center" width="auto">
                {target?.sourceOutdated ? <ContentEditorSourceChangedBadge file /> : null}
                {isApproved ? (
                  <StatusBadge status="done">
                    {intl.formatMessage(savedStatusMessages.approved)}
                  </StatusBadge>
                ) : null}
              </Row>
            ) : null
          }
          footer={
            <Box width="full">
              <ContentEditorImageEditActions
                store={editStore}
                segmentId={segment.id}
                locale={locale}
                language={language}
                hasImage={Boolean(targetSrc)}
                busy={isGenerating || saved.isPending}
                canEdit={Boolean(onEdit)}
                onGenerate={
                  onGenerate
                    ? () => {
                        if (isApproved) {
                          setPendingApproved({ kind: "regenerate" });
                          return;
                        }
                        runGenerate();
                      }
                    : undefined
                }
                onEditCopy={onOpenTranslation}
                onRemoveBackground={() => requestEdit({ kind: "removeBackground" })}
                onApply={() => {
                  const taken = editStore.takeDrawing();
                  if (taken) requestEdit(taken.drawing);
                }}
              />
            </Box>
          }
        >
          {body}
          {needsReviewer && (generate || edit) ? <AskReviewerNote /> : null}
          {generation?.status === "failed" ? (
            <Text role="alert" size="xsmall" tone="critical">
              {generation.aiCreditExhausted
                ? aiCreditExhaustedText
                : intl.formatMessage(
                    generation.imageChanged
                      ? contentEditorStaleFileNoticeMessages.imageEditRefused
                      : lastAction === "edit"
                        ? imageEditMessages.editError
                        : messages.generationError,
                  )}
            </Text>
          ) : null}
        </GalleryCard>
      </ContentEditorPresenceField>
      <ConfirmDialog
        open={pendingApproved !== null}
        onOpenChange={(open) => {
          if (!open) setPendingApproved(null);
        }}
        title={intl.formatMessage(
          pendingApproved?.kind === "edit"
            ? imageEditMessages.editApprovedTitle
            : messages.regenerateApprovedTitle,
          { language },
        )}
        description={intl.formatMessage(
          pendingApproved?.kind === "edit"
            ? imageEditMessages.editApprovedDescription
            : messages.regenerateApprovedDescription,
        )}
        cancelLabel={intl.formatMessage(messages.cancel)}
        confirmLabel={intl.formatMessage(
          pendingApproved?.kind === "edit"
            ? imageEditMessages.editApprovedConfirm
            : messages.regenerateApprovedConfirm,
        )}
        icon={UnicornIcon}
        onConfirm={() => {
          const pending = pendingApproved;
          setPendingApproved(null);
          if (pending?.kind === "edit") {
            runEdit(pending.imageSrc, pending.drawing, { force: true });
          } else {
            runGenerate({ force: true });
          }
        }}
      />
    </>
  );
});
