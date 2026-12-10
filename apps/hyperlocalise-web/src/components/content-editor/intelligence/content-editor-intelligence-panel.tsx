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

import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import {
  ArrowClockwiseIcon,
  CheckIcon,
  DatabaseIcon,
  FileIcon,
  ImagesIcon,
  LightbulbIcon,
  ListMagnifyingGlassIcon,
  TagIcon,
  TextAaIcon,
  TextTIcon,
} from "@phosphor-icons/react";
import { useHotkeys } from "react-hotkeys-hook";
import { FormattedMessage, useIntl } from "react-intl";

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
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ContentEditorEditorShortcutKbd } from "@/components/content-editor/editor/content-editor-editor-shortcut-kbd";
import { getCatShortcutHotkey } from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";
import { contentEditorFindContextMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { useIsMac } from "@/hooks/use-is-mac";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { cn } from "@/lib/primitives/cn";
import { countRunes } from "@/lib/qa/count-runes";

import {
  contentEditorEditorPanelMessages,
  contentEditorIntelligencePanelMessages,
  contentEditorVisualContextPanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { isContentEditorAssetContentKind } from "@/components/content-editor/shared/content-editor-content-kind";
import type {
  ContentEditorContentKind,
  ContentEditorSegmentIntelligence,
  ContentEditorTranslationMemoryMatch,
} from "@/components/content-editor/shared/types";

import {
  ContentEditorDetailsCompactRow,
  ContentEditorDetailsJumpChips,
  ContentEditorDetailsSection,
  ContentEditorDetailsSectionsProvider,
  type ContentEditorDetailsJumpChip,
} from "./content-editor-details-sections";
import { contentEditorDetailsSectionsMessages as detailsSectionsMessages } from "./content-editor-details-sections.messages";
import { ContentEditorTmMatchList, TM_MATCH_SHORTCUTS } from "./content-editor-tm-match-list";
import { requiresLowMatchConfirmation } from "./tm-match-quality";
import { ContentEditorLottieContextPanel } from "./content-editor-lottie-context-panel";
import {
  ContentEditorKeyDetails,
  useContentEditorKeyDetailsVisible,
} from "./content-editor-key-details";
import { contentEditorKeyDetailsMessages } from "./content-editor-key-details.messages";
import { ContentEditorExpandableContent } from "./content-editor-show-more-fade";
import { ContentEditorTmSearchBody } from "./content-editor-tm-search";
import { useContentEditorTmSearch } from "./content-editor-tm-search-context";
import { ContentEditorUnicodePanel } from "./content-editor-unicode-panel";
import {
  ContentEditorVisualContextAddRow,
  ContentEditorVisualContextPanel,
} from "./content-editor-visual-context-panel";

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

export function ContentEditorIntelligencePanel({
  intelligence,
  segmentId,
  segmentKey,
  contentKind,
  targetText = "",
  sourceText,
  sourceTextEditable = false,
  sourceLocale,
  organizationSlug,
  projectId,
  isLookingUpContext = false,
  isConcordanceLoading = false,
  isVisualContextLoading = false,
  showAgentContext = false,
  showVisualContext = false,
  showMaxLengthEditor = false,
  isMaxLengthSaving = false,
  canEditTranslations = true,
  isTranslationLocked = false,
  canLookupFreshContext = true,
  embedded = false,
  onRefreshContext,
  onUseTmMatch,
  onSetMaxLength,
  onTmSegmentMutated,
  canTriggerFindContext = false,
  onFindContext,
  scrollToTm = false,
  canUploadVisualContext = false,
  isUploadingVisualContext = false,
  onUploadVisualContext,
  onInsertCharacter,
}: {
  intelligence: ContentEditorSegmentIntelligence;
  segmentId?: string;
  segmentKey?: string;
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
  canLookupFreshContext?: boolean;
  embedded?: boolean;
  onRefreshContext?: () => void;
  onUseTmMatch?: (match: ContentEditorTranslationMemoryMatch) => void;
  onSetMaxLength?: (maxLength: number | null) => void | Promise<void>;
  onTmSegmentMutated?: () => void;
  /** False while another action is in flight or lookup is unavailable. */
  canTriggerFindContext?: boolean;
  /** Renders the Find context button in the panel header when provided. */
  onFindContext?: () => void;
  /**
   * When true, the panel scrolls to the Translation Memory section on mount.
   * Enabled in Translator persona so TM matches are immediately visible.
   */
  scrollToTm?: boolean;
  canUploadVisualContext?: boolean;
  isUploadingVisualContext?: boolean;
  onUploadVisualContext?: (file: File) => void | Promise<void>;
  onInsertCharacter?: (character: string) => void;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const [pendingLowMatch, setPendingLowMatch] =
    useState<ContentEditorTranslationMemoryMatch | null>(null);
  /**
   * Ref attached to the Translation Memory section element. When scrollToTm is
   * true the panel scrolls it into view so the TM matches are immediately
   * visible in Translator persona without any manual scrolling.
   */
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

  const hasFileContext = Boolean(intelligence.productMeaning?.trim());
  const keyTags = intelligence.keyTags ?? [];
  const showKeyDetails = useContentEditorKeyDetailsVisible({
    segmentId,
    tags: keyTags,
    designUrl: intelligence.designUrl,
  });
  const agentBadges = [
    intelligence.locationBreadcrumb,
    intelligence.componentName,
    intelligence.filePath,
  ].filter(Boolean);
  const hasAgentInsight = Boolean(intelligence.agentContext?.trim());
  const hasAttemptedAgentLookup = intelligence.agentContext !== undefined;
  const hasAgentContext = hasAgentInsight || agentBadges.length > 0;
  const isRefreshMode = hasAttemptedAgentLookup && Boolean(onRefreshContext);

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

  const canEditMaxLength = canEditTranslations && !isTranslationLocked && Boolean(onSetMaxLength);
  const sourceTextEditing = useContentEditorSourceTextEditing();
  const showSourceTextEditor =
    Boolean(sourceTextEditing?.canEdit) &&
    sourceTextEditable &&
    segmentId !== undefined &&
    sourceText !== undefined &&
    !isContentEditorAssetContentKind(contentKind);
  const sectionResetKey = segmentId ?? segmentKey ?? null;
  const tmSearch = useContentEditorTmSearch();

  const canUseMatches = canEditTranslations && !isTranslationLocked;
  const tmMatchList = isConcordanceLoading ? [] : (intelligence.translationMemoryMatches ?? []);
  const hasTmMatches = tmMatchList.length > 0;
  const showTmSection = isConcordanceLoading || hasTmMatches;
  const visualScreenshots = intelligence.visualContext?.screenshots ?? [];
  const showVisualSection = showVisualContext;
  const visualIsEmpty = !isVisualContextLoading && visualScreenshots.length === 0;
  const visualCanUpload = Boolean(
    canUploadVisualContext && !isTranslationLocked && onUploadVisualContext,
  );
  const hasLimit = intelligence.maxLength != null && intelligence.maxLength > 0;

  const tmMatchCountLabel = intl.formatMessage(
    contentEditorIntelligencePanelMessages.translationMemoryMatchCount,
    { count: tmMatchList.length },
  );
  const jumpChips: ContentEditorDetailsJumpChip[] = [];
  if (showTmSection) {
    jumpChips.push({
      id: "tm",
      label: intl.formatMessage(detailsSectionsMessages.chipTm),
      count: hasTmMatches ? tmMatchList.length : undefined,
    });
  }
  jumpChips.push({ id: "context", label: intl.formatMessage(detailsSectionsMessages.chipContext) });
  if (showAgentContext) {
    jumpChips.push({ id: "agent", label: intl.formatMessage(detailsSectionsMessages.chipAgent) });
  }
  if (showKeyDetails) {
    jumpChips.push({ id: "key", label: intl.formatMessage(detailsSectionsMessages.chipKey) });
  }
  if (showVisualSection) {
    jumpChips.push({
      id: "visual",
      label: intl.formatMessage(detailsSectionsMessages.chipVisual),
      count: visualScreenshots.length > 0 ? visualScreenshots.length : undefined,
    });
  }
  if (showSourceTextEditor) {
    jumpChips.push({ id: "source", label: intl.formatMessage(detailsSectionsMessages.chipSource) });
  }
  if (showMaxLengthEditor) {
    jumpChips.push({ id: "limit", label: intl.formatMessage(detailsSectionsMessages.chipLimit) });
  }

  const findContextTitle = intl.formatMessage(
    isRefreshMode
      ? contentEditorEditorPanelMessages.refreshContextTitle
      : canLookupFreshContext
        ? contentEditorEditorPanelMessages.findContextTitle
        : contentEditorEditorPanelMessages.findContextUnavailableTitle,
  );
  const findContextContent = isLookingUpContext ? (
    <>
      <Spinner className="size-3.5" />
      <FormattedMessage {...contentEditorEditorPanelMessages.findingContext} />
    </>
  ) : isRefreshMode ? (
    <>
      <ArrowClockwiseIcon className="size-3.5" />
      <FormattedMessage {...contentEditorFindContextMessages.refreshContext} />
    </>
  ) : (
    <>
      <ListMagnifyingGlassIcon className="size-3.5" />
      <FormattedMessage {...contentEditorEditorPanelMessages.findContext} />
      <ContentEditorEditorShortcutKbd shortcut="findContext" isMac={isMac} />
    </>
  );

  const contextSection = (
    <ContentEditorDetailsSection
      sectionId="context"
      title={intl.formatMessage(contentEditorIntelligencePanelMessages.fileContextTitle)}
      icon={FileIcon}
    >
      {hasFileContext ? (
        <ContentEditorExpandableContent key={segmentId ?? segmentKey ?? "__default__"}>
          <MarkdownContent
            value={intelligence.productMeaning ?? ""}
            contentClassName="px-0 py-0 text-sm leading-relaxed text-foreground"
            ariaLabel={intl.formatMessage(contentEditorIntelligencePanelMessages.fileContextAria)}
          />
        </ContentEditorExpandableContent>
      ) : (
        <p className="text-sm leading-relaxed text-subtle-foreground">
          <FormattedMessage {...contentEditorIntelligencePanelMessages.noFileContext} />
        </p>
      )}
    </ContentEditorDetailsSection>
  );

  return (
    <div
      // No left border: the panel sits beside a resize handle that draws the line.
      className="flex h-full min-h-0 flex-col bg-background"
    >
      <div
        className={cn(
          "space-y-2 px-(--editor-panel-px) py-(--editor-panel-py)",
          embedded ? null : "border-b border-border",
        )}
      >
        {/* Embedded in the Details tab, the tab header already names the panel. */}
        {embedded ? null : (
          <div>
            <Columns spacing="1u" alignY="center">
              <Column width="content">
                <LightbulbIcon className="size-4 text-beam-700" />
              </Column>
              <Column width="fluid">
                <h2 className="text-sm font-semibold text-foreground">
                  <FormattedMessage {...contentEditorIntelligencePanelMessages.panelTitle} />
                </h2>
              </Column>
            </Columns>
            <p className="mt-1 text-xs text-subtle-foreground">
              <FormattedMessage {...contentEditorIntelligencePanelMessages.panelDescription} />
            </p>
          </div>
        )}
        {tmSearch ? (
          <ContentEditorTmSearchBody
            onInsert={canUseMatches ? onInsertCharacter : undefined}
            action={
              onFindContext ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={isRefreshMode ? onRefreshContext : onFindContext}
                  disabled={!canTriggerFindContext}
                  title={findContextTitle}
                >
                  {findContextContent}
                </Button>
              ) : null
            }
          />
        ) : onFindContext ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-center"
            onClick={isRefreshMode ? onRefreshContext : onFindContext}
            disabled={!canTriggerFindContext}
            title={findContextTitle}
          >
            {findContextContent}
          </Button>
        ) : null}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <ContentEditorDetailsSectionsProvider resetKey={sectionResetKey}>
          <Box paddingX="2u" paddingTop="1.5u" paddingBottom="2u">
            <Rows spacing="1.5u">
              <ContentEditorDetailsJumpChips chips={jumpChips} />

              {showTmSection ? (
                <div ref={tmSectionRef}>
                  <ContentEditorDetailsSection
                    sectionId="tm"
                    title={intl.formatMessage(
                      contentEditorIntelligencePanelMessages.translationMemory,
                    )}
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
                        key={segmentId ?? segmentKey ?? "__default__"}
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

              {contextSection}

              {showAgentContext ? (
                <ContentEditorDetailsSection
                  sectionId="agent"
                  title={intl.formatMessage(
                    contentEditorIntelligencePanelMessages.agentContextTitle,
                  )}
                  icon={ListMagnifyingGlassIcon}
                >
                  {isLookingUpContext ? (
                    <AgentContextSkeleton />
                  ) : hasAgentContext ? (
                    <ContentEditorExpandableContent key={segmentId ?? segmentKey ?? "__default__"}>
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
                      <FormattedMessage
                        {...contentEditorIntelligencePanelMessages.noRepositoryContext}
                      />
                    </p>
                  )}
                </ContentEditorDetailsSection>
              ) : null}

              {showKeyDetails ? (
                <ContentEditorDetailsSection
                  sectionId="key"
                  title={intl.formatMessage(contentEditorKeyDetailsMessages.sectionTitle)}
                  icon={TagIcon}
                >
                  <ContentEditorKeyDetails
                    segmentId={segmentId}
                    tags={keyTags}
                    designUrl={intelligence.designUrl}
                  />
                </ContentEditorDetailsSection>
              ) : null}

              {showVisualSection ? (
                <ContentEditorSectionErrorBoundary
                  section="intelligence.visualContext"
                  resetKeys={[sectionResetKey]}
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
                          <FormattedMessage
                            {...contentEditorVisualContextPanelMessages.emptyShort}
                          />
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
                      />
                    </ContentEditorDetailsSection>
                  )}
                </ContentEditorSectionErrorBoundary>
              ) : null}

              <ContentEditorSectionErrorBoundary
                section="intelligence.lottieContext"
                resetKeys={[sectionResetKey]}
              >
                <ContentEditorLottieContextPanel activeSegmentKey={segmentKey} />
              </ContentEditorSectionErrorBoundary>

              {showSourceTextEditor &&
              sourceTextEditing &&
              segmentId &&
              sourceText !== undefined ? (
                <ContentEditorDetailsSection
                  sectionId="source"
                  title={intl.formatMessage(contentEditorSourceTextEditorMessages.title)}
                  icon={TextAaIcon}
                >
                  <ContentEditorSourceTextEditor
                    key={segmentId}
                    segmentId={segmentId}
                    sourceText={sourceText}
                    isLocked={isTranslationLocked}
                    editing={sourceTextEditing}
                  />
                </ContentEditorDetailsSection>
              ) : null}

              {showMaxLengthEditor ? (
                hasLimit ? (
                  <ContentEditorDetailsSection
                    sectionId="limit"
                    title={intl.formatMessage(
                      contentEditorIntelligencePanelMessages.maxLengthTitle,
                    )}
                    icon={TextTIcon}
                  >
                    <ContentEditorSegmentMaxLengthEditor
                      maxLength={intelligence.maxLength}
                      canEdit={canEditMaxLength}
                      isSaving={isMaxLengthSaving}
                      characterCount={countRunes(targetText)}
                      onSave={async (maxLength) => {
                        await (onSetMaxLength ?? (async () => undefined))(maxLength);
                      }}
                    />
                  </ContentEditorDetailsSection>
                ) : (
                  <ContentEditorDetailsCompactRow
                    sectionId="limit"
                    title={intl.formatMessage(
                      contentEditorIntelligencePanelMessages.maxLengthTitle,
                    )}
                    icon={TextTIcon}
                  >
                    <ContentEditorSegmentMaxLengthEditor
                      maxLength={intelligence.maxLength}
                      canEdit={canEditMaxLength}
                      isSaving={isMaxLengthSaving}
                      compact
                      onSave={async (maxLength) => {
                        await (onSetMaxLength ?? (async () => undefined))(maxLength);
                      }}
                    />
                  </ContentEditorDetailsCompactRow>
                )
              ) : null}

              {embedded || isContentEditorAssetContentKind(contentKind) ? null : (
                <ContentEditorUnicodePanel
                  canInsert={canUseMatches}
                  onInsertCharacter={onInsertCharacter}
                />
              )}
            </Rows>
          </Box>
        </ContentEditorDetailsSectionsProvider>
      </ScrollArea>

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
    </div>
  );
}
