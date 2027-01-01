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
import { contentLang } from "@/lib/i18n/content-language";
import { List } from "@/components/ui/list";
import { MatchScore } from "@/components/ui/match-score";
import { Badge } from "@/components/ui/badge";
import {
  ContentEditorPluralSuggestionCoverage,
  type ContentEditorPluralSuggestionTarget,
} from "./plural-suggestion-coverage";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ContentEditorTmNeedsReviewBadge } from "./tm-needs-review-badge";
import { highlightTmDifferences } from "./tm-differences";
import { ContentEditorTmDiffersBadge } from "./tm-differs-badge";
import type { ContentEditorShortcutId } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import { formatInternalMarkupForDisplay } from "@/packages/strings/showing-messages/internal-markup";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import type { ContentEditorTmMatchDetail } from "./tm-match-details";
import { tmMatchesMessages } from "./tm-matches.messages";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";

import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import {
  ContentEditorEditTmSegmentButton,
  type ContentEditorEditTmSegmentDialogProps,
  type ContentEditorTmSegmentChange,
} from "./edit-tm-segment";
import { ShowLessButton } from "@/components/ui/expandable-content";

const NO_HIDDEN_DETAILS: readonly ContentEditorTmMatchDetail[] = [];

/** Text longer than this, or on several lines, is clamped to two lines until expanded. */
const TM_CLAMP_MIN_CHARS = 140;

function matchKindLabel(match: ContentEditorTranslationMemoryMatch) {
  switch (match.matchKind) {
    case "context":
      return tmMatchesMessages.matchKindContext;
    case "fuzzy":
      return tmMatchesMessages.matchKindFuzzy;
    default:
      return null;
  }
}

/** Who approved or added the match, its project and when it last changed, as far as known. */
function TmMatchProvenance({
  match,
  hiddenDetails,
}: {
  match: ContentEditorTranslationMemoryMatch;
  hiddenDetails: readonly ContentEditorTmMatchDetail[];
}) {
  const { approvedBy, addedBy, projectName, lastChangedAt } = match.provenance ?? {};
  const person = approvedBy ?? addedBy;
  const showPerson = Boolean(person) && !hiddenDetails.includes("person");
  const showProject = Boolean(projectName) && !hiddenDetails.includes("project");
  const showChanged = Boolean(lastChangedAt) && !hiddenDetails.includes("changed");
  if (!showPerson && !showProject && !showChanged) return null;
  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
      {showPerson ? (
        <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
          <FormattedMessage
            {...(approvedBy ? tmMatchesMessages.matchApprovedBy : tmMatchesMessages.matchAddedBy)}
            values={{ name: person }}
          />
        </Text>
      ) : null}
      {showProject ? (
        <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
          <FormattedMessage {...tmMatchesMessages.matchProject} values={{ project: projectName }} />
        </Text>
      ) : null}
      {showChanged ? (
        <Text tagName="span" size="xsmall" tone="subtle">
          <FormattedMessage
            {...tmMatchesMessages.matchChanged}
            values={{ date: <RelativeTime value={lastChangedAt} inSentence /> }}
          />
        </Text>
      ) : null}
    </Row>
  );
}

type OnTmSegmentMutated = (
  match: ContentEditorTranslationMemoryMatch,
  change: ContentEditorTmSegmentChange,
) => void;

function TranslationMemoryRow({
  match,
  currentSourceText,
  differentTranslation,
  pluralTarget,
  onUse,
  useShortcut,
  renderEditDialog,
  onTmSegmentMutated,
  mark,
  isRemoved,
  hiddenDetails,
  sourceLocale,
  targetLocale,
}: {
  /** The languages of the string and of its translation. */
  sourceLocale?: string;
  targetLocale?: string;
  match: ContentEditorTranslationMemoryMatch;
  currentSourceText?: string;
  /** The string's translation, given when it says something else than this exact match. */
  differentTranslation?: string;
  pluralTarget?: ContentEditorPluralSuggestionTarget;
  onUse?: (match: ContentEditorTranslationMemoryMatch) => void;
  useShortcut?: ContentEditorShortcutId;
  /** The dialog that changes an entry of the memory. Left out where that is not possible. */
  renderEditDialog?: (props: ContentEditorEditTmSegmentDialogProps) => ReactNode;
  onTmSegmentMutated?: OnTmSegmentMutated;
  /** Says what was just done to the entry. */
  mark?: ReactNode;
  isRemoved: boolean;
  hiddenDetails: readonly ContentEditorTmMatchDetail[];
}) {
  const intl = useIntl();
  const [isExpanded, setIsExpanded] = useState(false);
  const canOpenEditor = Boolean(
    match.canEdit && match.segmentRef && renderEditDialog && !isRemoved,
  );
  const target = formatInternalMarkupForDisplay(match.targetText);
  const source = formatInternalMarkupForDisplay(match.sourceText);
  const showSource = !hiddenDetails.includes("source");
  const isLong = (showSource ? [target, source] : [target]).some(
    (text) => text.length > TM_CLAMP_MIN_CHARS || text.includes("\n"),
  );
  const clamp = isLong && !isExpanded;
  const showDifferences = match.matchPercent < 100 && currentSourceText !== undefined;
  const sourceNode = useMemo(
    () =>
      showDifferences && currentSourceText !== undefined ? (
        highlightTmDifferences(match.sourceText, currentSourceText)
      ) : (
        <MessageText text={match.sourceText} />
      ),
    [currentSourceText, showDifferences, match.sourceText],
  );
  const targetNode = useMemo(
    () =>
      differentTranslation === undefined ? (
        <MessageText text={match.targetText} />
      ) : (
        highlightTmDifferences(match.targetText, differentTranslation, targetLocale)
      ),
    [differentTranslation, match.targetText, targetLocale],
  );
  const kindLabel = matchKindLabel(match);

  return (
    <li className="px-3 py-(--editor-panel-py)">
      <Rows spacing="1u">
        <Columns spacing="1.5u" alignY="start">
          <Column width="fluid">
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <MatchScore percent={match.matchPercent} />
              {mark}
              {match.needsReview ? <ContentEditorTmNeedsReviewBadge /> : null}
              {differentTranslation !== undefined && !mark ? <ContentEditorTmDiffersBadge /> : null}
              {match.matchLocale ? (
                <Badge size="xs" intent="info" appearance="muted" data-tm-match-locale="">
                  <FormattedMessage
                    {...tmMatchesMessages.matchLocale}
                    values={{ language: formatLocaleDisplayName(intl, match.matchLocale) }}
                  />
                </Badge>
              ) : null}
              {match.matchPenalty && !hiddenDetails.includes("penalty") ? (
                <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
                  <FormattedMessage
                    {...tmMatchesMessages.matchPenalty}
                    values={{ penalty: match.matchPenalty }}
                  />
                </Text>
              ) : null}
              {match.originalTargetText !== undefined && !hiddenDetails.includes("adapted") ? (
                <Text tagName="span" size="xsmall" tone="subtle" data-tm-adapted="">
                  {intl.formatMessage(tmMatchesMessages.tmMatchAdapted)}
                </Text>
              ) : null}
              {kindLabel && !mark && !hiddenDetails.includes("kind") ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  {intl.formatMessage(kindLabel)}
                </Text>
              ) : null}
              {/* The mark takes the place of the quiet details, so the match doesn't grow. */}
              {match.contextLabel && !mark && !hiddenDetails.includes("memory") ? (
                <Text tagName="span" maxWidth="9rem" lineClamp={1} size="xsmall" tone="subtlest">
                  {match.contextLabel}
                </Text>
              ) : null}
            </Row>
          </Column>
          <Column width="content">
            <Row spacing="0.5u" alignY="center">
              {canOpenEditor && renderEditDialog ? (
                <ContentEditorEditTmSegmentButton
                  match={match}
                  renderDialog={renderEditDialog}
                  onMutated={(change) => onTmSegmentMutated?.(match, change)}
                />
              ) : null}
              {onUse && !isRemoved ? (
                <Button variant="outline" size="xs" onClick={() => onUse(match)}>
                  <FormattedMessage {...tmMatchesMessages.useTmMatch} />
                  {useShortcut ? <ContentEditorShortcutHint shortcut={useShortcut} /> : null}
                </Button>
              ) : null}
            </Row>
          </Column>
        </Columns>
        <Rows spacing="0.5u" align="start">
          <Text
            wrapStyle="pretty"
            preserveWhitespace
            breakBehavior="anywhere"
            lineHeight="relaxed"
            lineClamp={clamp ? 2 : undefined}
            size="small"
            tone="content"
            dir="auto"
            lang={contentLang(match.matchLocale ?? targetLocale)}
          >
            {targetNode}
          </Text>
          <ContentEditorPluralSuggestionCoverage
            target={pluralTarget}
            suggestion={match.targetText}
          />
          {showSource ? (
            // On grey, as the source is in the list of strings, so nobody takes it for the translation.
            <Box
              width="full"
              background="mutedOpaque"
              borderRadius="medium"
              paddingX="1u"
              paddingY="0.5u"
            >
              <Text
                wrapStyle="pretty"
                preserveWhitespace
                breakBehavior="anywhere"
                lineHeight="relaxed"
                lineClamp={clamp ? 2 : undefined}
                size="small"
                tone="content"
                dir="auto"
                lang={contentLang(sourceLocale)}
              >
                {sourceNode}
              </Text>
            </Box>
          ) : null}
          {isLong ? (
            <Button
              type="button"
              variant="link"
              tone="muted"
              size="xs"
              aria-expanded={isExpanded}
              onClick={() => setIsExpanded((value) => !value)}
            >
              <FormattedMessage
                {...(isExpanded
                  ? tmMatchesMessages.tmMatchShowLess
                  : tmMatchesMessages.tmMatchShowMore)}
              />
            </Button>
          ) : null}
          <TmMatchProvenance match={match} hiddenDetails={hiddenDetails} />
        </Rows>
      </Rows>
    </li>
  );
}

const TM_COLLAPSED_MATCH_COUNT = 2;
export const TM_MATCH_SHORTCUTS = ["useSuggestion1", "useSuggestion2", "useSuggestion3"] as const;

export function ContentEditorTmMatchList({
  matches,
  currentSourceText,
  currentTranslation,
  differentMatchIds,
  onUse,
  renderEditDialog,
  onTmSegmentMutated,
  markAt,
  removedMatchId,
  hiddenDetails = NO_HIDDEN_DETAILS,
  pluralTarget,
  sourceLocale,
  targetLocale,
}: {
  /** The languages of the string and of its translation. */
  sourceLocale?: string;
  targetLocale?: string;
  matches: ContentEditorTranslationMemoryMatch[];
  /** The plural the matches are for, to say which forms each fills. */
  pluralTarget?: ContentEditorPluralSuggestionTarget;
  /** The string's source, to mark how a fuzzy match differs from it. */
  currentSourceText?: string;
  /** The string's translation, to mark how the matches in `differentMatchIds` differ from it. */
  currentTranslation?: string;
  /** The exact matches that say something else than the translation (`useMemoryDifference`). */
  differentMatchIds?: ReadonlySet<string>;
  onUse?: (match: ContentEditorTranslationMemoryMatch) => void;
  /** The dialog that changes an entry of the memory. Left out where that is not possible. */
  renderEditDialog?: (props: ContentEditorEditTmSegmentDialogProps) => ReactNode;
  onTmSegmentMutated?: OnTmSegmentMutated;
  /** What `useDoneMark` or `useRemovedRow` says about a match, by its id. */
  markAt?: (matchId: string) => ReactNode;
  /** The match that was just deleted. It has no buttons. */
  removedMatchId?: string;
  /** What the person turned off in `ContentEditorTmMatchDetailsMenu`. */
  hiddenDetails?: readonly ContentEditorTmMatchDetail[];
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const hiddenCount = matches.length - TM_COLLAPSED_MATCH_COUNT;
  const canCollapse = hiddenCount > 0;
  const visibleMatches =
    canCollapse && !isExpanded ? matches.slice(0, TM_COLLAPSED_MATCH_COUNT) : matches;

  return (
    <>
      <List variant="divided">
        {visibleMatches.map((match, index) => (
          <TranslationMemoryRow
            key={match.id}
            match={match}
            sourceLocale={sourceLocale}
            targetLocale={targetLocale}
            currentSourceText={currentSourceText}
            differentTranslation={differentMatchIds?.has(match.id) ? currentTranslation : undefined}
            pluralTarget={pluralTarget}
            onUse={onUse}
            useShortcut={onUse ? TM_MATCH_SHORTCUTS[index] : undefined}
            renderEditDialog={renderEditDialog}
            onTmSegmentMutated={onTmSegmentMutated}
            mark={markAt?.(match.id)}
            isRemoved={match.id === removedMatchId}
            hiddenDetails={hiddenDetails}
          />
        ))}
      </List>
      {canCollapse && !isExpanded ? (
        <Box display="flex" alignX="center" border="top" paddingY="1u">
          <Button
            type="button"
            variant="quiet"
            size="compact"
            shape="pill"
            aria-expanded={false}
            onClick={() => setIsExpanded(true)}
          >
            <FormattedMessage
              {...tmMatchesMessages.translationMemoryShowMore}
              values={{ count: hiddenCount }}
            />
            <CaretDownIcon aria-hidden />
          </Button>
        </Box>
      ) : null}
      {canCollapse && isExpanded ? (
        <ShowLessButton
          className="border-t border-border py-2"
          label={<FormattedMessage {...tmMatchesMessages.translationMemoryShowLess} />}
          onClick={() => setIsExpanded(false)}
        />
      ) : null}
    </>
  );
}
