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
import {
  ContentEditorPluralSuggestionCoverage,
  type ContentEditorPluralSuggestionTarget,
} from "@/components/content-editor/editor/content-editor-plural-suggestion-coverage";
import { ContentEditorTmNeedsReviewBadge } from "@/components/content-editor/intelligence/content-editor-tm-needs-review-badge";
import { CheckIcon, DatabaseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ContentEditorShortcutHint } from "@/components/content-editor/editor/content-editor-shortcut-hints";
import { ContentEditorTmMatchPercent } from "@/components/content-editor/intelligence/content-editor-tm-match-list";
import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import {
  contentEditorEditorPanelMessages,
  contentEditorIntelligencePanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorTranslationMemoryMatch } from "@/components/content-editor/shared/types";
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
  onUse,
  pluralTarget,
}: {
  match: ContentEditorTranslationMemoryMatch;
  onUse: () => void;
  /** The plural the match is for, to say which forms it fills. */
  pluralTarget?: ContentEditorPluralSuggestionTarget;
}) {
  const intl = useIntl();
  return (
    <Box
      borderRadius="medium"
      background="faint"
      paddingX="1.25u"
      paddingY="1u"
      role="group"
      aria-label={intl.formatMessage(contentEditorIntelligencePanelMessages.bestTmMatchLabel)}
      data-side-by-side-tm-suggestion=""
    >
      <Columns spacing="0.5u" alignY="start">
        <Column width="content">
          <DatabaseIcon className="mt-0.5 size-3.5 text-success" aria-hidden />
        </Column>
        <Column width="content">
          <ContentEditorTmMatchPercent
            matchPercent={match.matchPercent}
            className="px-1.5 text-2xs"
          />
        </Column>
        {match.needsReview ? (
          <Column width="content">
            <ContentEditorTmNeedsReviewBadge className="h-4 px-1.5 text-2xs" />
          </Column>
        ) : null}
        <Column width="fluid">
          <Text size="xsmall" wrapStyle="pretty" lineClamp={2}>
            {formatInternalMarkupForDisplay(match.targetText)}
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
            <FormattedMessage {...contentEditorEditorPanelMessages.use} />
            <ContentEditorShortcutHint shortcut="useSuggestion1" />
          </Button>
        </Column>
      </Columns>
    </Box>
  );
}
