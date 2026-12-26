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

import { Language, LanguageList } from "@/components/ui/language";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import type { DictionaryWord } from "../dictionary-word";
import { isSpellcheckPhrase } from "@/lib/spellcheck-dictionary/normalize-word";
import { calendarDay, calendarDaysBetween, displayTimeZone } from "@/lib/time-zone/calendar-day";

import { dictionaryWordPopoverMessages as messages } from "./dictionary-word-popover.messages";
import { dictionaryWordsPanelMessages } from "../dictionary-words-panel.messages";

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
      <PopoverTrigger
        render={
          <button
            type="button"
            className="touch-area relative -mx-1 max-w-[calc(100%+0.5rem)] cursor-pointer rounded-sm px-1 text-start wrap-break-word outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"
          />
        }
      >
        {word.word}
        {isSpellcheckPhrase(word.word) ? (
          <Text tagName="span" weight="regular" tone="subtle" size="inherit">
            {" · "}
            <FormattedMessage {...dictionaryWordsPanelMessages.phrase} />
          </Text>
        ) : null}
        {word.matchCase ? " " : null}
        {word.matchCase ? (
          <Badge variant="outline">
            <Text tagName="span" size="inherit" aria-hidden>
              <FormattedMessage {...messages.matchCaseBadge} />
            </Text>
            <VisuallyHidden>
              <FormattedMessage {...messages.matchCaseBadgeLabel} />
            </VisuallyHidden>
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="start" spacing="1.5u" sideOffset={6}>
        <PopoverHeader>
          <PopoverTitle>{word.word}</PopoverTitle>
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
        <Row spacing="1.5u" alignX="spaceBetween" alignY="start" width="auto">
          <Box display="grid" minWidth="0" spacing="0.25u">
            <Label htmlFor={switchId}>
              <FormattedMessage {...messages.matchCase} />
            </Label>
            <Text id={helpId} size="small" breakBehavior="word" tone="subtle">
              <FormattedMessage {...messages.matchCaseHelp} values={{ word: word.word }} />
            </Text>
          </Box>
          <ViewOnlyFields when={!canEdit}>
            <Switch
              id={switchId}
              aria-describedby={helpId}
              checked={word.matchCase === true}
              disabled={pending}
              onCheckedChange={(checked) => onMatchCaseChange(word, checked)}
            />
          </ViewOnlyFields>
        </Row>
        <Box display="grid" spacing="0.25u" border="top" paddingTop="1.5u" textSize="xsmall">
          <Text tagName="span" weight="semibold" size="inherit">
            <FormattedMessage {...messages.appliesTo} />
          </Text>
          <Text tagName="span" tone="subtle" size="inherit">
            {sharedVariants === null ? (
              <FormattedMessage
                {...messages.appliesToLocale}
                values={{ locale: <Language locale={word.locale} show="code" /> }}
              />
            ) : sharedVariants.length === 0 ? (
              <FormattedMessage
                {...messages.appliesToAnyVariant}
                values={{ locale: <Language locale={word.locale} show="code" /> }}
              />
            ) : (
              <FormattedMessage
                {...messages.appliesToVariants}
                values={{
                  locale: <Language locale={word.locale} show="code" />,
                  variants: <LanguageList locales={sharedVariants} show="code" />,
                }}
              />
            )}
          </Text>
        </Box>
      </PopoverContent>
    </Popover>
  );
}
