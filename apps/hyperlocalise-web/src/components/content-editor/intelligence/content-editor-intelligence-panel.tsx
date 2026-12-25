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
import { ContentEditorWorkspaceDetailsSections } from "@/components/content-editor/intelligence/content-editor-workspace-details-sections";
import { Fragment, type ComponentType } from "react";
import { LightbulbIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Text, Title } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { isContentEditorAssetContentKind } from "@/packages/strings/describing-strings/content-kind";
import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import {
  CONTENT_EDITOR_DETAILS_SECTION_ORDER,
  type ContentEditorDetailsSectionId,
} from "@/packages/content-editor/describing-keys/details-sections-store";
import { cn } from "@/lib/primitives/cn";
import { groupHtmlPreviewScreens } from "@/lib/visual-context/html-preview-captures";
import { listVideoCaptures } from "@/lib/visual-context/video-captions";

import {
  ContentEditorDetailsKeySection,
  ContentEditorDetailsSourceSection,
  ContentEditorDetailsTmSection,
  ContentEditorDetailsVisualSection,
  useContentEditorDetailsSectionVisibility,
  type ContentEditorDetailsSectionProps,
} from "./content-editor-details-section-views";
import {
  ContentEditorDetailsJumpChips,
  type ContentEditorDetailsJumpChip,
} from "@/packages/content-editor/describing-keys/details-sections";
import { contentEditorDetailsSectionsMessages as detailsSectionsMessages } from "@/packages/content-editor/describing-keys/details-sections.messages";
import { ContentEditorFindContextButton } from "@/packages/content-editor/describing-keys/find-context-button";
import { ContentEditorLottieContextPanel } from "./content-editor-lottie-context-panel";
import { ContentEditorWorkspaceTmSearch } from "@/components/content-editor/workspace/content-editor-workspace-tm-search";
import { useContentEditorTmSearch } from "@/packages/content-editor/reusing-translations/tm-search-context";
import { ContentEditorUnicodePanel } from "@/packages/content-editor/inserting-characters/unicode-panel";

export type ContentEditorIntelligencePanelProps = ContentEditorDetailsSectionProps & {
  canLookupFreshContext?: boolean;
  embedded?: boolean;
  onRefreshContext?: () => void;
  /** False while another action is in flight or lookup is unavailable. */
  canTriggerFindContext?: boolean;
  /** Renders the Find context button in the panel header when provided. */
  onFindContext?: () => void;
  /** Which sections to stack, in order. Defaults to every section. */
  sections?: readonly ContentEditorDetailsSectionId[];
};

/** Each Details section, keyed by the id the Details stack and the view registry share. */
const DETAILS_SECTION_COMPONENTS: Record<
  ContentEditorDetailsSectionId,
  ComponentType<ContentEditorDetailsSectionProps>
> = {
  tm: ContentEditorDetailsTmSection,
  key: ContentEditorDetailsKeySection,
  visual: ContentEditorDetailsVisualSection,
  source: ContentEditorDetailsSourceSection,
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
  const visualScreenshotCount =
    (intelligence.visualContext?.screenshots?.length ?? 0) +
    (props.loadVisualContextPreview
      ? groupHtmlPreviewScreens(intelligence.visualContext?.assets).length
      : 0) +
    (props.loadVisualContextVideo
      ? listVideoCaptures(intelligence.visualContext?.assets).length
      : 0);

  const chipLabels: Record<ContentEditorDetailsSectionId, string> = {
    tm: intl.formatMessage(detailsSectionsMessages.chipTm),
    key: intl.formatMessage(detailsSectionsMessages.chipKey),
    visual: intl.formatMessage(detailsSectionsMessages.chipVisual),
    source: intl.formatMessage(detailsSectionsMessages.chipSource),
  };
  const chipCounts: Partial<Record<ContentEditorDetailsSectionId, number>> = {
    tm: tmMatchCount > 0 ? tmMatchCount : undefined,
    visual: visualScreenshotCount > 0 ? visualScreenshotCount : undefined,
  };
  const jumpChips: ContentEditorDetailsJumpChip[] = sections
    .filter((id) => visibility[id])
    .map((id) => ({ id, label: chipLabels[id], count: chipCounts[id] }));

  // Lottie context sits between visual context and the source editor.
  const lottieBeforeSection = sections.find((id) => id === "source");
  const lottieContext = (
    <ContentEditorSectionErrorBoundary
      section="intelligence.lottieContext"
      resetKeys={[sectionResetKey]}
    >
      <ContentEditorLottieContextPanel activeSegmentKey={segmentKey} />
    </ContentEditorSectionErrorBoundary>
  );

  const findContextButtonProps = {
    isLookingUpContext,
    isRefreshMode,
    canLookupFreshContext,
    canTriggerFindContext,
    onRefreshContext,
  };

  return (
    <Box
      // No left border: the panel sits beside a resize handle that draws the line.
      display="flex"
      height="full"
      minHeight="0"
      flexDirection="column"
      background="canvas"
    >
      <div
        className={cn(
          "space-y-2 px-(--editor-panel-px) py-(--editor-panel-py)",
          embedded ? null : "border-b border-border",
        )}
      >
        {/* Embedded in the Details tab, the tab header already names the panel. */}
        {embedded ? null : (
          <Rows spacing="0.5u">
            <Columns spacing="1u" alignY="center">
              <Column width="content">
                <LightbulbIcon className="size-4 text-warning" />
              </Column>
              <Column width="fluid">
                <Title tagName="h2" typographyRole="group-title" tone="content">
                  <FormattedMessage {...contentEditorIntelligencePanelMessages.panelTitle} />
                </Title>
              </Column>
            </Columns>
            <Text size="small" tone="subtle">
              <FormattedMessage {...contentEditorIntelligencePanelMessages.panelDescription} />
            </Text>
          </Rows>
        )}
        {tmSearch ? (
          <ContentEditorWorkspaceTmSearch
            onInsert={canUseMatches ? onInsertCharacter : undefined}
            action={
              onFindContext ? (
                <ContentEditorFindContextButton
                  {...findContextButtonProps}
                  onFindContext={onFindContext}
                  variant="ghost"
                  size="xs"
                />
              ) : null
            }
          />
        ) : onFindContext ? (
          <ContentEditorFindContextButton
            {...findContextButtonProps}
            onFindContext={onFindContext}
            width="full"
          />
        ) : null}
      </div>

      <ScrollArea height="fill">
        <ContentEditorWorkspaceDetailsSections resetKey={sectionResetKey}>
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
        </ContentEditorWorkspaceDetailsSections>
      </ScrollArea>
    </Box>
  );
}
