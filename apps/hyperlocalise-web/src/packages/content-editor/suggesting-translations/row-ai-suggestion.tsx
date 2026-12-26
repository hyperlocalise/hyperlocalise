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
import { useState, type ReactNode } from "react";
import { CheckIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { FormattedMessage, useIntl } from "react-intl";

import { aiCostHint, isOutOfCredit, NoAiCredit, type AiCost } from "@/components/ui/ai-cost";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";

import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";

import { suggestionsMessages } from "./suggestions.messages";
import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";

export function GenerateAiSuggestionButton({
  isLoading,
  onClick,
}: {
  isLoading?: boolean;
  onClick?: () => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(suggestionsMessages.generateAiSuggestion);
  const cost = useSmallAiCost("suggestion");

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClick}
              disabled={!onClick || isLoading || isOutOfCredit(cost)}
              aria-label={label}
            />
          }
        >
          {isLoading ? <Spinner /> : <UnicornIcon className="size-4 text-success" aria-hidden />}
        </TooltipTrigger>
        <TooltipContent>
          <Rows spacing="0.25u">
            {label}
            {aiCostHint(cost)}
          </Rows>
        </TooltipContent>
      </Tooltip>
      <Text tagName="div" size="xsmall">
        <NoAiCredit cost={cost} />
      </Text>
    </>
  );
}

/** Off without a word once the credit is gone: the suggestion that is there can still be used. */
function RegenerateButton({
  cost,
  pending,
  onClick,
}: {
  cost: AiCost | null;
  pending?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onClick}
            pending={pending}
            disabled={isOutOfCredit(cost)}
          />
        }
      >
        <FormattedMessage {...suggestionsMessages.regenerate} />
      </TooltipTrigger>
      <TooltipContent>{aiCostHint(cost)}</TooltipContent>
    </Tooltip>
  );
}

function wrapAiSuggestion(
  trigger: ReactNode,
  panel: ReactNode,
  renderToolbar?: (trigger: ReactNode) => ReactNode,
) {
  const toolbar = renderToolbar ? renderToolbar(trigger) : trigger;
  if (!panel && !toolbar) {
    return null;
  }

  if (!panel) {
    return toolbar;
  }

  if (!toolbar) {
    return panel;
  }

  return (
    <Rows spacing="1.5u">
      {panel}
      {toolbar}
    </Rows>
  );
}

export function ContentEditorSideBySideAiSuggestion({
  intelligence,
  isLoading,
  error,
  aiCreditExhausted = false,
  onUseAiSuggestion,
  onGenerateAiRecommendation,
  renderToolbar,
  pluralTarget,
  upgradeButton,
  locale,
}: {
  /** The language of the translation. */
  locale?: string;
  /** Shown in place of the suggestion where the plan has no AI. */
  upgradeButton?: ReactNode;
  /** The plural the suggestion is for, to say which forms it fills. */
  pluralTarget?: ContentEditorPluralSuggestionTarget;
  intelligence: ContentEditorSegmentIntelligence;
  isLoading: boolean;
  error?: string;
  /** The row's QA check already shows the refusal, and regenerating cannot help. */
  aiCreditExhausted?: boolean;
  onUseAiSuggestion: () => void;
  onGenerateAiRecommendation?: () => void;
  renderToolbar?: (trigger: ReactNode) => ReactNode;
}) {
  const cost = useSmallAiCost("suggestion");
  const [hasRequested, setHasRequested] = useState(false);
  const suggestion = intelligence.aiSuggestion?.trim() ?? "";
  const isOpen = hasRequested || isLoading;

  if (isLoading && !hasRequested) {
    setHasRequested(true);
  }

  if (upgradeButton) {
    return wrapAiSuggestion(upgradeButton, null, renderToolbar);
  }

  if (!isOpen) {
    if (!onGenerateAiRecommendation) {
      return wrapAiSuggestion(null, null, renderToolbar);
    }

    return wrapAiSuggestion(
      <GenerateAiSuggestionButton
        onClick={() => {
          setHasRequested(true);
          if (!suggestion) {
            onGenerateAiRecommendation();
          }
        }}
      />,
      null,
      renderToolbar,
    );
  }

  if (isLoading && !suggestion && !error) {
    return wrapAiSuggestion(
      null,
      <Box borderRadius="medium" background="faint" paddingX="1.5u" paddingY="1u">
        <Row spacing="0.5u" alignY="center" aria-busy>
          <Spinner size="xs" />
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...suggestionsMessages.generatingAiSuggestion} />
          </Text>
        </Row>
      </Box>,
      renderToolbar,
    );
  }

  if (error && aiCreditExhausted) {
    return wrapAiSuggestion(null, null, renderToolbar);
  }

  if (error) {
    return wrapAiSuggestion(
      null,
      <Box borderRadius="medium" background="faint" paddingX="1.5u" paddingY="1u">
        <Columns spacing="0.5u" alignY="center">
          <Column width="fluid">
            <Text size="xsmall" tone="critical" lineClamp={1}>
              {error}
            </Text>
          </Column>
          {onGenerateAiRecommendation ? (
            <Column width="content">
              <RegenerateButton cost={cost} onClick={onGenerateAiRecommendation} />
            </Column>
          ) : null}
        </Columns>
      </Box>,
      renderToolbar,
    );
  }

  if (!suggestion) {
    return wrapAiSuggestion(
      <GenerateAiSuggestionButton isLoading={isLoading} onClick={onGenerateAiRecommendation} />,
      null,
      renderToolbar,
    );
  }

  return wrapAiSuggestion(
    null,
    <Box
      borderRadius="medium"
      background="faint"
      paddingX="1.5u"
      paddingY="1u"
      aria-busy={isLoading}
    >
      <Columns spacing="0.5u" alignY="start">
        <Column width="content">
          <UnicornIcon className="mt-0.5 size-3.5 text-success" aria-hidden />
        </Column>
        <Column width="fluid">
          <Text
            size="xsmall"
            wrapStyle="pretty"
            lineClamp={2}
            dir="auto"
            lang={contentLang(locale)}
          >
            {suggestion}
          </Text>
          <ContentEditorPluralSuggestionCoverage
            target={pluralTarget}
            suggestion={suggestion}
            className="mt-0.5"
          />
        </Column>
        <Column width="content">
          <Row spacing="0.5u" alignY="center">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onUseAiSuggestion}
              disabled={isLoading}
            >
              <CheckIcon className="size-3" aria-hidden />
              <FormattedMessage {...suggestionsMessages.use} />
            </Button>
            {onGenerateAiRecommendation ? (
              <RegenerateButton
                cost={cost}
                onClick={onGenerateAiRecommendation}
                pending={isLoading}
              />
            ) : null}
          </Row>
        </Column>
      </Columns>
    </Box>,
    renderToolbar,
  );
}
