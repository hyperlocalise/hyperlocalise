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
import {
  ContentEditorPluralSuggestionCoverage,
  type ContentEditorPluralSuggestionTarget,
} from "@/packages/content-editor/reusing-translations/plural-suggestion-coverage";
import { highlightTmDifferences } from "@/packages/content-editor/reusing-translations/tm-differences";
import { ContentEditorTmDiffersBadge } from "@/packages/content-editor/reusing-translations/tm-differs-badge";
import { ContentEditorTmNeedsReviewBadge } from "@/packages/content-editor/reusing-translations/tm-needs-review-badge";
import { CheckIcon, DatabaseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import { MatchScore } from "@/components/ui/match-score";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { rowMemorySuggestionMessages } from "./row-memory-suggestion.messages";
import { suggestionsMessages } from "./suggestions.messages";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Text } from "@/components/ui/typography";

/**
 * The best translation memory match (100% or context), shown in the focused row the
 * way the AI suggestion is, so it can be used without opening the Details panel.
 */
export function ContentEditorSideBySideTmSuggestion({
  match,
  differentTranslation,
  onUse,
  pluralTarget,
  locale,
}: {
  /** The language of the translation. */
  locale?: string;
  match: ContentEditorTranslationMemoryMatch;
  /** The string's translation, given when it says something else than the match. */
  differentTranslation?: string;
  onUse: () => void;
  /** The plural the match is for, to say which forms it fills. */
  pluralTarget?: ContentEditorPluralSuggestionTarget;
}) {
  const intl = useIntl();
  return (
    <Box
      borderRadius="medium"
      background="faint"
      paddingX="1.5u"
      paddingY="1u"
      role="group"
      aria-label={intl.formatMessage(rowMemorySuggestionMessages.bestTmMatchLabel)}
      data-side-by-side-tm-suggestion=""
    >
      <Columns spacing="0.5u" alignY="start">
        <Column width="content">
          <DatabaseIcon className="mt-0.5 size-3.5 text-success" aria-hidden />
        </Column>
        <Column width="content">
          <MatchScore percent={match.matchPercent} size="xs" />
        </Column>
        {match.needsReview ? (
          <Column width="content">
            <ContentEditorTmNeedsReviewBadge size="sm" />
          </Column>
        ) : null}
        {differentTranslation === undefined ? null : (
          <Column width="content">
            <ContentEditorTmDiffersBadge size="xs" />
          </Column>
        )}
        <Column width="fluid">
          <Text
            size="xsmall"
            wrapStyle="pretty"
            lineClamp={2}
            dir="auto"
            lang={contentLang(locale)}
          >
            {differentTranslation === undefined ? (
              <MessageText text={match.targetText} />
            ) : (
              highlightTmDifferences(match.targetText, differentTranslation, locale)
            )}
          </Text>
          <ContentEditorPluralSuggestionCoverage
            target={pluralTarget}
            suggestion={match.targetText}
            className="mt-0.5"
          />
        </Column>
        <Column width="content">
          <Button type="button" variant="ghost" size="xs" onClick={onUse}>
            <CheckIcon className="size-3" aria-hidden />
            <FormattedMessage {...suggestionsMessages.use} />
            <ContentEditorShortcutHint shortcut="useSuggestion1" />
          </Button>
        </Column>
      </Columns>
    </Box>
  );
}
