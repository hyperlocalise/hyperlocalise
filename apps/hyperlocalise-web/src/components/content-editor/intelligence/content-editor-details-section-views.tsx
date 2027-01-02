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
import { observer } from "mobx-react-lite";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { QueriesIcon, TranslationMemoriesIcon } from "@/components/ui/app-icons";
import { useMemo, useState } from "react";
import { ImagesIcon, RulerIcon, TagIcon, TextAaIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { MarkdownContent } from "@/packages/documents/editing-markdown/markdown-content";
import { ContentEditorSegmentMaxLengthEditor } from "@/packages/content-editor/changing-strings/length-limit";
import {
  ContentEditorSourceTextEditor,
  useContentEditorSourceTextEditing,
} from "@/packages/content-editor/changing-strings/source-text-editor";
import { contentEditorSourceTextEditorMessages } from "@/packages/content-editor/changing-strings/source-text-editor.messages";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useAfterReload } from "@/hooks/use-after-reload";
import { useRemovedRow } from "@/hooks/use-removed-row";
import type { ContentEditorTmSegmentChange } from "@/packages/content-editor/reusing-translations/edit-tm-segment";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import {
  StatusPanelProperties,
  StatusPanelProperty,
  StatusPanelTitle,
} from "@/components/ui/status-panel";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ContentEditorLivePreview } from "@/components/content-editor/live-preview/content-editor-live-preview";
import { useLivePreview } from "@/components/content-editor/live-preview/live-preview-context";
import { ContentEditorMergedRowContext } from "@/components/content-editor/groups/content-editor-group-copy-notes";
import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import { stringLength } from "@/packages/strings/describing-strings/length-limit";
import type { HtmlPreviewStringLookup } from "@/lib/visual-context/html-preview-text";
import type {
  ContentEditorVisualContextPreviewLoader,
  ContentEditorVisualContextVideoLoader,
} from "@/packages/content-editor/previewing-strings/preview-loaders";
import { listVideoCaptures } from "@/lib/visual-context/video-captions";

import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorVisualContextPanelMessages } from "@/packages/content-editor/previewing-strings/visual-context-panel.messages";
import { isContentEditorAssetContentKind } from "@/packages/strings/describing-strings/content-kind";
import type {
  ContentEditorContentKind,
  ContentEditorSegmentIntelligence,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";
import type { ContentEditorDetailsSectionId } from "@/packages/content-editor/describing-keys/details-sections-store";

import {
  ContentEditorDetailsCompactRow,
  ContentEditorDetailsSection,
  useDetailsHeadingTag,
} from "@/packages/content-editor/describing-keys/details-sections";
import { ContentEditorAgentContext } from "@/packages/content-editor/describing-keys/agent-context";
import { ContentEditorFindContextButton } from "@/packages/content-editor/describing-keys/find-context-button";
import type { MemoryComparedTranslation } from "@/packages/content-editor/reusing-translations/memory-difference";
import { useMemoryDifference } from "@/packages/content-editor/reusing-translations/use-memory-difference";
import { ContentEditorTmMatchDetailsMenu } from "@/packages/content-editor/reusing-translations/tm-match-details-menu";
import { ContentEditorTmMatchList } from "@/packages/content-editor/reusing-translations/tm-match-list";
import { ContentEditorTmFragmentList } from "@/packages/content-editor/reusing-translations/tm-fragment-list";
import { useContentEditorTmMatchUse } from "@/packages/content-editor/reusing-translations/tm-match-shortcuts";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import {
  ContentEditorKeyDetails,
  hasKeyPlaces,
  useContentEditorKeyDetailsVisible,
} from "@/packages/content-editor/describing-keys/key-details";
import { contentEditorKeyDetailsMessages } from "@/packages/content-editor/describing-keys/key-details.messages";
import { ContentEditorKeyContextEditor } from "@/packages/content-editor/describing-keys/key-context-editor";
import { ContentEditorWorkspaceStringQuestions } from "./content-editor-workspace-string-questions";
import { ExpandableContent } from "@/components/ui/expandable-content";
import { splitAgentContext } from "@/packages/content-editor/describing-keys/split-agent-context";
import { ContentEditorWorkspaceEditTmSegment } from "./content-editor-workspace-edit-tm-segment";
import {
  ContentEditorHtmlPreview,
  hasContentEditorHtmlPreview,
} from "@/packages/content-editor/previewing-strings/html-preview";
import { ContentEditorVideoPreview } from "@/packages/content-editor/previewing-strings/video-preview";
import {
  ContentEditorVisualContextAddRow,
  ContentEditorVisualContextPanel,
} from "@/packages/content-editor/previewing-strings/visual-context-panel";

/** What people have asked the team about a string, and how to ask. */
export type ContentEditorStringQueries = {
  openCount: number;
  onOpen: () => void;
  /** Left out for people who may not write queries. */
  onAsk?: () => void;
};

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
  /** What exact memory matches are compared with. Left out where they are not compared. */
  memoryComparedTranslation?: MemoryComparedTranslation;
  /** Shown, and editable where the project allows it, when given. */
  sourceText?: string;
  /** The string's file is one whose source text the platform can write back. */
  sourceTextEditable?: boolean;
  sourceLocale?: string;
  organizationSlug?: string;
  projectId?: string;
  isLookingUpContext?: boolean;
  /** Why the last context lookup failed. Unset once one succeeds. */
  contextLookupError?: string;
  stringQueries?: ContentEditorStringQueries;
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
  /**
   * The source text cannot be edited here either. A string whose source text waits for review
   * has a locked translation only.
   */
  isSourceLocked?: boolean;
  onUseTmMatch?: (match: ContentEditorTranslationMemoryMatch) => void;
  /** Adds text at the end of the target, for when no target field is open to insert into. */
  onInsertCharacter?: (character: string) => void;
  onSetMaxLength?: (maxLength: number | null) => void | Promise<void>;
  onTmSegmentMutated?: () => void;
  canUploadVisualContext?: boolean;
  isUploadingVisualContext?: boolean;
  onUploadVisualContext?: (file: File, onSent?: SentBytes) => void | Promise<void>;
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

export function tmFragmentsForDisplay(props: ContentEditorDetailsSectionProps) {
  return props.isConcordanceLoading ? [] : (props.intelligence.translationMemoryFragments ?? []);
}

/** Which sections have something to show for the string, in the same terms the sections use. */
export function useContentEditorDetailsSectionVisibility(
  props: ContentEditorDetailsSectionProps,
): Record<ContentEditorDetailsSectionId, boolean> {
  const sourceTextEditing = useContentEditorSourceTextEditing();
  return {
    tm:
      Boolean(props.isConcordanceLoading) ||
      tmMatchesForDisplay(props).length > 0 ||
      tmFragmentsForDisplay(props).length > 0,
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

const matchKey = (match: ContentEditorTranslationMemoryMatch) => match.id;

function ConcordanceSkeleton() {
  return (
    <div className="space-y-3 p-3.5">
      <Skeleton shape="round" height={4} width={32} />
      <Skeleton shape="round" height={4} width="full" />
      <Skeleton shape="round" height={4} width="10/12" />
    </div>
  );
}

/** Translation memory matches, with the 1–3 shortcuts and the low-match confirmation. */
export const ContentEditorDetailsTmSection = observer(function ContentEditorDetailsTmSection(
  props: ContentEditorDetailsSectionProps,
) {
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
  const workspaceUi = useOptionalCatWorkspace()?.ui;
  const inWorkspace = workspaceUi !== undefined;
  const canUseTmMatches = canEditTranslations && !isTranslationLocked && Boolean(onUseTmMatch);
  const { applyMatch: handleUseTmMatch, confirmDialog } = useContentEditorTmMatchUse({
    matches: intelligence.translationMemoryMatches,
    onUse: canUseTmMatches ? onUseTmMatch : undefined,
    hotkeys: !inWorkspace && !isConcordanceLoading,
  });

  const canUseMatches = canEditTranslations && !isTranslationLocked;
  const scope = sectionKey(props);
  const saved = useDoneMark();
  const loadedMatches = tmMatchesForDisplay(props);
  // An edited entry loads all matches again. Until then the old ones stay, instead of a skeleton.
  const reload = useAfterReload<{
    matchId: string;
    change: ContentEditorTmSegmentChange;
    matches: ContentEditorTranslationMemoryMatch[];
    fragments: ReturnType<typeof tmFragmentsForDisplay>;
  }>({
    isLoading: isConcordanceLoading,
    scope,
    onLoaded: ({ matchId, change }) => {
      if (change !== "saved") return;
      // A new source text can make the entry match no longer.
      const place = loadedMatches.some(({ id }) => id === matchId) ? matchId : "";
      saved.show(intl.formatMessage(doneMarkMessages.saved), place);
    },
  });
  const shownMatches = reload.change?.matches ?? loadedMatches;
  const removed = useRemovedRow(shownMatches, matchKey, scope);
  const tmMatchList = removed.rows;
  const hasTmMatches = tmMatchList.length > 0;
  const fragments = reload.change?.fragments ?? tmFragmentsForDisplay(props);
  const differentMatchIds = useMemoryDifference({
    matches: shownMatches,
    translation: props.memoryComparedTranslation,
    scope: `${scope}:${props.targetLocale ?? ""}`,
  });
  const isFirstLoad = isConcordanceLoading && !reload.change;
  const savedElsewhere = saved.markAt();
  const showTmSection =
    isConcordanceLoading || hasTmMatches || fragments.length > 0 || savedElsewhere !== null;
  const tmMatchCountLabel = intl.formatMessage(
    contentEditorIntelligencePanelMessages.translationMemoryMatchCount,
    { count: shownMatches.length },
  );

  return (
    <>
      {showTmSection ? (
        <ContentEditorDetailsSection
          sectionId="tm"
          title={intl.formatMessage(contentEditorIntelligencePanelMessages.translationMemory)}
          icon={TranslationMemoriesIcon}
          padded={false}
          action={
            workspaceUi && hasTmMatches ? (
              <ContentEditorTmMatchDetailsMenu
                hidden={workspaceUi.hiddenTmMatchDetails}
                onShownChange={(detail, shown) => workspaceUi.setTmMatchDetailShown(detail, shown)}
              />
            ) : null
          }
          badge={
            shownMatches.length > 0 ? (
              // Just the number, so the section title keeps the room in a narrow panel.
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Badge
                      intent="success"
                      appearance="muted"
                      size="sm"
                      numeric="tabular"
                      aria-label={tmMatchCountLabel}
                    />
                  }
                >
                  {shownMatches.length}
                </TooltipTrigger>
                <TooltipContent>{tmMatchCountLabel}</TooltipContent>
              </Tooltip>
            ) : null
          }
        >
          {isFirstLoad ? <ConcordanceSkeleton /> : null}
          {savedElsewhere ? (
            <Box paddingX="1.5u" paddingY="1u">
              {savedElsewhere}
            </Box>
          ) : null}
          {hasTmMatches ? (
            <ContentEditorTmMatchList
              key={scope}
              matches={tmMatchList}
              hiddenDetails={workspaceUi?.hiddenTmMatchDetails}
              currentSourceText={sourceText}
              currentTranslation={props.memoryComparedTranslation?.text}
              differentMatchIds={differentMatchIds}
              sourceLocale={sourceLocale}
              targetLocale={props.targetLocale}
              pluralTarget={
                sourceText !== undefined && props.targetLocale
                  ? { sourceText, locale: props.targetLocale }
                  : undefined
              }
              renderEditDialog={
                canUseMatches && organizationSlug && projectId && sourceLocale
                  ? (dialog) => (
                      <ContentEditorWorkspaceEditTmSegment
                        {...dialog}
                        organizationSlug={organizationSlug}
                        projectId={projectId}
                        sourceLocale={sourceLocale}
                      />
                    )
                  : undefined
              }
              onTmSegmentMutated={(match, change) => {
                if (change === "deleted") {
                  removed.remove(match, intl.formatMessage(doneMarkMessages.deleted));
                }
                reload.start({
                  matchId: match.id,
                  change,
                  matches: loadedMatches,
                  fragments: tmFragmentsForDisplay(props),
                });
                onTmSegmentMutated?.();
              }}
              markAt={(id) => removed.markAt(id) ?? saved.markAt(id)}
              removedMatchId={tmMatchList.find(({ id }) => removed.markAt(id))?.id}
              onUse={canUseMatches && onUseTmMatch ? handleUseTmMatch : undefined}
            />
          ) : null}
          {fragments.length > 0 ? (
            <ContentEditorTmFragmentList
              fragments={fragments}
              sourceLocale={sourceLocale}
              targetLocale={props.targetLocale}
              onInsert={canUseMatches ? props.onInsertCharacter : undefined}
            />
          ) : null}
        </ContentEditorDetailsSection>
      ) : null}

      {confirmDialog}
    </>
  );
});

/**
 * For a string that nothing explains: asks the team about it, or shows what was already asked, so
 * that two people don't ask the same thing.
 */
function AskAboutString({ openCount, onOpen, onAsk }: ContentEditorStringQueries) {
  if (openCount > 0) {
    return (
      <Button type="button" variant="outline" size="xs" onClick={onOpen}>
        <QueriesIcon />
        <FormattedMessage {...contentEditorKeyDetailsMessages.openQueries} values={{ openCount }} />
      </Button>
    );
  }
  return onAsk ? (
    <Button type="button" variant="outline" size="xs" onClick={onAsk}>
      <QueriesIcon />
      <FormattedMessage {...contentEditorKeyDetailsMessages.askQuestion} />
    </Button>
  ) : null;
}

/** The note that came with the string's file. */
function ContentEditorFileNote(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const headingTag = useDetailsHeadingTag();
  const note = props.intelligence.productMeaning?.trim() ?? "";

  // The note's editor sits outside the clipped area, so its field and buttons are never cut off.
  return (
    <ContentEditorKeyContextEditor
      key={sectionKey(props)}
      segmentId={props.segmentId}
      context={props.intelligence.productMeaning}
      emptyAction={
        !note && !props.intelligence.agentContext?.trim() && props.stringQueries ? (
          <AskAboutString {...props.stringQueries} />
        ) : null
      }
      title={
        <StatusPanelTitle tagName={headingTag} strong>
          <FormattedMessage {...contentEditorIntelligencePanelMessages.fileContextTitle} />
        </StatusPanelTitle>
      }
    >
      <ExpandableContent>
        <ContentEditorMergedRowContext
          segmentId={props.segmentId}
          occurrenceCount={props.occurrenceCount}
          locale={props.targetLocale}
          note={
            note ? (
              <MarkdownContent
                value={note}
                contentClassName="wrap-anywhere px-0 py-0 text-sm leading-relaxed text-foreground"
                ariaLabel={intl.formatMessage(
                  contentEditorIntelligencePanelMessages.fileContextAria,
                )}
              />
            ) : (
              <Text size="small" lineHeight="relaxed" tone="subtle">
                <FormattedMessage {...contentEditorIntelligencePanelMessages.noFileContext} />
              </Text>
            )
          }
        />
      </ExpandableContent>
    </ContentEditorKeyContextEditor>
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

/**
 * What a translator needs to know about the key: the note that came with it, how long it may be,
 * what an agent found out, then where it is used and its design link and tags.
 */
export function ContentEditorDetailsKeySection(props: ContentEditorDetailsKeySectionProps) {
  const intl = useIntl();
  const headingTag = useDetailsHeadingTag();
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
  const canEditMaxLength = canEditTranslations && !isTranslationLocked && Boolean(onSetMaxLength);
  const hasLimit = intelligence.maxLength != null && intelligence.maxLength > 0;
  const limit = showLimit ? (
    <ContentEditorSegmentMaxLengthEditor
      scope={sectionKey(props)}
      maxLength={intelligence.maxLength}
      canEdit={canEditMaxLength}
      isSaving={isMaxLengthSaving}
      // With a limit set, the row shows how much of it the translation uses.
      characterCount={hasLimit ? stringLength(targetText) : undefined}
      compact
      onSave={async (maxLength) => {
        await (onSetMaxLength ?? (async () => undefined))(maxLength);
      }}
    />
  ) : undefined;
  const showCodeContext =
    Boolean(props.showAgentContext) || Boolean(showFindContextButton && onFindContext);
  const places = showCodeContext
    ? {
        location: intelligence.locationBreadcrumb,
        component: intelligence.componentName,
        filePath: intelligence.filePath,
      }
    : {};
  const showProperties = showKeyDetails || hasKeyPlaces(places);
  const answer = useMemo(
    () => (showCodeContext ? splitAgentContext(intelligence.agentContext) : null),
    [showCodeContext, intelligence.agentContext],
  );

  const limitRow = limit ? (
    <StatusPanelProperties labelWidth="fit">
      <StatusPanelProperty
        icon={RulerIcon}
        label={<FormattedMessage {...contentEditorKeyDetailsMessages.limitLabel} />}
      >
        {limit}
      </StatusPanelProperty>
    </StatusPanelProperties>
  ) : null;

  return (
    <ContentEditorDetailsSection
      sectionId="key"
      title={intl.formatMessage(contentEditorKeyDetailsMessages.sectionTitle)}
      icon={TagIcon}
    >
      <Rows spacing="3u">
        <Rows spacing="1u">
          <ContentEditorFileNote {...props} />
          {limitRow}
        </Rows>

        <ContentEditorWorkspaceStringQuestions segmentId={props.segmentId} />

        {showCodeContext ? (
          <ContentEditorAgentContext
            key={sectionKey(props)}
            intelligence={intelligence}
            isLookingUp={props.isLookingUpContext}
            error={props.contextLookupError}
            answer={answer}
            action={
              showFindContextButton && onFindContext ? (
                <ContentEditorFindContextButton
                  isLookingUpContext={props.isLookingUpContext}
                  isRefreshMode={
                    intelligence.agentContext !== undefined && Boolean(onRefreshContext)
                  }
                  isRetry={props.contextLookupError !== undefined}
                  canLookupFreshContext={canLookupFreshContext}
                  canTriggerFindContext={canTriggerFindContext}
                  onFindContext={onFindContext}
                  onRefreshContext={onRefreshContext}
                  size="xs"
                  showShortcut={false}
                  // Finding is the one thing to do here; once it has run, trying again is not.
                  {...(intelligence.agentContext === undefined ? null : { variant: "quiet" })}
                />
              ) : null
            }
          />
        ) : null}

        {showProperties ? (
          <Box tagName="section">
            <StatusPanelTitle tagName={headingTag} strong>
              <FormattedMessage {...contentEditorKeyDetailsMessages.propertiesTitle} />
            </StatusPanelTitle>
            <ContentEditorKeyDetails
              segmentId={props.segmentId}
              tags={keyTags}
              designUrl={intelligence.designUrl}
              places={places}
            />
          </Box>
        ) : null}
      </Rows>
    </ContentEditorDetailsSection>
  );
}

/** Screenshots of where the string appears, with upload where the project allows it. */
export function ContentEditorDetailsVisualSection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const livePreview = useLivePreview();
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
  const showsMedia = isVisualContextLoading || visualScreenshots.length > 0 || showRendered;
  const visualCanUpload = Boolean(
    canUploadVisualContext && !isTranslationLocked && onUploadVisualContext,
  );

  return (
    <ContentEditorSectionErrorBoundary
      section="intelligence.visualContext"
      resetKeys={[props.segmentId ?? props.segmentKey ?? null]}
    >
      {!showsMedia && !livePreview ? (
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
          {livePreview ? (
            <Box paddingBottom={showsMedia || visualCanUpload ? "1.5u" : undefined}>
              <ContentEditorLivePreview
                livePreview={livePreview}
                targetLocale={props.targetLocale ?? ""}
                hasSavedPreview={showHtmlPreview}
              />
            </Box>
          ) : null}
          {showHtmlPreview && loadVisualContextPreview ? (
            <Box
              paddingBottom={
                visualScreenshots.length > 0 || visualCanUpload || showVideo ? "1.5u" : undefined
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
            </Box>
          ) : null}
          {showVideo && loadVisualContextVideo ? (
            <Box
              paddingBottom={visualScreenshots.length > 0 || visualCanUpload ? "1.5u" : undefined}
            >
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
            </Box>
          ) : null}
          {(showRendered || !showsMedia) && visualScreenshots.length === 0 ? (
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
              renderEditTagsLink={
                canUploadVisualContext && organizationSlug && projectId
                  ? ({ screenshotId, ...link }) => (
                      <OrgNavLink
                        href={`${buildProjectPath(organizationSlug, projectId, "screenshots")}?screenshot=${encodeURIComponent(screenshotId)}`}
                        {...link}
                      />
                    )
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
        locale={props.sourceLocale}
        isLocked={Boolean(props.isSourceLocked)}
        readOnly={props.canEditTranslations === false}
        editing={sourceTextEditing}
      />
    </ContentEditorDetailsSection>
  );
}
