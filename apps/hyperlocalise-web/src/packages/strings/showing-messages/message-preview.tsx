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
import { useMemo } from "react";

import { useSearchMatcher } from "@/components/ui/search-match";
import { clipRanges, type SearchRange } from "@/components/ui/search-match-ranges";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { countRunes } from "@/lib/qa/count-runes";
import { lastCharactersStart } from "@/packages/strings/describing-strings/translation-length";

import {
  isStructuralMarkdownMarkupToken,
  markdownDisplayModel,
  shouldUseMarkdownCatDisplay,
} from "./markdown-display";
import { formatMarkdownMarkupForDisplay } from "./markdown-markup";
import { officeRunDisplayLines } from "./office-runs";
import { glossaryTermRanges } from "./term-ranges";
import { HiddenCharacterMarks } from "./hidden-character-marks";
import { MessageText, type MessageTextProps } from "./message-text";
import { OverLimitMark } from "./over-limit-mark";

export function highlightRangesForTokens(text: string, tokens: string[], wholeTerm = false) {
  const ranges: Array<{ start: number; end: number }> = [];
  for (const token of tokens) {
    if (!token) {
      continue;
    }
    if (wholeTerm) {
      ranges.push(...glossaryTermRanges(text, token));
      continue;
    }
    let from = 0;
    while (from < text.length) {
      const index = text.indexOf(token, from);
      if (index < 0) {
        break;
      }
      ranges.push({ start: index, end: index + token.length });
      from = index + token.length;
    }
  }
  return ranges.toSorted((first, second) => first.start - second.start);
}

/**
 * How preview text marks its highlighted terms: a QA issue's terms as a warning or a failure, or
 * the string's glossary terms in its source.
 */
export type ContentEditorPreviewHighlightStatus = "warn" | "fail" | "glossary";

export function qaHighlightClassName(status: "warn" | "fail" = "warn") {
  return cn(
    "box-decoration-clone rounded-sm text-inherit",
    status === "fail" ? "bg-destructive-muted" : "bg-warning-muted",
  );
}

function renderHighlightedPlainText(
  text: string,
  tokens: string[],
  status: ContentEditorPreviewHighlightStatus,
  keyPrefix: string,
  wholeTerm: boolean,
  locale: string | undefined,
  matches: readonly SearchRange[] = [],
) {
  const ranges = highlightRangesForTokens(text, tokens, wholeTerm);
  if (ranges.length === 0) {
    return <HiddenCharacterMarks text={text} locale={locale} matches={matches} />;
  }

  const parts: Array<{
    key: string;
    text: string;
    highlighted: boolean;
    matches: SearchRange[];
  }> = [];
  let cursor = 0;
  ranges.forEach((range, index) => {
    if (range.start < cursor) {
      return;
    }
    if (cursor < range.start) {
      parts.push({
        key: `${keyPrefix}-text-${cursor}`,
        text: text.slice(cursor, range.start),
        highlighted: false,
        matches: clipRanges(matches, cursor, range.start),
      });
    }
    parts.push({
      key: `${keyPrefix}-mark-${index}`,
      text: text.slice(range.start, range.end),
      highlighted: true,
      matches: clipRanges(matches, range.start, range.end),
    });
    cursor = range.end;
  });
  if (cursor < text.length) {
    parts.push({
      key: `${keyPrefix}-text-${cursor}`,
      text: text.slice(cursor),
      highlighted: false,
      matches: clipRanges(matches, cursor, text.length),
    });
  }

  return parts.map((part) =>
    part.highlighted ? (
      status === "glossary" ? (
        <mark
          key={part.key}
          data-glossary-term="true"
          className="box-decoration-clone rounded-sm bg-info-muted text-inherit"
        >
          <HiddenCharacterMarks text={part.text} locale={locale} matches={part.matches} />
        </mark>
      ) : (
        <mark key={part.key} data-qa-highlight="true" className={qaHighlightClassName(status)}>
          <HiddenCharacterMarks text={part.text} locale={locale} matches={part.matches} />
        </mark>
      )
    ) : (
      <Text tagName="span" size="inherit" key={part.key}>
        <HiddenCharacterMarks text={part.text} locale={locale} matches={part.matches} />
      </Text>
    ),
  );
}

/** How many of the last `overLimit` characters are in each part of a text that is drawn in parts. */
function overLimitPerPart(parts: readonly string[], overLimit: number) {
  let left = overLimit;
  return parts
    .toReversed()
    .map((part) => {
      const over = Math.min(left, countRunes(part));
      left -= over;
      return over;
    })
    .toReversed();
}

function ContentEditorMessageFormatParts({
  message,
  companionMessage,
  placeholderPatterns,
  highlightTokens,
  highlightStatus,
  highlightWholeTerm,
  source,
  translations,
  locale,
  overLimit,
}: {
  message: string;
  companionMessage?: string;
  placeholderPatterns?: readonly string[];
  overLimit: number;
  highlightTokens: string[];
  highlightStatus: ContentEditorPreviewHighlightStatus;
  highlightWholeTerm: boolean;
  source?: string;
  translations?: readonly string[];
  locale?: string;
}) {
  return (
    <MessageText
      text={message}
      source={source}
      translations={translations}
      placeholderPatterns={placeholderPatterns}
      overLimit={overLimit}
      drawChip={(chip) =>
        chip.markup &&
        isStructuralMarkdownMarkupToken(
          { kind: "markup", start: chip.start },
          message,
          companionMessage,
        )
          ? "hidden"
          : undefined
      }
      renderText={(text, key, matches) => (
        <Text tagName="span" size="inherit">
          {renderHighlightedPlainText(
            text,
            highlightTokens,
            highlightStatus,
            key,
            highlightWholeTerm,
            locale,
            matches,
          )}
        </Text>
      )}
    />
  );
}

export function ContentEditorMessagePreview({
  message,
  companionMessage,
  placeholderPatterns,
  highlightTokens = [],
  highlightStatus = "warn",
  highlightWholeTerm = false,
  source,
  translations,
  locale,
  overLimit = 0,
}: {
  message: string;
  companionMessage?: string;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: readonly string[];
  highlightTokens?: string[];
  highlightStatus?: ContentEditorPreviewHighlightStatus;
  highlightWholeTerm?: boolean;
  /** The language of the message. */
  locale?: string;
} & Pick<MessageTextProps, "source" | "translations" | "overLimit">) {
  const markdown = useMemo(() => {
    if (!shouldUseMarkdownCatDisplay(message, companionMessage)) {
      return null;
    }
    return markdownDisplayModel(message, companionMessage);
  }, [companionMessage, message]);
  const displayMessage = useMemo(
    () => formatMarkdownMarkupForDisplay(message, companionMessage),
    [companionMessage, message],
  );

  const searchMatcher = useSearchMatcher();
  const officeLines = useMemo(() => officeRunDisplayLines(message), [message]);

  if (officeLines) {
    const over = overLimitPerPart(officeLines, overLimit);
    return (
      <Text tagName="span" display="block" preserveWhitespace size="inherit">
        {officeLines.map((line, index) => {
          const overStart = lastCharactersStart(line, over[index]!);
          const matches = searchMatcher?.(line) ?? [];
          const words = (start: number, end: number) =>
            renderHighlightedPlainText(
              line.slice(start, end),
              highlightTokens,
              highlightStatus,
              `office-run-${index}-${start}`,
              highlightWholeTerm,
              locale,
              clipRanges(matches, start, end),
            );
          return (
            <Text tagName="span" key={index} display="block" size="inherit">
              {words(0, overStart)}
              {overStart < line.length ? (
                <OverLimitMark>{words(overStart, line.length)}</OverLimitMark>
              ) : null}
            </Text>
          );
        })}
      </Text>
    );
  }

  if (markdown) {
    const over = overLimitPerPart(
      markdown.spans.map((span) => (span.type === "link" ? span.label : span.text)),
      overLimit,
    );
    return (
      <>
        {markdown.spans.map((span, index) =>
          span.type === "link" ? (
            <Tooltip key={`link-${index}`}>
              <TooltipTrigger
                render={
                  <a
                    href={span.href || undefined}
                    className="text-primary underline"
                    onClick={(event) => event.preventDefault()}
                  />
                }
              >
                <ContentEditorMessageFormatParts
                  message={span.label}
                  companionMessage={companionMessage}
                  placeholderPatterns={placeholderPatterns}
                  highlightTokens={highlightTokens}
                  highlightStatus={highlightStatus}
                  highlightWholeTerm={highlightWholeTerm}
                  source={source}
                  translations={translations}
                  locale={locale}
                  overLimit={over[index]!}
                />
              </TooltipTrigger>
              <TooltipContent>{span.href}</TooltipContent>
            </Tooltip>
          ) : (
            <Text tagName="span" size="inherit" key={`text-${index}`}>
              <ContentEditorMessageFormatParts
                message={span.text}
                companionMessage={companionMessage}
                placeholderPatterns={placeholderPatterns}
                highlightTokens={highlightTokens}
                highlightStatus={highlightStatus}
                highlightWholeTerm={highlightWholeTerm}
                source={source}
                translations={translations}
                locale={locale}
                overLimit={over[index]!}
              />
            </Text>
          ),
        )}
      </>
    );
  }

  return (
    <ContentEditorMessageFormatParts
      message={displayMessage}
      placeholderPatterns={placeholderPatterns}
      highlightTokens={highlightTokens}
      highlightStatus={highlightStatus}
      highlightWholeTerm={highlightWholeTerm}
      source={source}
      translations={translations}
      locale={locale}
      overLimit={overLimit}
    />
  );
}
