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
} from "@/packages/content-editor/reusing-translations/plural-suggestion-coverage";
import { ArrowClockwiseIcon, CheckIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { aiCostHint, isOutOfCredit, NoAiCredit } from "@/components/ui/ai-cost";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";

import { suggestionsMessages } from "./suggestions.messages";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { isOutsidePluralFormField } from "@/packages/content-editor/translating-plurals/plural-form-field";
import { isCommentInputFocused } from "@/packages/content-editor/using-shortcuts/comment-input-focus";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

export function ContentEditorEditorAiRecommendation({
  intelligence,
  isLoading,
  error,
  aiCreditExhausted = false,
  onUseAiSuggestion,
  onGenerateAiRecommendation,
  useActions,
  className,
  pluralTarget,
  upgradeButton,
}: {
  /** Shown in place of the buttons that ask for a suggestion, where the plan has no AI. */
  upgradeButton?: ReactNode;
  /** The plural the suggestion is for, to say which forms it fills. */
  pluralTarget?: ContentEditorPluralSuggestionTarget;
  intelligence: ContentEditorSegmentIntelligence;
  isLoading: boolean;
  error?: string;
  /** Regenerating cannot help until the workspace has AI credit again. */
  aiCreditExhausted?: boolean;
  onUseAiSuggestion?: () => void;
  onGenerateAiRecommendation?: () => void;
  /** Replaces the default "Use" button, e.g. to choose which translation receives the text. */
  useActions?: ReactNode;
  className?: string;
}) {
  const cost = useSmallAiCost("suggestion");
  const hasSuggestion = Boolean(intelligence.aiSuggestion);
  const canGenerate = Boolean(onGenerateAiRecommendation) && !(error && aiCreditExhausted);
  // The key of the card in the list, for the view of one string.
  useHotkeys(
    getCatShortcutHotkey("aiSuggestion"),
    () => {
      if (isCommentInputFocused()) return;
      if (hasSuggestion) onUseAiSuggestion?.();
      else if (canGenerate && !isOutOfCredit(cost)) onGenerateAiRecommendation?.();
    },
    {
      enabled: !isLoading && !upgradeButton && useActions === undefined,
      enableOnFormTags: ["textbox", "textarea"],
      ignoreEventWhen: (event) => isOutsidePluralFormField(event.target),
      enableOnContentEditable: true,
      preventDefault: true,
    },
  );
  const showActions = hasSuggestion || canGenerate || Boolean(upgradeButton);

  return (
    <aside
      className={cn(
        "overflow-hidden rounded-2xl bg-muted-faint px-3.5 py-3 ring-1 ring-inset ring-border-faint",
        className,
      )}
      aria-busy={isLoading}
    >
      <Row spacing="1u" alignY="center" width="auto">
        <UnicornIcon className="size-3.5 shrink-0" aria-hidden />
        <Text size="xsmall" weight="medium" tone="subtle">
          <FormattedMessage {...suggestionsMessages.aiRecommendation} />
        </Text>
      </Row>

      <Box paddingTop="1u">
        {error ? (
          <Text size="small" lineHeight="relaxed" tone="critical">
            {error}
          </Text>
        ) : hasSuggestion ? (
          <Rows spacing="1u">
            <Text size="small" lineHeight="relaxed" tone="content">
              {intelligence.aiSuggestion}
            </Text>
            <ContentEditorPluralSuggestionCoverage
              target={pluralTarget}
              suggestion={intelligence.aiSuggestion ?? ""}
            />
            {intelligence.aiReasoning ? (
              <Text size="small" lineHeight="relaxed" tone="subtle">
                <FormattedMessage
                  {...suggestionsMessages.aiReasoning}
                  values={{
                    reasoning: intelligence.aiReasoning,
                    b: (chunks) => (
                      <Text tagName="span" weight="medium" tone="subtlest" size="inherit">
                        {chunks}
                      </Text>
                    ),
                  }}
                />
              </Text>
            ) : null}
          </Rows>
        ) : (
          <Text size="small" lineHeight="relaxed" tone="subtle">
            <FormattedMessage {...suggestionsMessages.aiSuggestionEmpty} />
          </Text>
        )}
      </Box>

      {showActions ? (
        <Box paddingTop="1.5u">
          <Box
            display="flex"
            flexWrap="wrap"
            alignY="center"
            spacing="1u"
            border="top"
            borderTone="faint"
            paddingTop="1.5u"
          >
            {!hasSuggestion ? null : useActions !== undefined ? (
              useActions
            ) : (
              <Button variant="outline" size="xs" onClick={onUseAiSuggestion} disabled={isLoading}>
                <CheckIcon aria-hidden />
                <FormattedMessage {...suggestionsMessages.use} />
              </Button>
            )}
            {upgradeButton ? (
              upgradeButton
            ) : canGenerate ? (
              <>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant={hasSuggestion ? "ghost" : "outline"}
                        size="xs"
                        onClick={onGenerateAiRecommendation}
                        pending={isLoading}
                        disabled={isOutOfCredit(cost)}
                      />
                    }
                  >
                    <ArrowClockwiseIcon aria-hidden data-icon="inline-start" />
                    {hasSuggestion ? (
                      <FormattedMessage {...suggestionsMessages.regenerate} />
                    ) : (
                      <FormattedMessage {...suggestionsMessages.getRecommendation} />
                    )}
                  </TooltipTrigger>
                  <TooltipContent>{aiCostHint(cost)}</TooltipContent>
                </Tooltip>
                <Text tagName="div" size="xsmall">
                  <NoAiCredit cost={cost} />
                </Text>
              </>
            ) : null}
          </Box>
        </Box>
      ) : null}
    </aside>
  );
}
