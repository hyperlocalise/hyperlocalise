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
import { Fragment, type ReactNode } from "react";
import { useIntl } from "react-intl";

import {
  MessageText,
  type MessageTextProps,
} from "@/packages/strings/showing-messages/message-text";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { drawSearchMatches } from "@/components/ui/search-match";
import { clipRanges, type SearchRange } from "@/components/ui/search-match-ranges";
import { cn } from "@/lib/primitives/cn";

import { qaMessages as m } from "../qa.messages";

export type FindingTone = "error" | "warning" | "settled";

/** A source or translation, with the words a check named and easy to miss spaces marked. */
export function QaText({
  text,
  tokens,
  visibleWhitespace,
  tone = "settled",
  lang,
  lineClamp,
  source,
  translations,
  overLimit,
}: {
  text: string;
  /** The words a check named, such as a missing placeholder. They are marked in the text. */
  tokens: string[];
  visibleWhitespace: boolean;
  tone?: FindingTone;
  lang?: string;
  lineClamp?: 3;
} & Pick<MessageTextProps, "source" | "translations" | "overLimit">) {
  const intl = useIntl();
  const matchingTokens = [...new Set(tokens)].filter(Boolean).sort((a, b) => b.length - a.length);
  const nbspLabel = intl.formatMessage(m.nbsp);
  const markWords = (piece: string, _key: string, matches: readonly SearchRange[]) => {
    let end = 0;
    return splitAtTokens(piece, matchingTokens).map((chunk, index) => {
      const start = end;
      end += chunk.text.length;
      const characters = drawSearchMatches(chunk.text, clipRanges(matches, start, end), (part) => (
        <Fragment key={part.start}>
          {renderQaChars(chunk.text.slice(part.start, part.end), visibleWhitespace, nbspLabel)}
        </Fragment>
      ));
      return chunk.highlight ? (
        <mark
          key={index}
          className={cn(
            "rounded-sm box-decoration-clone px-0.5 font-medium text-foreground underline decoration-2 underline-offset-4",
            TOKEN_MARK[tone],
          )}
        >
          {characters}
        </mark>
      ) : (
        <Text tagName="span" size="inherit" key={index}>
          {characters}
        </Text>
      );
    });
  };
  return (
    <p
      dir="auto"
      lang={contentLang(lang)}
      className={cn("text-sm whitespace-pre-wrap wrap-anywhere", lineClamp && "line-clamp-3")}
    >
      {text ? (
        <MessageText
          text={text}
          source={source}
          translations={translations}
          overLimit={overLimit}
          renderText={markWords}
          drawChip={(chip) => {
            if (matchingTokens.includes(chip.label)) {
              return tone === "error" ? "problem" : undefined;
            }
            // A word inside a plural block, or a space people asked to see, needs its own mark.
            return visibleWhitespace || matchingTokens.some((token) => chip.label.includes(token))
              ? "text"
              : undefined;
          }}
        />
      ) : (
        <Text tagName="span" tone="critical" fontStyle="italic" size="inherit">
          {intl.formatMessage(m.emptyText)}
        </Text>
      )}
    </p>
  );
}

function splitAtTokens(text: string, tokens: readonly string[]) {
  const chunks: { text: string; highlight: boolean }[] = [];
  for (let index = 0; index < text.length;) {
    const token = tokens.find((value) => text.startsWith(value, index));
    if (token) {
      chunks.push({ text: token, highlight: true });
      index += token.length;
    } else {
      const previous = chunks.at(-1);
      if (previous && !previous.highlight) previous.text += text[index];
      else chunks.push({ text: text[index]!, highlight: false });
      index++;
    }
  }
  return chunks;
}

const TOKEN_MARK: Record<FindingTone, string> = {
  error: "bg-destructive-muted decoration-destructive",
  warning: "bg-warning-muted decoration-warning",
  settled: "bg-muted decoration-muted-foreground",
};

const NBSP = "\u00a0";

function visibleWhitespaceMark(char: string): string | null {
  if (char === " ") return "·";
  if (char === "\t") return "⇥";
  if (char === "\n") return "↵\n";
  if (char === "\r") return "␍";
  return null;
}

function takeRun(value: string, start: number, char: string): number {
  let end = start + 1;
  while (end < value.length && value[end] === char) end += 1;
  return end;
}

function renderQaChars(value: string, visibleWhitespace: boolean, nbspLabel: string): ReactNode {
  const nodes: ReactNode[] = [];
  for (let index = 0; index < value.length;) {
    const char = value[index]!;
    if (char === NBSP) {
      const end = takeRun(value, index, NBSP);
      const count = end - index;
      nodes.push(
        <Tooltip key={`nbsp-${index}`}>
          <TooltipTrigger
            render={
              <mark
                aria-label={nbspLabel}
                className="rounded-sm bg-warning-muted-hover px-0.5 text-foreground"
              />
            }
          >
            {(visibleWhitespace ? "·" : NBSP).repeat(count)}
          </TooltipTrigger>
          <TooltipContent>{nbspLabel}</TooltipContent>
        </Tooltip>,
      );
      index = end;
      continue;
    }
    const mark = visibleWhitespace ? visibleWhitespaceMark(char) : null;
    if (mark) {
      const end = takeRun(value, index, char);
      nodes.push(
        <Text tagName="span" key={index} tone="subtle" size="inherit">
          {mark.repeat(end - index)}
        </Text>,
      );
      index = end;
      continue;
    }
    const previous = nodes.at(-1);
    if (typeof previous === "string") nodes[nodes.length - 1] = previous + char;
    else nodes.push(char);
    index += 1;
  }
  return nodes;
}
