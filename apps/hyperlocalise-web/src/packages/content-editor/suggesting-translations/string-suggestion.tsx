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
  ArrowClockwiseIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleDashedIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState, type ComponentProps, type MouseEvent } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { aiCostHint, isOutOfCredit, NoAiCredit } from "@/components/ui/ai-cost";
import { Button } from "@/components/ui/button";
import { ChangedText } from "@/components/ui/changed-text";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OPERATION_PROGRESS_SLOW_MS } from "@/components/ui/operation-progress";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { StatusDot } from "@/components/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useIsMac } from "@/hooks/use-is-mac";
import { contentLang } from "@/lib/i18n/content-language";
import {
  ContentEditorPluralSuggestionCoverage,
  type ContentEditorPluralSuggestionTarget,
} from "@/packages/content-editor/reusing-translations/plural-suggestion-coverage";
import { ContentEditorEditorShortcutKbd } from "@/packages/content-editor/using-shortcuts/shortcut-kbd";
import { CharactersLeft } from "@/packages/strings/describing-strings/character-meter";
import { stringLength } from "@/packages/strings/describing-strings/length-limit";

import type { AiSuggestionWait } from "./suggestion-store";
import { suggestionsMessages as messages } from "./suggestions.messages";
import type { StringSuggestion } from "./use-string-suggestion";

/** Keeps the cursor in the translation when someone clicks a button of the card. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Beside Approve on the open string. It turns while AI writes, and has a dot once there is news. */
export function StringSuggestionButton({
  suggestion,
  size,
}: {
  suggestion: StringSuggestion;
  size: "icon-2xs" | "icon-sm";
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const { wait, failure, text, isUsed, isOpen, cost } = suggestion;
  const label = intl.formatMessage(
    wait
      ? messages.waitingForAiSuggestion
      : failure
        ? messages.aiSuggestionFailed
        : text
          ? messages.showAiSuggestion
          : messages.generateAiSuggestion,
  );
  const hasNews = !wait && !isOpen && (Boolean(failure) || (text !== "" && !isUsed));
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size={size}
            aria-label={label}
            aria-expanded={isOpen}
            onMouseDown={keepFocus}
            onClick={isOpen ? suggestion.close : suggestion.show}
          />
        }
      >
        <Box tagName="span" position="relative" display="inline-flex">
          {wait ? (
            <Spinner size="sm" role="presentation" aria-hidden />
          ) : (
            <UnicornIcon aria-hidden />
          )}
          {hasNews ? (
            <span className="absolute -end-1 -top-1 flex" data-slot="suggestion-news">
              <StatusDot size="small" tone={failure ? "destructive" : "primary"} />
            </span>
          ) : null}
        </Box>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <Rows spacing="0.25u">
          <Row spacing="1u" alignY="center" width="auto">
            {label}
            <ContentEditorEditorShortcutKbd shortcut="aiSuggestion" isMac={isMac} />
          </Row>
          {wait || text ? null : aiCostHint(cost)}
        </Rows>
      </TooltipContent>
    </Tooltip>
  );
}

function useSecondsSince(startedAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.floor((now - startedAt) / 1000));
}

/** The two steps that are known, and how long the second one takes. There is no percent to show. */
function SuggestionSteps({
  wait,
  suggestion,
}: {
  wait: AiSuggestionWait;
  suggestion: StringSuggestion;
}) {
  const intl = useIntl();
  const seconds = useSecondsSince(wait.startedAt);
  const isWriting = wait.step === "writing";
  const locale = suggestion.segment.targetLocale;
  const language = intl.formatDisplayName(locale, { type: "language" }) ?? locale;
  const spinner = <Spinner size="sm" role="presentation" aria-hidden />;
  return (
    <Rows spacing="1u">
      {isWriting && !wait.hasLookedUp ? null : (
        <Row spacing="1u" alignY="center">
          {isWriting ? (
            <CheckCircleIcon weight="fill" className="size-3.5 shrink-0 text-success" aria-hidden />
          ) : (
            spinner
          )}
          <Text tagName="span" size="small" tone={isWriting ? "subtle" : "content"} role="status">
            {isWriting ? (
              <FormattedMessage
                {...messages.lookedUp}
                values={{
                  found: intl.formatList(
                    [
                      intl.formatMessage(messages.matchesFound, { count: suggestion.matchCount }),
                      intl.formatMessage(messages.termsFound, { count: suggestion.termCount }),
                    ],
                    { type: "unit" },
                  ),
                }}
              />
            ) : (
              <FormattedMessage {...messages.lookingUp} />
            )}
          </Text>
        </Row>
      )}
      <Row spacing="1u" alignY="center">
        {isWriting ? (
          spinner
        ) : (
          <CircleDashedIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <Text
          tagName="span"
          size="small"
          tone={isWriting ? "content" : "subtle"}
          role={isWriting ? "status" : undefined}
        >
          <FormattedMessage {...messages.writing} values={{ language }} />
        </Text>
        {isWriting && seconds > 0 ? (
          <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular" flexSize="fixed">
            <FormattedMessage {...messages.secondsWaited} values={{ seconds }} />
          </Text>
        ) : null}
      </Row>
      {seconds * 1000 >= OPERATION_PROGRESS_SLOW_MS ? (
        <Text size="xsmall" tone="subtle" role="status">
          <FormattedMessage {...messages.takingLonger} />
        </Text>
      ) : null}
    </Rows>
  );
}

function SuggestedText({
  suggestion,
  pluralTarget,
}: {
  suggestion: StringSuggestion;
  pluralTarget?: ContentEditorPluralSuggestionTarget;
}) {
  const { text, reason, isUsed, segment } = suggestion;
  const { targetText, targetLocale, maxLength, messageFormat } = segment;
  return (
    <Rows spacing="1u">
      {/* The box is what goes into the string. What is said about it stands outside. */}
      <Box
        data-slot="suggested-text"
        background="primary"
        border="standard"
        borderTone="primary"
        borderRadius="medium"
        paddingX="1u"
        paddingY="0.5u"
      >
        <Text
          size="editor"
          dir="auto"
          lang={contentLang(targetLocale)}
          breakBehavior="word"
          wrapStyle="pretty"
        >
          {targetText.trim() && !isUsed ? (
            <ChangedText before={targetText} after={text} locale={targetLocale} />
          ) : (
            text
          )}
        </Text>
      </Box>
      <ContentEditorPluralSuggestionCoverage target={pluralTarget} suggestion={text} />
      {reason ? (
        <Text size="xsmall" tone="subtle" lineHeight="relaxed" dir="auto" lang="">
          <FormattedMessage
            {...messages.aiReasoning}
            values={{
              reasoning: reason,
              b: (label) => (
                <Text tagName="span" size="xsmall" weight="medium">
                  {label}
                </Text>
              ),
            }}
          />
        </Text>
      ) : null}
      {maxLength ? (
        <CharactersLeft count={stringLength(text, messageFormat)} maxLength={maxLength} />
      ) : null}
    </Rows>
  );
}

function SuggestionActions({
  suggestion,
  isMain,
}: {
  suggestion: StringSuggestion;
  /** In a Comfortable row, Approve is the main button. */
  isMain: boolean;
}) {
  const isMac = useIsMac();
  const { text, isUsed, segment, ask, use, cost } = suggestion;
  const isOut = isOutOfCredit(cost);
  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
      {text && !isUsed ? (
        <Button
          type="button"
          variant={isMain ? "default" : "outline"}
          size="xs"
          onMouseDown={keepFocus}
          onClick={use}
        >
          <CheckIcon aria-hidden data-icon="inline-start" />
          <FormattedMessage
            {...(segment.targetText.trim() ? messages.replaceMine : messages.use)}
          />
          <ContentEditorEditorShortcutKbd
            shortcut="aiSuggestion"
            isMac={isMac}
            tone={isMain ? "onPrimary" : undefined}
          />
        </Button>
      ) : null}
      {ask && !isOut ? (
        <Button type="button" variant="ghost" size="xs" onMouseDown={keepFocus} onClick={ask}>
          <ArrowClockwiseIcon aria-hidden data-icon="inline-start" />
          <FormattedMessage {...messages.regenerate} />
        </Button>
      ) : null}
      <Text tagName="div" size="xsmall" tone="subtle">
        {isOut ? <NoAiCredit cost={cost} /> : ask ? aiCostHint(cost) : null}
      </Text>
    </Row>
  );
}

/**
 * The AI suggestion of the open string, from asking to using it. `floating` hangs below a Compact row
 * and covers the next ones, so no row grows. `inline` stands in a Comfortable row.
 */
export function StringSuggestionCard(props: ComponentProps<typeof OpenCard>) {
  return props.suggestion.isOpen ? <OpenCard {...props} /> : null;
}

function OpenCard({
  suggestion,
  placement,
  pluralTarget,
}: {
  suggestion: StringSuggestion;
  placement: "floating" | "inline";
  /** The plural the suggestion is for, to say which forms it fills. */
  pluralTarget?: ContentEditorPluralSuggestionTarget;
}) {
  const intl = useIntl();
  const { wait, failure, text, isUsed, segment, ask } = suggestion;
  const isFloating = placement === "floating";
  const card = useRef<HTMLDivElement>(null);
  const isWaiting = Boolean(wait);
  // The last row in sight has its card below the edge of the list, and the card grows with its text.
  useEffect(() => {
    if (isFloating) card.current?.scrollIntoView?.({ block: "nearest" });
  }, [isFloating, isWaiting]);
  return (
    <div
      ref={card}
      role="group"
      aria-label={intl.formatMessage(messages.aiRecommendation)}
      aria-busy={isWaiting}
      data-slot="string-suggestion"
      className={
        isFloating
          ? "absolute inset-x-0 top-full z-20 rounded-lg bg-popover p-3 text-popover-foreground shadow-floating ring-1 ring-border"
          : "rounded-lg bg-muted-faint p-3"
      }
    >
      <Rows spacing="1u">
        <Row spacing="1u" alignY="center">
          <UnicornIcon className="size-4 shrink-0" aria-hidden />
          <Column width="fluid">
            <Text tagName="span" size="small" weight="medium">
              <FormattedMessage {...messages.aiRecommendation} />
              {text && !wait && segment.targetText.trim() ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  {" "}
                  <FormattedMessage
                    {...(isUsed ? messages.sameAsYours : messages.comparedWithYours)}
                  />
                </Text>
              ) : null}
            </Text>
          </Column>
          <Kbd aria-hidden>Esc</Kbd>
          <Button
            type="button"
            variant="ghost"
            size="icon-2xs"
            aria-label={intl.formatMessage(messages.closeSuggestion)}
            onMouseDown={keepFocus}
            onClick={suggestion.close}
          >
            <XIcon aria-hidden />
          </Button>
        </Row>
        {wait ? (
          <SuggestionSteps
            // Each step counts from its own start.
            key={wait.step}
            wait={wait}
            suggestion={suggestion}
          />
        ) : (
          <>
            {failure ? (
              <FailureNotice
                title={intl.formatMessage(messages.aiSuggestionFailed)}
                reason={[intl.formatMessage(messages.translationUnchanged), failure.message].join(
                  " ",
                )}
                action={
                  ask && !text && !failure.creditExhausted ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onMouseDown={keepFocus}
                      onClick={ask}
                    >
                      <ArrowClockwiseIcon aria-hidden data-icon="inline-start" />
                      <FormattedMessage {...messages.tryAgain} />
                    </Button>
                  ) : undefined
                }
              />
            ) : null}
            {text ? <SuggestedText suggestion={suggestion} pluralTarget={pluralTarget} /> : null}
            {text || !failure ? (
              <SuggestionActions suggestion={suggestion} isMain={isFloating} />
            ) : null}
          </>
        )}
      </Rows>
    </div>
  );
}
