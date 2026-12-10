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
import { useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  DatabaseIcon,
  FileIcon,
  ImagesIcon,
  ListMagnifyingGlassIcon,
  TagIcon,
  TextAaIcon,
  TextTIcon,
} from "@phosphor-icons/react";
import { useHotkeys } from "react-hotkeys-hook";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { MarkdownContent } from "@/components/markdown-editor/markdown-editor";
import { ContentEditorSegmentMaxLengthEditor } from "@/components/content-editor/segment/content-editor-segment-max-length-editor";
import {
  ContentEditorSourceTextEditor,
  useContentEditorSourceTextEditing,
} from "@/components/content-editor/segment/content-editor-source-text-editor";
import { contentEditorSourceTextEditorMessages } from "@/components/content-editor/segment/content-editor-source-text-editor.messages";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getCatShortcutHotkey } from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";
import { ContentEditorMergedRowContext } from "@/components/content-editor/groups/content-editor-group-copy-notes";
import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import { countRunes } from "@/lib/qa/count-runes";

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
import { ContentEditorTmMatchList, TM_MATCH_SHORTCUTS } from "./content-editor-tm-match-list";
import { requiresLowMatchConfirmation } from "./tm-match-quality";
import {
  ContentEditorKeyDetails,
  useContentEditorKeyDetailsVisible,
} from "./content-editor-key-details";
import { contentEditorKeyDetailsMessages } from "./content-editor-key-details.messages";
import { ContentEditorExpandableContent } from "./content-editor-show-more-fade";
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
  /**
   * When true, the TM section scrolls itself into view for each new string.
   * Enabled in Translator persona so TM matches are immediately visible.
   */
  scrollToTm?: boolean;
  canUploadVisualContext?: boolean;
  isUploadingVisualContext?: boolean;
  onUploadVisualContext?: (file: File) => void | Promise<void>;
};

/** The order the Details stack shows its sections in. */
function sectionKey(props: ContentEditorDetailsSectionProps) {
  return props.segmentId ?? props.segmentKey ?? "__default__";
}

function tmMatchesForDisplay(props: ContentEditorDetailsSectionProps) {
  return props.isConcordanceLoading ? [] : (props.intelligence.translationMemoryMatches ?? []);
}

/** Which sections have something to show for the string, in the same terms the sections use. */
export function useContentEditorDetailsSectionVisibility(
  props: ContentEditorDetailsSectionProps,
): Record<ContentEditorDetailsSectionId, boolean> {
  const sourceTextEditing = useContentEditorSourceTextEditing();
  const showKeyDetails = useContentEditorKeyDetailsVisible({
    segmentId: props.segmentId,
    tags: props.intelligence.keyTags ?? [],
    designUrl: props.intelligence.designUrl,
  });
  return {
    tm: Boolean(props.isConcordanceLoading) || tmMatchesForDisplay(props).length > 0,
    context: true,
    agent: Boolean(props.showAgentContext),
    key: showKeyDetails,
    visual: Boolean(props.showVisualContext),
    source:
      Boolean(sourceTextEditing?.canEdit) &&
      Boolean(props.sourceTextEditable) &&
      props.segmentId !== undefined &&
      props.sourceText !== undefined &&
      !isContentEditorAssetContentKind(props.contentKind),
    limit: Boolean(props.showMaxLengthEditor),
  };
}

function ConcordanceSkeleton() {
  return (
    <div className="space-y-3 p-3.5">
      <Skeleton className="h-4 w-32 rounded-full bg-skeleton" />
      <Skeleton className="h-4 w-full rounded-full bg-skeleton" />
      <Skeleton className="h-4 w-10/12 rounded-full bg-skeleton" />
    </div>
  );
}

function AgentContextSkeleton() {
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Skeleton className="h-3 w-28 rounded-full bg-skeleton" />
        <Skeleton className="h-4 w-full rounded-full bg-skeleton" />
        <Skeleton className="h-4 w-10/12 rounded-full bg-skeleton" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Skeleton className="h-5 w-28 rounded-lg bg-skeleton" />
        <Skeleton className="h-5 w-20 rounded-lg bg-skeleton" />
        <Skeleton className="h-5 w-36 rounded-lg bg-skeleton" />
      </div>
    </div>
  );
}

const TM_MATCH_SHORTCUT_DIGITS = ["Digit1", "Digit2", "Digit3"];

/** Translation memory matches, with the 1–3 shortcuts and the low-match confirmation. */
export function ContentEditorDetailsTmSection(props: ContentEditorDetailsSectionProps) {
  const {
    intelligence,
    segmentId,
    sourceText,
    sourceLocale,
    organizationSlug,
    projectId,
    isConcordanceLoading = false,
    canEditTranslations = true,
    isTranslationLocked = false,
    onUseTmMatch,
    onTmSegmentMutated,
    scrollToTm = false,
  } = props;
  const intl = useIntl();
  const [pendingLowMatch, setPendingLowMatch] =
    useState<ContentEditorTranslationMemoryMatch | null>(null);
  const tmSectionRef = useRef<HTMLDivElement>(null);
  const lastScrolledSegmentIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!scrollToTm) {
      lastScrolledSegmentIdRef.current = null;
      return;
    }
    const currentSegmentKey = segmentId ?? "__default__";
    if (lastScrolledSegmentIdRef.current === currentSegmentKey) {
      return;
    }
    const el = tmSectionRef.current;
    if (!el) {
      return;
    }
    // Use "nearest" so the panel container does not jump if TM is already visible.
    el.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    lastScrolledSegmentIdRef.current = currentSegmentKey;
  }, [scrollToTm, segmentId, isConcordanceLoading, intelligence.translationMemoryMatches]);

  function handleUseTmMatch(match: ContentEditorTranslationMemoryMatch) {
    if (!onUseTmMatch) {
      return;
    }

    if (requiresLowMatchConfirmation(match.matchPercent)) {
      setPendingLowMatch(match);
      return;
    }

    onUseTmMatch(match);
  }

  const canUseTmMatchShortcuts =
    canEditTranslations &&
    !isTranslationLocked &&
    Boolean(onUseTmMatch) &&
    !isConcordanceLoading &&
    pendingLowMatch === null;
  const tmMatches = intelligence.translationMemoryMatches;
  useHotkeys(
    TM_MATCH_SHORTCUTS.map((shortcut) => getCatShortcutHotkey(shortcut)).join(", "),
    (event) => {
      const index = TM_MATCH_SHORTCUT_DIGITS.indexOf(event.code);
      const match = index >= 0 ? tmMatches?.[index] : undefined;
      if (match) {
        handleUseTmMatch(match);
      }
    },
    {
      enabled: canUseTmMatchShortcuts && Boolean(tmMatches?.length),
      enableOnFormTags: false,
      enableOnContentEditable: true,
      preventDefault: true,
    },
    [canUseTmMatchShortcuts, tmMatches, handleUseTmMatch],
  );

  function confirmLowMatchApply() {
    if (pendingLowMatch && onUseTmMatch) {
      onUseTmMatch(pendingLowMatch);
    }
    setPendingLowMatch(null);
  }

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
        <div ref={tmSectionRef}>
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
                  className="h-5 min-w-5 justify-center px-1.5 text-[10px] font-medium tabular-nums"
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
                organizationSlug={canUseMatches ? organizationSlug : undefined}
                projectId={canUseMatches ? projectId : undefined}
                sourceLocale={canUseMatches ? sourceLocale : undefined}
                onTmSegmentMutated={onTmSegmentMutated}
                onUse={canUseMatches && onUseTmMatch ? handleUseTmMatch : undefined}
              />
            )}
          </ContentEditorDetailsSection>
        </div>
      ) : null}

      <AlertDialog
        open={pendingLowMatch !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingLowMatch(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...contentEditorIntelligencePanelMessages.lowMatchConfirmTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingLowMatch ? (
                <FormattedMessage
                  {...contentEditorIntelligencePanelMessages.lowMatchConfirmDescription}
                  values={{ matchPercent: pendingLowMatch.matchPercent }}
                />
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...contentEditorIntelligencePanelMessages.cancel} />
            </AlertDialogCancel>
            <AlertDialogAction onClick={confirmLowMatchApply}>
              <CheckIcon data-icon="inline-start" />
              <FormattedMessage {...contentEditorIntelligencePanelMessages.lowMatchConfirmAction} />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** The file context written for the project. */
export function ContentEditorDetailsContextSection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const hasFileContext = Boolean(props.intelligence.productMeaning?.trim());

  return (
    <ContentEditorDetailsSection
      sectionId="context"
      title={intl.formatMessage(contentEditorIntelligencePanelMessages.fileContextTitle)}
      icon={FileIcon}
    >
      <ContentEditorExpandableContent key={sectionKey(props)}>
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
    </ContentEditorDetailsSection>
  );
}

/** What the repository lookup found about where the string is used. */
export function ContentEditorDetailsAgentSection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const { intelligence, isLookingUpContext = false } = props;
  if (!props.showAgentContext) {
    return null;
  }
  const agentBadges = [
    intelligence.locationBreadcrumb,
    intelligence.componentName,
    intelligence.filePath,
  ].filter(Boolean);
  const hasAgentInsight = Boolean(intelligence.agentContext?.trim());
  const hasAgentContext = hasAgentInsight || agentBadges.length > 0;

  return (
    <ContentEditorDetailsSection
      sectionId="agent"
      title={intl.formatMessage(contentEditorIntelligencePanelMessages.agentContextTitle)}
      icon={ListMagnifyingGlassIcon}
    >
      {isLookingUpContext ? (
        <AgentContextSkeleton />
      ) : hasAgentContext ? (
        <ContentEditorExpandableContent key={sectionKey(props)}>
          <div className="space-y-3">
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
              <div className="flex flex-wrap gap-1.5">
                {intelligence.locationBreadcrumb ? (
                  <Badge variant="outline" className="max-w-full font-normal">
                    <span className="truncate">{intelligence.locationBreadcrumb}</span>
                  </Badge>
                ) : null}
                {intelligence.componentName ? (
                  <Badge variant="outline" className="max-w-full font-normal">
                    <span className="truncate">{intelligence.componentName}</span>
                  </Badge>
                ) : null}
                {intelligence.filePath ? (
                  <Badge variant="outline" className="max-w-full font-mono font-normal">
                    <span className="truncate">{intelligence.filePath}</span>
                  </Badge>
                ) : null}
              </div>
            ) : null}
          </div>
        </ContentEditorExpandableContent>
      ) : (
        <p className="text-sm leading-relaxed text-subtle-foreground">
          <FormattedMessage {...contentEditorIntelligencePanelMessages.noRepositoryContext} />
        </p>
      )}
    </ContentEditorDetailsSection>
  );
}

/** The key's tags and design link. */
export function ContentEditorDetailsKeySection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const keyTags = props.intelligence.keyTags ?? [];
  const showKeyDetails = useContentEditorKeyDetailsVisible({
    segmentId: props.segmentId,
    tags: keyTags,
    designUrl: props.intelligence.designUrl,
  });
  if (!showKeyDetails) {
    return null;
  }

  return (
    <ContentEditorDetailsSection
      sectionId="key"
      title={intl.formatMessage(contentEditorKeyDetailsMessages.sectionTitle)}
      icon={TagIcon}
    >
      <ContentEditorKeyDetails
        segmentId={props.segmentId}
        tags={keyTags}
        designUrl={props.intelligence.designUrl}
      />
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
  if (!props.showVisualContext) {
    return null;
  }
  const visualScreenshots = intelligence.visualContext?.screenshots ?? [];
  const visualIsEmpty = !isVisualContextLoading && visualScreenshots.length === 0;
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
            <span className="truncate text-xs text-muted-foreground">
              <FormattedMessage {...contentEditorVisualContextPanelMessages.emptyShort} />
            </span>
          )}
        </ContentEditorDetailsCompactRow>
      ) : (
        <ContentEditorDetailsSection
          sectionId="visual"
          title={intl.formatMessage(contentEditorVisualContextPanelMessages.title)}
          icon={ImagesIcon}
        >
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
        editing={sourceTextEditing}
      />
    </ContentEditorDetailsSection>
  );
}

/** The string's character limit. */
export function ContentEditorDetailsLimitSection(props: ContentEditorDetailsSectionProps) {
  const intl = useIntl();
  const {
    intelligence,
    targetText = "",
    canEditTranslations = true,
    isTranslationLocked = false,
    isMaxLengthSaving = false,
    onSetMaxLength,
  } = props;
  if (!props.showMaxLengthEditor) {
    return null;
  }
  const canEditMaxLength = canEditTranslations && !isTranslationLocked && Boolean(onSetMaxLength);
  const hasLimit = intelligence.maxLength != null && intelligence.maxLength > 0;
  const saveMaxLength = async (maxLength: number | null) => {
    await (onSetMaxLength ?? (async () => undefined))(maxLength);
  };
  const title = intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthTitle);

  return hasLimit ? (
    <ContentEditorDetailsSection sectionId="limit" title={title} icon={TextTIcon}>
      <ContentEditorSegmentMaxLengthEditor
        maxLength={intelligence.maxLength}
        canEdit={canEditMaxLength}
        isSaving={isMaxLengthSaving}
        characterCount={countRunes(targetText)}
        onSave={saveMaxLength}
      />
    </ContentEditorDetailsSection>
  ) : (
    <ContentEditorDetailsCompactRow sectionId="limit" title={title} icon={TextTIcon}>
      <ContentEditorSegmentMaxLengthEditor
        maxLength={intelligence.maxLength}
        canEdit={canEditMaxLength}
        isSaving={isMaxLengthSaving}
        compact
        onSave={saveMaxLength}
      />
    </ContentEditorDetailsCompactRow>
  );
}
