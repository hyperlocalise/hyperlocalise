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
import { useState } from "react";
import {
  DatabaseIcon,
  FileIcon,
  ImagesIcon,
  ListMagnifyingGlassIcon,
  TagIcon,
  TextAaIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { MarkdownContent } from "@/components/markdown-editor/markdown-editor";
import { ContentEditorSegmentMaxLengthEditor } from "@/components/content-editor/segment/content-editor-segment-max-length-editor";
import {
  ContentEditorSourceTextEditor,
  useContentEditorSourceTextEditing,
} from "@/components/content-editor/segment/content-editor-source-text-editor";
import { contentEditorSourceTextEditorMessages } from "@/components/content-editor/segment/content-editor-source-text-editor.messages";
import { Badge } from "@/components/ui/badge";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentEditorMergedRowContext } from "@/components/content-editor/groups/content-editor-group-copy-notes";
import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import { countRunes } from "@/lib/qa/count-runes";
import type { HtmlPreviewStringLookup } from "@/lib/visual-context/html-preview-text";
import type {
  ContentEditorVisualContextPreviewLoader,
  ContentEditorVisualContextVideoLoader,
} from "@/components/content-editor/shared/dependencies";
import { listVideoCaptures } from "@/lib/visual-context/video-captions";

import {
  contentEditorIntelligencePanelMessages,
  contentEditorVisualContextPanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { isContentEditorAssetContentKind } from "@/components/content-editor/shared/content-editor-content-kind";
import type {
  ContentEditorContentKind,
  ContentEditorSegmentIntelligence,
  ContentEditorTranslationMemoryMatch,
} from "@/components/content-editor/shared/types";
import type { ContentEditorDetailsSectionId } from "@/components/content-editor/workspace/store/content-editor-details-sections-store";

import {
  ContentEditorDetailsCompactRow,
  ContentEditorDetailsSection,
} from "./content-editor-details-sections";
import { ContentEditorFindContextButton } from "./content-editor-find-context-button";
import { ContentEditorTmMatchList } from "./content-editor-tm-match-list";
import { useContentEditorTmMatchUse } from "./content-editor-tm-match-shortcuts";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import {
  ContentEditorKeyDetails,
  useContentEditorKeyDetailsVisible,
} from "./content-editor-key-details";
import { contentEditorKeyDetailsMessages } from "./content-editor-key-details.messages";
import { ContentEditorKeyContextEditor } from "./content-editor-key-context-editor";
import { ContentEditorExpandableContent } from "./content-editor-show-more-fade";
import {
  ContentEditorHtmlPreview,
  hasContentEditorHtmlPreview,
} from "./content-editor-html-preview";
import { ContentEditorVideoPreview } from "./content-editor-video-preview";
import {
  ContentEditorVisualContextAddRow,
  ContentEditorVisualContextPanel,
} from "./content-editor-visual-context-panel";

/** What every Details section reads about the string it describes. */
export type ContentEditorDetailsSectionProps = {
  intelligence: ContentEditorSegmentIntelligence;
  segmentId?: string;
  segmentKey?: string;
  /** Merged rows: how many copies the row stands for, including itself. */
  occurrenceCount?: number;
  /** The queue's target locale. Merged rows read their copies in it. */
  targetLocale?: string;
  contentKind?: ContentEditorContentKind;
  targetText?: string;
  /** Shown, and editable where the project allows it, when given. */
  sourceText?: string;
  /** The string's file is one whose source text the platform can write back. */
  sourceTextEditable?: boolean;
  sourceLocale?: string;
  organizationSlug?: string;
  projectId?: string;
  isLookingUpContext?: boolean;
  isConcordanceLoading?: boolean;
  /** Looking up the string's TM and glossary matches failed; the matches shown may be missing. */
  isConcordanceFailed?: boolean;
  /** Looks up the string's TM and glossary matches again. */
  onRetryConcordance?: () => void;
  isVisualContextLoading?: boolean;
  showAgentContext?: boolean;
  showVisualContext?: boolean;
  showMaxLengthEditor?: boolean;
  isMaxLengthSaving?: boolean;
  canEditTranslations?: boolean;
  isTranslationLocked?: boolean;
  onUseTmMatch?: (match: ContentEditorTranslationMemoryMatch) => void;
  onSetMaxLength?: (maxLength: number | null) => void | Promise<void>;
  onTmSegmentMutated?: () => void;
  canUploadVisualContext?: boolean;
  isUploadingVisualContext?: boolean;
  onUploadVisualContext?: (file: File) => void | Promise<void>;
  /** Loads an HTML capture for the rendered preview. Without it, only screenshots show. */
  loadVisualContextPreview?: ContentEditorVisualContextPreviewLoader;
  /** Loads a video capture for the player. Without it, videos do not show. */
  loadVisualContextVideo?: ContentEditorVisualContextVideoLoader;
  /** Finds the other strings a rendered preview shows, to show their translations. */
  lookupPreviewString?: HtmlPreviewStringLookup;
};

/** The order the Details stack shows its sections in. */
function sectionKey(props: ContentEditorDetailsSectionProps) {
  return props.segmentId ?? props.segmentKey ?? "__default__";
}

export function tmMatchesForDisplay(props: ContentEditorDetailsSectionProps) {
  return props.isConcordanceLoading ? [] : (props.intelligence.translationMemoryMatches ?? []);
}

/** Which sections have something to show for the string, in the same terms the sections use. */
export function useContentEditorDetailsSectionVisibility(
  props: ContentEditorDetailsSectionProps,
): Record<ContentEditorDetailsSectionId, boolean> {
  const sourceTextEditing = useContentEditorSourceTextEditing();
  return {
    tm: Boolean(props.isConcordanceLoading) || tmMatchesForDisplay(props).length > 0,
    key: true,
    visual: Boolean(props.showVisualContext),
    source:
      Boolean(sourceTextEditing?.canEdit) &&
      Boolean(props.sourceTextEditable) &&
      props.segmentId !== undefined &&
      props.sourceText !== undefined &&
      !isContentEditorAssetContentKind(props.contentKind),
  };
}

function ConcordanceSkeleton() {
  return (
    <div className="space-y-3 p-3.5">
      <Skeleton shape="round" height={4} width={32} />
      <Skeleton shape="round" height={4} width="full" />
      <Skeleton shape="round" height={4} width="10/12" />
    </div>
  );
}

function AgentContextSkeleton() {
  return (
    <Rows spacing="1.5u">
      <Rows spacing="1u">
        <Skeleton shape="round" height={3} width={28} />
        <Skeleton shape="round" height={4} width="full" />
        <Skeleton shape="round" height={4} width="10/12" />
      </Rows>
      <Row spacing="0.75u" wrap="wrap" constrainChildren={false}>
        <Skeleton shape="control" height={5} width={28} />
        <Skeleton shape="control" height={5} width={20} />
        <Skeleton shape="control" height={5} width={36} />
      </Row>
    </Rows>
  );
}

/** Translation memory matches, with the 1–3 shortcuts and the low-match confirmation. */
export function ContentEditorDetailsTmSection(props: ContentEditorDetailsSectionProps) {
  const {
    intelligence,
    sourceText,
    sourceLocale,
    organizationSlug,
    projectId,
    isConcordanceLoading = false,
    canEditTranslations = true,
    isTranslationLocked = false,
    onUseTmMatch,
    onTmSegmentMutated,
  } = props;
  const intl = useIntl();
  // Inside the workspace, ContentEditorTmMatchShortcuts owns 1–3 so they work while this
  // panel is hidden; elsewhere (the visual editor) this section registers them.
  const inWorkspace = useOptionalCatWorkspace() !== null;
  const canUseTmMatches = canEditTranslations && !isTranslationLocked && Boolean(onUseTmMatch);
  const { applyMatch: handleUseTmMatch, confirmDialog } = useContentEditorTmMatchUse({
    matches: intelligence.translationMemoryMatches,
    onUse: canUseTmMatches ? onUseTmMatch : undefined,
    hotkeys: !inWorkspace && !isConcordanceLoading,
  });

  const canUseMatches = canEditTranslations && !isTranslationLocked;
  const tmMatchList = tmMatchesForDisplay(props);
  const hasTmMatches = tmMatchList.length > 0;
  const showTmSection = isConcordanceLoading || hasTmMatches;
  const tmMatchCountLabel = intl.formatMessage(
    contentEditorIntelligencePanelMessages.translationMemoryMatchCount,
    { count: tmMatchList.length },
  );

  return (
    <>
      {showTmSection ? (
        <ContentEditorDetailsSection
          sectionId="tm"
          title={intl.formatMessage(contentEditorIntelligencePanelMessages.translationMemory)}
          icon={DatabaseIcon}
          padded={false}
          badge={
            hasTmMatches ? (
              // Just the number, so the section title keeps the room in a narrow panel.
              <Badge
                variant="success"
                size="sm"
                className="min-w-5 justify-center tabular-nums"
                aria-label={tmMatchCountLabel}
                title={tmMatchCountLabel}
              >
                {tmMatchList.length}
              </Badge>
            ) : null
          }
        >
          {isConcordanceLoading ? (
            <ConcordanceSkeleton />
          ) : (
            <ContentEditorTmMatchList
              key={sectionKey(props)}
              matches={tmMatchList}
              currentSourceText={sourceText}
              pluralTarget={
                sourceText !== undefined && props.targetLocale
                  ? { sourceText, locale: props.targetLocale }
                  : undefined
              }
              organizationSlug={canUseMatches ? organizationSlug : undefined}
              projectId={canUseMatches ? projectId : undefined}
              sourceLocale={canUseMatches ? sourceLocale : undefined}
              onTmSegmentMutated={onTmSegmentMutated}
              onUse={canUseMatches && onUseTmMatch ? handleUseTmMatch : undefined}
            />
          )}
        </ContentEditorDetailsSection>
      ) : null}

      {confirmDialog}
    </>
  );
}

function ContentEditorDetailsContextBody(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const hasFileContext = Boolean(props.intelligence.productMeaning?.trim());

  // The note's editor sits outside the clipped area, so its field and buttons are never cut off.
  return (
    <ContentEditorKeyContextEditor
      key={sectionKey(props)}
      segmentId={props.segmentId}
      context={props.intelligence.productMeaning}
    >
      <ContentEditorExpandableContent>
        <ContentEditorMergedRowContext
          segmentId={props.segmentId}
          occurrenceCount={props.occurrenceCount}
          locale={props.targetLocale}
          note={
            hasFileContext ? (
              <MarkdownContent
                value={props.intelligence.productMeaning ?? ""}
                contentClassName="px-0 py-0 text-sm leading-relaxed text-foreground"
                ariaLabel={intl.formatMessage(
                  contentEditorIntelligencePanelMessages.fileContextAria,
                )}
              />
            ) : (
              <p className="text-sm leading-relaxed text-subtle-foreground">
                <FormattedMessage {...contentEditorIntelligencePanelMessages.noFileContext} />
              </p>
            )
          }
        />
      </ContentEditorExpandableContent>
    </ContentEditorKeyContextEditor>
  );
}

/** The file context written for the project. */
export function ContentEditorDetailsContextSection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();

  return (
    <ContentEditorDetailsSection
      title={intl.formatMessage(contentEditorIntelligencePanelMessages.fileContextTitle)}
      icon={FileIcon}
    >
      <ContentEditorDetailsContextBody {...props} />
    </ContentEditorDetailsSection>
  );
}

function ContentEditorDetailsAgentBody(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const { intelligence, isLookingUpContext = false } = props;
  const agentBadges = [
    intelligence.locationBreadcrumb,
    intelligence.componentName,
    intelligence.filePath,
  ].filter(Boolean);
  const hasAgentInsight = Boolean(intelligence.agentContext?.trim());
  const hasAgentContext = hasAgentInsight || agentBadges.length > 0;

  if (isLookingUpContext) {
    return <AgentContextSkeleton />;
  }
  if (!hasAgentContext) {
    return (
      <p className="text-sm leading-relaxed text-subtle-foreground">
        <FormattedMessage {...contentEditorIntelligencePanelMessages.noRepositoryContext} />
      </p>
    );
  }
  return (
    <ContentEditorExpandableContent key={sectionKey(props)}>
      <Rows spacing="1.5u">
        {hasAgentInsight ? (
          <div className="min-h-[1.25rem] space-y-2">
            <MarkdownContent
              value={intelligence.agentContext ?? ""}
              contentClassName="min-h-[1.25rem] px-0 py-0 text-sm leading-relaxed text-foreground"
              ariaLabel={intl.formatMessage(
                contentEditorIntelligencePanelMessages.agentContextAria,
              )}
            />
            {intelligence.intent ? (
              <MarkdownContent
                value={intelligence.intent}
                contentClassName="min-h-[1rem] px-0 py-0 text-xs leading-relaxed text-muted-foreground"
                ariaLabel={intl.formatMessage(
                  contentEditorIntelligencePanelMessages.translationIntentAria,
                )}
              />
            ) : null}
          </div>
        ) : null}
        {agentBadges.length > 0 ? (
          <Row spacing="0.75u" wrap="wrap" constrainChildren={false}>
            {intelligence.locationBreadcrumb ? (
              <Badge variant="outline" className="max-w-full font-normal">
                <Text tagName="span" lineClamp={1} size="inherit">
                  {intelligence.locationBreadcrumb}
                </Text>
              </Badge>
            ) : null}
            {intelligence.componentName ? (
              <Badge variant="outline" className="max-w-full font-normal">
                <Text tagName="span" lineClamp={1} size="inherit">
                  {intelligence.componentName}
                </Text>
              </Badge>
            ) : null}
            {intelligence.filePath ? (
              <Badge variant="outline" font="mono" className="max-w-full font-normal">
                <Text tagName="span" lineClamp={1} size="inherit">
                  {intelligence.filePath}
                </Text>
              </Badge>
            ) : null}
          </Row>
        ) : null}
      </Rows>
    </ContentEditorExpandableContent>
  );
}

/** What the repository lookup found about where the string is used. */
export function ContentEditorDetailsAgentSection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  if (!props.showAgentContext) {
    return null;
  }

  return (
    <ContentEditorDetailsSection
      title={intl.formatMessage(contentEditorIntelligencePanelMessages.agentContextTitle)}
      icon={ListMagnifyingGlassIcon}
    >
      <ContentEditorDetailsAgentBody {...props} />
    </ContentEditorDetailsSection>
  );
}

export type ContentEditorDetailsKeySectionProps = ContentEditorDetailsSectionProps & {
  canLookupFreshContext?: boolean;
  canTriggerFindContext?: boolean;
  onFindContext?: () => void;
  onRefreshContext?: () => void;
  /** Renders the Find context button inside the Code context area (used by the Key details panel). */
  showFindContextButton?: boolean;
};

/** The key's tags, design link, character limit, file context, and code context. */
export function ContentEditorDetailsKeySection(props: ContentEditorDetailsKeySectionProps) {
  const intl = useIntl();
  const {
    intelligence,
    targetText = "",
    canEditTranslations = true,
    isTranslationLocked = false,
    isMaxLengthSaving = false,
    onSetMaxLength,
    showFindContextButton = false,
    onFindContext,
    onRefreshContext,
    canLookupFreshContext,
    canTriggerFindContext,
  } = props;
  const keyTags = intelligence.keyTags ?? [];
  const showKeyDetails = useContentEditorKeyDetailsVisible({
    segmentId: props.segmentId,
    tags: keyTags,
    designUrl: intelligence.designUrl,
  });
  const showLimit = Boolean(props.showMaxLengthEditor);
  const showProperties = showKeyDetails || showLimit;
  const canEditMaxLength = canEditTranslations && !isTranslationLocked && Boolean(onSetMaxLength);
  const hasLimit = intelligence.maxLength != null && intelligence.maxLength > 0;
  const limit = showLimit ? (
    <ContentEditorSegmentMaxLengthEditor
      maxLength={intelligence.maxLength}
      canEdit={canEditMaxLength}
      isSaving={isMaxLengthSaving}
      // With a limit set, the row shows how much of it the translation uses.
      characterCount={hasLimit ? countRunes(targetText) : undefined}
      compact
      onSave={async (maxLength) => {
        await (onSetMaxLength ?? (async () => undefined))(maxLength);
      }}
    />
  ) : undefined;
  const showCodeContext =
    Boolean(props.showAgentContext) || Boolean(showFindContextButton && onFindContext);

  return (
    <ContentEditorDetailsSection
      sectionId="key"
      title={intl.formatMessage(contentEditorKeyDetailsMessages.sectionTitle)}
      icon={TagIcon}
    >
      <div className="space-y-3">
        {showProperties ? (
          <ContentEditorKeyDetails
            segmentId={props.segmentId}
            tags={keyTags}
            designUrl={intelligence.designUrl}
            limit={limit}
          />
        ) : null}

        <div className={showProperties ? "space-y-2 border-t border-border pt-3" : "space-y-2"}>
          <Row spacing="0.75u" alignY="center" width="auto">
            <FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <h4 className="text-xs font-medium text-muted-foreground">
              <FormattedMessage {...contentEditorIntelligencePanelMessages.fileContextTitle} />
            </h4>
          </Row>
          <ContentEditorDetailsContextBody {...props} />
        </div>

        {showCodeContext ? (
          <div className="space-y-2 border-t border-border pt-3">
            <Row spacing="0.75u" alignY="center">
              <ListMagnifyingGlassIcon className="size-3.5 shrink-0 text-muted-foreground" />
              <h4 className="text-xs font-medium text-muted-foreground">
                <FormattedMessage {...contentEditorIntelligencePanelMessages.agentContextTitle} />
              </h4>
            </Row>
            {showFindContextButton && onFindContext ? (
              <ContentEditorFindContextButton
                isLookingUpContext={props.isLookingUpContext}
                isRefreshMode={intelligence.agentContext !== undefined && Boolean(onRefreshContext)}
                canLookupFreshContext={canLookupFreshContext}
                canTriggerFindContext={canTriggerFindContext}
                onFindContext={onFindContext}
                onRefreshContext={onRefreshContext}
                className="w-full justify-center"
              />
            ) : null}
            {props.showAgentContext ? <ContentEditorDetailsAgentBody {...props} /> : null}
          </div>
        ) : null}
      </div>
    </ContentEditorDetailsSection>
  );
}

/** Screenshots of where the string appears, with upload where the project allows it. */
export function ContentEditorDetailsVisualSection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const {
    intelligence,
    isVisualContextLoading = false,
    canUploadVisualContext = false,
    isTranslationLocked = false,
    isUploadingVisualContext = false,
    onUploadVisualContext,
    organizationSlug,
    projectId,
  } = props;
  // While the next string's context loads, the player keeps the last string's recording: the
  // next string is often in the same one, and unmounting would load the video again.
  const loadedAssets = intelligence.visualContext?.assets;
  const [lastAssets, setLastAssets] = useState(loadedAssets);
  const isVideoPending = isVisualContextLoading && !intelligence.visualContext;
  if (!isVideoPending && lastAssets !== loadedAssets) {
    setLastAssets(loadedAssets);
  }
  if (!props.showVisualContext) {
    return null;
  }
  const visualScreenshots = intelligence.visualContext?.screenshots ?? [];
  const loadVisualContextPreview = props.loadVisualContextPreview;
  const showHtmlPreview = Boolean(
    loadVisualContextPreview &&
    !isVisualContextLoading &&
    hasContentEditorHtmlPreview(intelligence.visualContext?.assets),
  );
  const loadVisualContextVideo = props.loadVisualContextVideo;
  const videoAssets = isVideoPending ? lastAssets : loadedAssets;
  const showVideo = Boolean(loadVisualContextVideo && listVideoCaptures(videoAssets).length > 0);
  const showRendered = showHtmlPreview || showVideo;
  const visualIsEmpty = !isVisualContextLoading && visualScreenshots.length === 0 && !showRendered;
  const visualCanUpload = Boolean(
    canUploadVisualContext && !isTranslationLocked && onUploadVisualContext,
  );

  return (
    <ContentEditorSectionErrorBoundary
      section="intelligence.visualContext"
      resetKeys={[props.segmentId ?? props.segmentKey ?? null]}
    >
      {visualIsEmpty ? (
        <ContentEditorDetailsCompactRow
          sectionId="visual"
          title={intl.formatMessage(contentEditorVisualContextPanelMessages.title)}
          icon={ImagesIcon}
        >
          {visualCanUpload && onUploadVisualContext ? (
            <ContentEditorVisualContextAddRow
              isUploading={isUploadingVisualContext}
              onUpload={onUploadVisualContext}
            />
          ) : (
            <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
              <FormattedMessage {...contentEditorVisualContextPanelMessages.emptyShort} />
            </Text>
          )}
        </ContentEditorDetailsCompactRow>
      ) : (
        <ContentEditorDetailsSection
          sectionId="visual"
          title={intl.formatMessage(contentEditorVisualContextPanelMessages.title)}
          icon={ImagesIcon}
        >
          {showHtmlPreview && loadVisualContextPreview ? (
            <div
              className={
                visualScreenshots.length > 0 || visualCanUpload || showVideo ? "mb-3" : undefined
              }
            >
              <ContentEditorHtmlPreview
                assets={intelligence.visualContext?.assets}
                sourceText={props.sourceText ?? ""}
                targetText={props.targetText ?? ""}
                sourceLocale={props.sourceLocale ?? ""}
                targetLocale={props.targetLocale ?? ""}
                loadPreview={loadVisualContextPreview}
                lookupString={props.lookupPreviewString}
              />
            </div>
          ) : null}
          {showVideo && loadVisualContextVideo ? (
            <div className={visualScreenshots.length > 0 || visualCanUpload ? "mb-3" : undefined}>
              <ContentEditorVideoPreview
                assets={videoAssets}
                isPending={isVideoPending}
                segmentKey={props.segmentKey ?? ""}
                sourceText={props.sourceText ?? ""}
                targetText={props.targetText ?? ""}
                sourceLocale={props.sourceLocale ?? ""}
                targetLocale={props.targetLocale ?? ""}
                loadVideo={loadVisualContextVideo}
                lookupString={props.lookupPreviewString}
              />
            </div>
          ) : null}
          {showRendered && visualScreenshots.length === 0 ? (
            visualCanUpload && onUploadVisualContext ? (
              <ContentEditorVisualContextAddRow
                isUploading={isUploadingVisualContext}
                onUpload={onUploadVisualContext}
              />
            ) : null
          ) : (
            <ContentEditorVisualContextPanel
              bare
              visualContext={intelligence.visualContext}
              isLoading={isVisualContextLoading}
              showPanel
              canUpload={visualCanUpload}
              isUploading={isUploadingVisualContext}
              onUpload={onUploadVisualContext}
              editTagsHref={
                canUploadVisualContext && organizationSlug && projectId
                  ? (screenshotId) =>
                      `${buildProjectPath(organizationSlug, projectId, "screenshots")}?screenshot=${encodeURIComponent(screenshotId)}`
                  : undefined
              }
            />
          )}
        </ContentEditorDetailsSection>
      )}
    </ContentEditorSectionErrorBoundary>
  );
}

/** Edits the source text, where the file's source can be written back. */
export function ContentEditorDetailsSourceSection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const sourceTextEditing = useContentEditorSourceTextEditing();
  const { segmentId, sourceText } = props;
  const showSourceTextEditor =
    Boolean(sourceTextEditing?.canEdit) &&
    Boolean(props.sourceTextEditable) &&
    !isContentEditorAssetContentKind(props.contentKind);
  if (!showSourceTextEditor || !sourceTextEditing || !segmentId || sourceText === undefined) {
    return null;
  }

  return (
    <ContentEditorDetailsSection
      sectionId="source"
      title={intl.formatMessage(contentEditorSourceTextEditorMessages.title)}
      icon={TextAaIcon}
    >
      <ContentEditorSourceTextEditor
        key={segmentId}
        segmentId={segmentId}
        sourceText={sourceText}
        isLocked={Boolean(props.isTranslationLocked)}
        readOnly={props.canEditTranslations === false}
        editing={sourceTextEditing}
      />
    </ContentEditorDetailsSection>
  );
}
