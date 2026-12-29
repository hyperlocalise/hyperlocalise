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
import { useMemo, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { Skeleton } from "@/components/ui/skeleton";
import { useContentEditorLiveLocales } from "@/packages/content-editor/working-together/live-editing";
import { ImageIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { AiCostLine, type AiCost } from "@/components/ui/ai-cost";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { ContentEditorSegmentKeyMeta } from "@/packages/strings/describing-strings/string-key";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { useImageNaturalSize } from "@/packages/content-editor/showing-files/use-image-natural-size";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { prepareImageEdit } from "@/packages/content-editor/editing-images/image-edit-canvas";
import { ContentEditorImageEditStore } from "@/packages/content-editor/editing-images/image-edit-store";
import { multilingualImageGalleryMessages as messages } from "./image-gallery.messages";
import type { ImageEditDrawing } from "@/packages/content-editor/editing-images/image-edit-drawing";
import type { ContentEditorImageGenerationController } from "./image-generation-controller";
import type { ContentEditorImageGenerationStore } from "./image-generation-store";
import { multilingualMessages } from "@/packages/content-editor/translating-all-languages/all-languages.messages";

import type { ContentEditorAllLanguagesConfig } from "@/packages/content-editor/translating-all-languages/all-languages";
import type {
  ContentEditorEditImage,
  ContentEditorRegenerateImage,
} from "./image-generation-controller";
import type { ContentEditorLocaleImageNeeds } from "./locale-image-card";
import {
  GalleryCard,
  HTTP_URL_PATTERN,
  ImageFrame,
  PreviewFrame,
} from "./showing-images/image-card";

export interface ContentEditorImageGalleryConfig extends Pick<
  ContentEditorAllLanguagesConfig,
  "sourceLocale" | "targetLocales" | "canEdit"
> {
  /** Generates the localised image for one locale. */
  onRegenerateImage?: ContentEditorRegenerateImage;
  /** Runs a targeted AI edit on one locale's image. */
  onEditImage?: ContentEditorEditImage;
  /** Whether the person may replace an approved image. */
  canReplaceApproved?: boolean;
}

const DEFAULT_ASPECT_RATIO = 4 / 3;

function sourceImageSrc(segment: ContentEditorSegment) {
  if (segment.sourceAssetUrl) return segment.sourceAssetUrl;
  return segment.contentKind === "image_url" && HTTP_URL_PATTERN.test(segment.sourceText)
    ? segment.sourceText
    : null;
}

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
  renderImage,
}: {
  config: ContentEditorImageGalleryConfig;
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
  renderImage: (image: ContentEditorLocaleImageNeeds) => ReactNode;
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
              <Badge variant="secondary" weight="regular">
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
                <ImageIcon className="size-6 text-muted-foreground" aria-hidden />
              </ImageFrame>
            )}
          </GalleryCard>
        </Box>
        {locales.map((locale) => (
          <Box tagName="li" key={locale} minWidth="0">
            {renderImage({
              segment: segment,
              locale: locale,
              aspectRatio: aspectRatio,
              sourceSize: sourceSize,
              generations: generations,
              editStore: editStore,
              onGenerate:
                canGenerate && sourceSrc
                  ? (options) => onGenerate?.(segment, locale, options)
                  : undefined,
              onEdit: canEditImage
                ? (imageSrc, drawing, options) =>
                    onEdit?.(segment, locale, imageSrc, drawing, options)
                : undefined,
              canReplaceApproved: config.canReplaceApproved,
              onOpenTranslation: onOpenTranslation
                ? () => onOpenTranslation(segment, locale)
                : undefined,
            })}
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
    generationController,
    loadImage,
    renderImage,
    aiCost,
  }: {
    config: ContentEditorImageGalleryConfig;
    /** The strings that are images. */
    segments: ContentEditorSegment[];
    isLoading?: boolean;
    hasMore?: boolean;
    isLoadingMore?: boolean;
    onLoadMore?: () => void;
    onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
    generations: ContentEditorImageGenerationStore;
    generationController: ContentEditorImageGenerationController;
    /** Fetches a language's current image, to change it. */
    loadImage: (src: string, signal: AbortSignal) => Promise<Blob>;
    /** One language's image, which the app loads. See `ContentEditorLocaleImageCard`. */
    renderImage: (image: ContentEditorLocaleImageNeeds) => ReactNode;
    /** What each image costs, and the AI credit left. */
    aiCost?: AiCost | null;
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
          <Box display="flex" flexSize="fixed" alignY="center" spacing="1.5u">
            {aiCost ? (
              <Box display="flex" spacing="0.5u" textSize="xsmall" textTone="subtle">
                {aiCost.state === "ready" && aiCost.credit?.level !== "none" ? (
                  <Text tagName="span" size="inherit">
                    {intl.formatMessage(messages.eachImage)}
                  </Text>
                ) : null}
                <AiCostLine cost={aiCost} bar={false} />
              </Box>
            ) : null}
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
                      <Language locale={locale} />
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
          {segments.length === 0 && isLoading ? (
            <Box
              role="status"
              aria-label={intl.formatMessage(multilingualMessages.loading)}
              display="flex"
              centered
              maxWidth="workspace"
              flexDirection="column"
              spacing="4u"
              padding={{ base: "2u", small: "3u" }}
            >
              <Skeleton height={5} width="1/3" />
              <Skeleton height={80} width="full" />
            </Box>
          ) : segments.length === 0 ? (
            <Box tagName="p" role="status" padding="3u" textSize="small" textTone="subtle">
              {intl.formatMessage(multilingualMessages.empty)}
            </Box>
          ) : (
            <Box
              display="flex"
              centered
              maxWidth="workspace"
              flexDirection="column"
              spacing="4u"
              padding={{ base: "2u", small: "3u" }}
            >
              {segments.map((segment) => (
                <SegmentImageGallery
                  key={segment.id}
                  config={config}
                  segment={segment}
                  locales={visibleLocales}
                  showKey={segments.length > 1}
                  generations={generations}
                  editStore={editStore}
                  onEdit={
                    onEditImage
                      ? (nextSegment, locale, imageSrc, drawing, options) =>
                          void generationController.edit(
                            nextSegment,
                            locale,
                            { imageSrc, drawing, force: options?.force },
                            { loadImage, prepareEdit: prepareImageEdit, editImage: onEditImage },
                          )
                      : undefined
                  }
                  onGenerate={
                    onRegenerateImage
                      ? (nextSegment, locale, options) =>
                          void generationController.generate(
                            nextSegment,
                            locale,
                            onRegenerateImage,
                            options,
                          )
                      : undefined
                  }
                  onOpenTranslation={onOpenTranslation}
                  renderImage={renderImage}
                />
              ))}
            </Box>
          )}
        </div>
        {runningCount > 0 || hasMore ? (
          <Box
            display="flex"
            flexSize="fixed"
            minHeight="bar"
            alignX="spaceBetween"
            alignY="center"
            spacing="1.5u"
            border="top"
            paddingX="1.5u"
            paddingY="0.5u"
            textSize="xsmall"
            textTone="subtle"
          >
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
          </Box>
        ) : null}
      </Box>
    );
  },
);
