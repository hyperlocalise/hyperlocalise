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
import { Fragment, type ComponentType } from "react";
import { ArrowClockwiseIcon, LightbulbIcon, ListMagnifyingGlassIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { ContentEditorEditorShortcutKbd } from "@/components/content-editor/editor/content-editor-editor-shortcut-kbd";
import { contentEditorFindContextMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import {
  contentEditorEditorPanelMessages,
  contentEditorIntelligencePanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { isContentEditorAssetContentKind } from "@/components/content-editor/shared/content-editor-content-kind";
import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import {
  CONTENT_EDITOR_DETAILS_SECTION_ORDER,
  type ContentEditorDetailsSectionId,
} from "@/components/content-editor/workspace/store/content-editor-details-sections-store";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

import {
  ContentEditorDetailsAgentSection,
  ContentEditorDetailsContextSection,
  ContentEditorDetailsKeySection,
  ContentEditorDetailsLimitSection,
  ContentEditorDetailsSourceSection,
  ContentEditorDetailsTmSection,
  ContentEditorDetailsVisualSection,
  useContentEditorDetailsSectionVisibility,
  type ContentEditorDetailsSectionProps,
} from "./content-editor-details-section-views";
import {
  ContentEditorDetailsJumpChips,
  ContentEditorDetailsSectionsProvider,
  type ContentEditorDetailsJumpChip,
} from "./content-editor-details-sections";
import { contentEditorDetailsSectionsMessages as detailsSectionsMessages } from "./content-editor-details-sections.messages";
import { ContentEditorLottieContextPanel } from "./content-editor-lottie-context-panel";
import { ContentEditorTmSearchBody } from "./content-editor-tm-search";
import { useContentEditorTmSearch } from "./content-editor-tm-search-context";
import { ContentEditorUnicodePanel } from "./content-editor-unicode-panel";

export type ContentEditorIntelligencePanelProps = ContentEditorDetailsSectionProps & {
  canLookupFreshContext?: boolean;
  embedded?: boolean;
  onRefreshContext?: () => void;
  /** False while another action is in flight or lookup is unavailable. */
  canTriggerFindContext?: boolean;
  /** Renders the Find context button in the panel header when provided. */
  onFindContext?: () => void;
  onInsertCharacter?: (character: string) => void;
  /** Which sections to stack, in order. Defaults to every section. */
  sections?: readonly ContentEditorDetailsSectionId[];
};

/** Each Details section, keyed by the id the Details stack and the view registry share. */
const DETAILS_SECTION_COMPONENTS: Record<
  ContentEditorDetailsSectionId,
  ComponentType<ContentEditorDetailsSectionProps>
> = {
  tm: ContentEditorDetailsTmSection,
  context: ContentEditorDetailsContextSection,
  agent: ContentEditorDetailsAgentSection,
  key: ContentEditorDetailsKeySection,
  visual: ContentEditorDetailsVisualSection,
  source: ContentEditorDetailsSourceSection,
  limit: ContentEditorDetailsLimitSection,
};

/** The Details stack: every Details section in one scrolling column. */
export function ContentEditorIntelligencePanel(props: ContentEditorIntelligencePanelProps) {
  const {
    intelligence,
    segmentId,
    segmentKey,
    contentKind,
    isLookingUpContext = false,
    canEditTranslations = true,
    isTranslationLocked = false,
    canLookupFreshContext = true,
    embedded = false,
    onRefreshContext,
    canTriggerFindContext = false,
    onFindContext,
    onInsertCharacter,
    sections = CONTENT_EDITOR_DETAILS_SECTION_ORDER,
  } = props;
  const intl = useIntl();
  const isMac = useIsMac();
  const sectionProps: ContentEditorDetailsSectionProps = props;
  const visibility = useContentEditorDetailsSectionVisibility(sectionProps);
  const hasAttemptedAgentLookup = intelligence.agentContext !== undefined;
  const isRefreshMode = hasAttemptedAgentLookup && Boolean(onRefreshContext);
  const sectionResetKey = segmentId ?? segmentKey ?? null;
  const tmSearch = useContentEditorTmSearch();
  const canUseMatches = canEditTranslations && !isTranslationLocked;
  const tmMatchCount = props.isConcordanceLoading
    ? 0
    : (intelligence.translationMemoryMatches?.length ?? 0);
  const visualScreenshotCount = intelligence.visualContext?.screenshots?.length ?? 0;

  const chipLabels: Record<ContentEditorDetailsSectionId, string> = {
    tm: intl.formatMessage(detailsSectionsMessages.chipTm),
    context: intl.formatMessage(detailsSectionsMessages.chipContext),
    agent: intl.formatMessage(detailsSectionsMessages.chipAgent),
    key: intl.formatMessage(detailsSectionsMessages.chipKey),
    visual: intl.formatMessage(detailsSectionsMessages.chipVisual),
    source: intl.formatMessage(detailsSectionsMessages.chipSource),
    limit: intl.formatMessage(detailsSectionsMessages.chipLimit),
  };
  const chipCounts: Partial<Record<ContentEditorDetailsSectionId, number>> = {
    tm: tmMatchCount > 0 ? tmMatchCount : undefined,
    visual: visualScreenshotCount > 0 ? visualScreenshotCount : undefined,
  };
  const jumpChips: ContentEditorDetailsJumpChip[] = sections
    .filter((id) => visibility[id])
    .map((id) => ({ id, label: chipLabels[id], count: chipCounts[id] }));

  // Lottie context sits between visual context and the source editor.
  const lottieBeforeSection = sections.find((id) => id === "source" || id === "limit");
  const lottieContext = (
    <ContentEditorSectionErrorBoundary
      section="intelligence.lottieContext"
      resetKeys={[sectionResetKey]}
    >
      <ContentEditorLottieContextPanel activeSegmentKey={segmentKey} />
    </ContentEditorSectionErrorBoundary>
  );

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

              {sections.map((id) => {
                const Section = DETAILS_SECTION_COMPONENTS[id];
                return (
                  <Fragment key={id}>
                    {id === lottieBeforeSection ? lottieContext : null}
                    <Section {...sectionProps} />
                  </Fragment>
                );
              })}
              {lottieBeforeSection ? null : lottieContext}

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
    </div>
  );
}
