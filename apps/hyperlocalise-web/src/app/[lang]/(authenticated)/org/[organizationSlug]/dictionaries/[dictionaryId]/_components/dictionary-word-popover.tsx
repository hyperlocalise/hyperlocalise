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
import { useId } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import type { DictionaryWord } from "@/lib/spellcheck-dictionary/client";
import { isSpellcheckPhrase } from "@/lib/spellcheck-dictionary/normalize-word";
import { calendarDay, calendarDaysBetween, displayTimeZone } from "@/lib/time-zone/calendar-day";

import { dictionaryWordPopoverMessages as messages } from "./dictionary-word-popover.messages";
import { dictionaryWordsPanelMessages } from "./dictionary-words-panel.messages";

export function formatAdded(createdAt: string, now: number, intl: IntlShape): string {
  const date = new Date(createdAt);
  const elapsed = now - date.getTime();
  const timeZone = displayTimeZone(intl);
  const daysAgo = calendarDaysBetween(date, new Date(now), timeZone);
  if (daysAgo <= 0) {
    const minutes = Math.round(elapsed / 60_000);
    if (minutes < 60) {
      return intl.formatRelativeTime(-Math.max(minutes, 0), "minute", { numeric: "auto" });
    }
    return intl.formatRelativeTime(-Math.round(minutes / 60), "hour", { numeric: "auto" });
  }
  if (daysAgo === 1) {
    return intl.formatMessage(dictionaryWordsPanelMessages.yesterday);
  }
  const year = (at: Date) => calendarDay(at, timeZone).slice(0, 4);
  return intl.formatDate(date, {
    month: "short",
    day: "numeric",
    ...(year(date) === year(new Date(now)) ? {} : { year: "numeric" }),
  });
}

/** A word in the list. Selecting it shows who added it, Match case and where it applies. */
export function DictionaryWordPopover({
  word,
  now,
  canEdit,
  pending,
  sharedVariants,
  onMatchCaseChange,
}: {
  word: DictionaryWord;
  now: number;
  canEdit: boolean;
  /** Match case is being saved. */
  pending: boolean;
  /** Variants that use this locale's words; null when it shares none. */
  sharedVariants: readonly string[] | null;
  onMatchCaseChange: (word: DictionaryWord, matchCase: boolean) => void;
}) {
  const intl = useIntl();
  const switchId = useId();
  const helpId = useId();
  const when = formatAdded(word.createdAt, now, intl);

  return (
    <Popover>
      <PopoverTrigger className="max-w-full cursor-pointer rounded-sm text-start wrap-break-word outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {word.word}
        {isSpellcheckPhrase(word.word) ? (
          <span className="font-normal text-muted-foreground">
            {" · "}
            <FormattedMessage {...dictionaryWordsPanelMessages.phrase} />
          </span>
        ) : null}
        {word.matchCase ? (
          <Badge variant="outline" className="ms-1.5 align-middle">
            <span aria-hidden>
              <FormattedMessage {...messages.matchCaseBadge} />
            </span>
            <span className="sr-only">
              <FormattedMessage {...messages.matchCaseBadgeLabel} />
            </span>
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="start" spacing="1.5u" className="grid" sideOffset={6}>
        <PopoverHeader>
          <PopoverTitle className="wrap-break-word">{word.word}</PopoverTitle>
          <PopoverDescription>
            {word.source === "import"
              ? intl.formatMessage(messages.addedFromFile, { when })
              : intl.formatMessage(messages.addedBy, {
                  name:
                    word.createdBy?.name ??
                    intl.formatMessage(dictionaryWordsPanelMessages.unknownMember),
                  when,
                })}
          </PopoverDescription>
        </PopoverHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="grid min-w-0 gap-0.5">
            <Label htmlFor={switchId}>
              <FormattedMessage {...messages.matchCase} />
            </Label>
            <p id={helpId} className="text-xs wrap-break-word text-muted-foreground">
              <FormattedMessage {...messages.matchCaseHelp} values={{ word: word.word }} />
            </p>
          </div>
          <Switch
            id={switchId}
            aria-describedby={helpId}
            checked={word.matchCase === true}
            disabled={!canEdit || pending}
            onCheckedChange={(checked) => onMatchCaseChange(word, checked)}
          />
        </div>
        <div className="grid gap-0.5 border-t border-border pt-3 text-xs">
          <span className="font-semibold">
            <FormattedMessage {...messages.appliesTo} />
          </span>
          <span className="text-muted-foreground">
            {sharedVariants === null
              ? intl.formatMessage(messages.appliesToLocale, { locale: word.locale })
              : sharedVariants.length === 0
                ? intl.formatMessage(messages.appliesToAnyVariant, { locale: word.locale })
                : intl.formatMessage(messages.appliesToVariants, {
                    locale: word.locale,
                    variants: intl.formatList(sharedVariants, { type: "unit" }),
                  })}
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
