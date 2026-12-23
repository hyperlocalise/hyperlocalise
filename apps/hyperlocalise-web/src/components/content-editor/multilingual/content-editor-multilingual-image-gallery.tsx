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
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useContentEditorLiveLocales } from "@/components/content-editor/project-file/live-sync/content-editor-live-sync-context";
import { CheckIcon, ImageIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useIntl } from "react-intl";

import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ImageGenerationLoadingCard } from "@/components/ui/image-generation-loading-card";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { useImageGenerationReveal } from "@/components/ui/use-image-generation-reveal";
import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useContentEditorSegmentTarget } from "@/components/content-editor/project-file/use-content-editor-segment-target";
import { ContentEditorPresenceField } from "@/components/content-editor/presence/content-editor-presence-field";
import { ContentEditorSegmentKeyMeta } from "@/components/content-editor/segment/content-editor-segment-key-meta";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { useImageNaturalSize } from "@/components/content-editor/shared/use-image-natural-size";
import { isCatImageFileSegment } from "@/components/content-editor/workspace/content-editor-file-view-capabilities";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import type { ContentEditorImageGenerationStore } from "./content-editor-image-generation-store";
import type { ContentEditorMultilingualConfig } from "./content-editor-multilingual-table";
import { ContentEditorImageEditActions } from "./image-edit/content-editor-image-edit-actions";
import {
  imageEditRequest,
  prepareImageEdit,
  type ImageEditDrawing,
} from "./image-edit/content-editor-image-edit-canvas";
import { ContentEditorImageEditOverlay } from "./image-edit/content-editor-image-edit-overlay";
import { ContentEditorImageEditStore } from "./image-edit/content-editor-image-edit-store";
import { imageEditMessages } from "./image-edit/content-editor-image-edit.messages";
import { multilingualImageGalleryMessages as messages } from "./content-editor-multilingual-image-gallery.messages";
import { multilingualMessages } from "./content-editor-multilingual.messages";

const DEFAULT_ASPECT_RATIO = 4 / 3;
const HTTP_URL_PATTERN = /^https?:\/\//i;

function sourceImageSrc(segment: ContentEditorSegment) {
  if (segment.sourceAssetUrl) return segment.sourceAssetUrl;
  return segment.contentKind === "image_url" && HTTP_URL_PATTERN.test(segment.sourceText)
    ? segment.sourceText
    : null;
}

function ImageFrame({ aspectRatio, children }: { aspectRatio: number; children: ReactNode }) {
  return (
    <div
      className="relative flex w-full items-center justify-center overflow-hidden rounded-lg border border-border-faint bg-muted-faint"
      style={{ aspectRatio }}
    >
      {children}
    </div>
  );
}

function PreviewFrame({
  src,
  alt,
  aspectRatio,
}: {
  src: string;
  alt: string;
  aspectRatio: number;
}) {
  return (
    <ImageLightbox
      alt={alt}
      imageUrl={src}
      triggerClassName="rounded-lg"
      trigger={
        <ImageFrame aspectRatio={aspectRatio}>
          {/* CAT asset URLs are session-authenticated API paths */}
          <img src={src} alt={alt} loading="lazy" className="size-full object-contain" />
        </ImageFrame>
      }
    />
  );
}

function GalleryCard({
  locale,
  badge,
  children,
  footer,
}: {
  locale: string;
  badge?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const intl = useIntl();
  return (
    <Box
      tagName="article"
      display="flex"
      minWidth="0"
      flexDirection="column"
      spacing="1.5u"
      borderRadius="panel"
      border="standard"
      borderTone="faint"
      background="surface"
      padding="1.5u"
      shadow="resting"
    >
      <header className="flex min-h-8 items-center justify-between gap-2">
        <Box minWidth="0">
          <Title tagName="h3" lineClamp={1} size="xxsmall" weight="medium" tone="content">
            {formatLocaleDisplayName(intl, locale)}
          </Title>
          <Text font="mono" size="xsmall" tone="subtle">
            {locale}
          </Text>
        </Box>
        {badge}
      </header>
      {children}
      {footer ? (
        <Row tagName="footer" spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {footer}
        </Row>
      ) : null}
    </Box>
  );
}

const LocaleImageCard = observer(function LocaleImageCard({
  config,
  segment,
  locale,
  aspectRatio,
  sourceSize,
  generations,
  editStore,
  onGenerate,
  onEdit,
  onOpenTranslation,
}: {
  config: ContentEditorMultilingualConfig;
  segment: ContentEditorSegment;
  locale: string;
  aspectRatio: number;
  sourceSize: { width: number; height: number } | null;
  generations: ContentEditorImageGenerationStore;
  editStore: ContentEditorImageEditStore;
  onGenerate?: (options?: { force?: boolean }) => void;
  /** Runs an AI edit on the locale's current image (`imageSrc`). */
  onEdit?: (imageSrc: string, drawing: ImageEditDrawing, options?: { force?: boolean }) => void;
  onOpenTranslation?: () => void;
}) {
  const intl = useIntl();
  const generation = generations.get(segment.id, locale);
  // What waits on confirming that an approved image may be replaced.
  const [pendingApproved, setPendingApproved] = useState<
    { kind: "regenerate" } | { kind: "edit"; imageSrc: string; drawing: ImageEditDrawing } | null
  >(null);
  const [lastAction, setLastAction] = useState<"generate" | "edit">("generate");
  const identity = config.identities?.get(segment.id);
  const query = useContentEditorSegmentTarget({
    organizationSlug: config.organizationSlug,
    projectId: config.projectId,
    sourcePath: identity?.sourcePath || segment.sourcePath || config.sourcePath,
    externalResourceId: identity?.externalResourceId ?? config.externalResourceId,
    resourceType: identity?.resourceType ?? config.resourceType,
    targetLocale: locale,
    externalStringId: segment.id,
    priority: false,
  });
  const target = query.data;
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
        className="rounded-lg"
      />
    );
  } else if (query.isPending) {
    body = <Skeleton shape="control" width="full" aspectRatio={aspectRatio} />;
  } else if (query.isError && target === undefined) {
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
          <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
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
          <ImageIcon className="size-6 opacity-60" aria-hidden />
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
            isApproved && !isGenerating ? (
              <Badge variant="outline" className="font-normal">
                <CheckIcon className="size-3 text-primary" aria-hidden />
                {intl.formatMessage(multilingualMessages.approved)}
              </Badge>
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
                busy={isGenerating || query.isPending}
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
          {generation?.status === "failed" ? (
            <Text role="alert" size="xsmall" tone="critical">
              {intl.formatMessage(
                generation.aiCreditExhausted
                  ? aiCreditExhaustedMessages.exhausted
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

const SegmentImageGallery = observer(function SegmentImageGallery({
  config,
  segment,
  locales,
  showKey,
  generations,
  editStore,
  onGenerate,
  onEdit,
  onOpenTranslation,
}: {
  config: ContentEditorMultilingualConfig;
  segment: ContentEditorSegment;
  locales: readonly string[];
  showKey: boolean;
  generations: ContentEditorImageGenerationStore;
  editStore: ContentEditorImageEditStore;
  onGenerate?: (
    segment: ContentEditorSegment,
    locale: string,
    options?: { force?: boolean },
  ) => void;
  onEdit?: (
    segment: ContentEditorSegment,
    locale: string,
    imageSrc: string,
    drawing: ImageEditDrawing,
    options?: { force?: boolean },
  ) => void;
  onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
}) {
  const intl = useIntl();
  const sourceSrc = sourceImageSrc(segment);
  const sourceSize = useImageNaturalSize(sourceSrc);
  const aspectRatio = sourceSize ? sourceSize.width / sourceSize.height : DEFAULT_ASPECT_RATIO;
  const canGenerate = Boolean(onGenerate) && config.canEdit !== false && !segment.isLocked;
  const canEditImage = Boolean(onEdit) && config.canEdit !== false && !segment.isLocked;

  return (
    <Rows tagName="section" spacing="1.5u">
      {showKey ? (
        <ContentEditorSegmentKeyMeta segmentKey={segment.key} sourcePath={segment.sourcePath} />
      ) : null}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
        <Box tagName="li" minWidth="0">
          <GalleryCard
            locale={config.sourceLocale}
            badge={
              <Badge variant="secondary" className="font-normal">
                {intl.formatMessage(messages.original)}
              </Badge>
            }
          >
            {sourceSrc ? (
              <PreviewFrame
                src={sourceSrc}
                alt={intl.formatMessage(messages.imageAlt, {
                  language: formatLocaleDisplayName(intl, config.sourceLocale),
                })}
                aspectRatio={aspectRatio}
              />
            ) : (
              <ImageFrame aspectRatio={aspectRatio}>
                <ImageIcon className="size-6 text-muted-foreground opacity-60" aria-hidden />
              </ImageFrame>
            )}
          </GalleryCard>
        </Box>
        {locales.map((locale) => (
          <Box tagName="li" key={locale} minWidth="0">
            <LocaleImageCard
              config={config}
              segment={segment}
              locale={locale}
              aspectRatio={aspectRatio}
              sourceSize={sourceSize}
              generations={generations}
              editStore={editStore}
              onGenerate={
                canGenerate && sourceSrc
                  ? (options) => onGenerate?.(segment, locale, options)
                  : undefined
              }
              onEdit={
                canEditImage
                  ? (imageSrc, drawing, options) =>
                      onEdit?.(segment, locale, imageSrc, drawing, options)
                  : undefined
              }
              onOpenTranslation={
                onOpenTranslation ? () => onOpenTranslation(segment, locale) : undefined
              }
            />
          </Box>
        ))}
      </ul>
    </Rows>
  );
});

export const ContentEditorMultilingualImageGallery = observer(
  function ContentEditorMultilingualImageGallery({
    config,
    segments,
    isLoading = false,
    hasMore = false,
    isLoadingMore = false,
    onLoadMore,
    onOpenTranslation,
    generations,
  }: {
    config: ContentEditorMultilingualConfig;
    segments: ContentEditorSegment[];
    isLoading?: boolean;
    hasMore?: boolean;
    isLoadingMore?: boolean;
    onLoadMore?: () => void;
    onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
    generations: ContentEditorImageGenerationStore;
  }) {
    const intl = useIntl();
    const [hiddenLocales, setHiddenLocales] = useState<ReadonlySet<string>>(() => new Set());
    const locales = useMemo(() => [...new Set(config.targetLocales)], [config.targetLocales]);
    const visibleLocales = useMemo(
      () => locales.filter((locale) => !hiddenLocales.has(locale)),
      [locales, hiddenLocales],
    );
    useContentEditorLiveLocales(visibleLocales);
    const { onRegenerateImage, onEditImage } = config;
    const [editStore] = useState(() => new ContentEditorImageEditStore());
    const imageSegments = useMemo(
      () =>
        segments.filter((segment) =>
          isCatImageFileSegment({
            sourcePath: segment.sourcePath,
            contentKind: segment.contentKind,
          }),
        ),
      [segments],
    );
    const generate = useCallback(
      async (segment: ContentEditorSegment, locale: string, options?: { force?: boolean }) => {
        if (!onRegenerateImage) return;
        await generations.run(segment.id, locale, (signal) =>
          onRegenerateImage(segment, locale, { ...options, signal }),
        );
      },
      [generations, onRegenerateImage],
    );
    const edit = useCallback(
      async (
        segment: ContentEditorSegment,
        locale: string,
        imageSrc: string,
        drawing: ImageEditDrawing,
        options?: { force?: boolean },
      ) => {
        if (!onEditImage) return;
        await generations.run(segment.id, locale, async (signal) => {
          const response = await fetch(imageSrc, { signal });
          if (!response.ok) throw new Error("Could not load the image to edit");
          const { image, mask, references } = await prepareImageEdit(
            await response.blob(),
            drawing,
          );
          await onEditImage(segment, locale, {
            request: imageEditRequest(drawing),
            image,
            mask,
            references,
            force: options?.force,
            signal,
          });
        });
      },
      [generations, onEditImage],
    );
    const runningCount = generations.runningCount;

    return (
      <Box
        tagName="section"
        flexSize="fill"
        display="flex"
        height="full"
        flexDirection="column"
        overflow="hidden"
        background="canvas"
      >
        <Box
          display="flex"
          flexSize="fixed"
          alignY="center"
          alignX="spaceBetween"
          spacing="1.5u"
          border="bottom"
          paddingX="1.5u"
          paddingY="1u"
        >
          <Text lineClamp={1} size="xsmall" tone="subtle">
            {intl.formatMessage(messages.hint)}
          </Text>
          <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
                {intl.formatMessage(multilingualMessages.languages)}{" "}
                <Text tagName="span" numeric="tabular" size="inherit">
                  {visibleLocales.length}
                </Text>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  {locales.map((locale) => (
                    <DropdownMenuCheckboxItem
                      key={locale}
                      checked={!hiddenLocales.has(locale)}
                      onCheckedChange={(checked) => {
                        setHiddenLocales((previous) => {
                          const next = new Set(previous);
                          if (checked) next.delete(locale);
                          else next.add(locale);
                          return next;
                        });
                      }}
                    >
                      {formatLocaleDisplayName(intl, locale)}{" "}
                      <Text tagName="span" tone="subtle" size="inherit">
                        {locale}
                      </Text>
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Box>
        </Box>
        <div
          className="min-h-0 flex-1 overflow-y-auto bg-muted-faint scrollbar-gutter-both"
          role="region"
          aria-label={intl.formatMessage(messages.title)}
          aria-busy={isLoading}
        >
          {imageSegments.length === 0 ? (
            <Box tagName="p" role="status" padding="3u" textSize="small" textTone="subtle">
              {intl.formatMessage(
                isLoading ? multilingualMessages.loading : multilingualMessages.empty,
              )}
            </Box>
          ) : (
            <div className="mx-auto flex max-w-[96rem] flex-col gap-8 p-4 sm:p-6">
              {imageSegments.map((segment) => (
                <SegmentImageGallery
                  key={segment.id}
                  config={config}
                  segment={segment}
                  locales={visibleLocales}
                  showKey={imageSegments.length > 1}
                  generations={generations}
                  editStore={editStore}
                  onEdit={
                    onEditImage
                      ? (nextSegment, locale, imageSrc, drawing, options) =>
                          void edit(nextSegment, locale, imageSrc, drawing, options)
                      : undefined
                  }
                  onGenerate={
                    onRegenerateImage
                      ? (nextSegment, locale, options) =>
                          void generate(nextSegment, locale, options)
                      : undefined
                  }
                  onOpenTranslation={onOpenTranslation}
                />
              ))}
            </div>
          )}
        </div>
        {runningCount > 0 || hasMore ? (
          <div className="flex min-h-10 shrink-0 items-center justify-between gap-3 border-t px-3 py-1 text-xs text-muted-foreground">
            <Text tagName="span" size="inherit" role="status">
              {runningCount > 0
                ? intl.formatMessage(messages.generatingCount, { count: runningCount })
                : null}
            </Text>
            {hasMore ? (
              <Button
                size="sm"
                variant="ghost"
                pending={isLoadingMore}
                pendingLabel={intl.formatMessage(multilingualMessages.loading)}
                disabled={isLoading}
                onClick={onLoadMore}
              >
                {intl.formatMessage(multilingualMessages.more)}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Box>
    );
  },
);
