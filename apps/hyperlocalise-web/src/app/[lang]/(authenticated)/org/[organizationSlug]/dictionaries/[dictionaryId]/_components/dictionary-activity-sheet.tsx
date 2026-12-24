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
import { useState, type ReactNode } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { List } from "@/components/ui/list";
import { ScrollArea } from "@/components/ui/scroll-area";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { ActivityLogItem } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";
import { calendarDay, calendarDaysBetween, displayTimeZone } from "@/lib/time-zone/calendar-day";

import { dictionaryStatusLabel, type DictionaryStatus } from "../../_components/dictionary-status";
import { dictionaryActivityMessages as messages } from "./dictionary-activity-sheet.messages";

const PAGE_SIZE = 30;

const FILTERS = {
  all: [] as string[],
  words: [
    "dictionary_words_added",
    "dictionary_words_removed",
    "dictionary_words_moved",
    "dictionary_word_match_case_changed",
  ],
  imports: ["dictionary_imported"],
  settings: [
    "dictionary_created",
    "dictionary_updated",
    "dictionary_status_changed",
    "dictionary_project_attached",
    "dictionary_project_detached",
  ],
};
type ActivityFilter = keyof typeof FILTERS;

const FILTER_LABELS = {
  all: messages.filterAll,
  words: messages.filterWords,
  imports: messages.filterImports,
  settings: messages.filterSettings,
} as const;

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function statusName(value: unknown, intl: IntlShape): string {
  const status = text(value);
  return status === "active" || status === "draft" || status === "archived"
    ? dictionaryStatusLabel(status as DictionaryStatus, intl)
    : status;
}

/** One activity entry as a sentence, or null for an event this panel doesn't describe. */
function describe(item: ActivityLogItem, intl: IntlShape): ReactNode {
  const actorName = text(item.actor.displayName);
  const payload = item.payload;
  const rich = {
    actor: () => (
      <Text tagName="span" weight="semibold" tone="content" size="inherit">
        {actorName}
      </Text>
    ),
    b: (chunks: ReactNode[]) => (
      <Text tagName="span" weight="semibold" tone="content" size="inherit">
        {chunks}
      </Text>
    ),
  };
  const project = text(item.target.displayName) || intl.formatMessage(messages.aProject);
  switch (item.eventType) {
    case "dictionary_words_added":
    case "dictionary_words_removed": {
      const words = strings(payload.words);
      const total = Math.max(number(payload.itemCount), words.length);
      const added = item.eventType === "dictionary_words_added";
      const more = total - words.length;
      const descriptor =
        more > 0
          ? added
            ? messages.wordsAddedMore
            : messages.wordsRemovedMore
          : added
            ? messages.wordsAdded
            : messages.wordsRemoved;
      return intl.formatMessage(descriptor, {
        ...rich,
        words: intl.formatList(words, { type: "conjunction" }),
        more,
        locale: text(payload.locale),
      });
    }
    case "dictionary_words_moved":
      return intl.formatMessage(messages.wordsMoved, {
        ...rich,
        count: number(payload.itemCount),
        locale: text(payload.locale),
      });
    case "dictionary_word_match_case_changed":
      return intl.formatMessage(
        payload.matchCase === true ? messages.matchCaseOn : messages.matchCaseOff,
        { ...rich, word: text(payload.word), locale: text(payload.locale) },
      );
    case "dictionary_imported":
      return text(payload.fileName)
        ? intl.formatMessage(messages.imported, { ...rich, fileName: text(payload.fileName) })
        : intl.formatMessage(messages.importedWithoutFile, {
            ...rich,
            locale: text(payload.locale),
          });
    case "dictionary_status_changed":
      return intl.formatMessage(messages.statusChanged, {
        ...rich,
        from: statusName(payload.from, intl),
        to: statusName(payload.to, intl),
      });
    case "dictionary_updated": {
      const fields = strings(payload.fields);
      return intl.formatMessage(
        fields.length > 0 && fields.every((field) => field === "sharedLocales")
          ? messages.variantsUpdated
          : messages.updated,
        rich,
      );
    }
    case "dictionary_project_attached":
      return intl.formatMessage(messages.attached, { ...rich, project });
    case "dictionary_project_detached":
      return intl.formatMessage(messages.detached, { ...rich, project });
    case "dictionary_created":
      return intl.formatMessage(
        payload.duplicatedFrom ? messages.duplicated : messages.created,
        rich,
      );
    default:
      return null;
  }
}

export function DictionaryActivitySheet({
  open,
  onOpenChange,
  organizationSlug,
  dictionaryId,
  dictionaryName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  dictionaryId: string;
  dictionaryName: string;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [now] = useState(() => new Date());

  const activity = useInfiniteQuery({
    queryKey: ["dictionary-activity", organizationSlug, dictionaryId, filter],
    enabled: open,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      try {
        return await client.activityLog.list(organizationSlug, {
          targetKind: "dictionary",
          targetId: dictionaryId,
          eventTypes: FILTERS[filter],
          limit: PAGE_SIZE,
          ...(pageParam ? { cursor: pageParam } : {}),
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

  const items = (activity.data?.pages.flatMap((page) => page.activityLogs) ?? [])
    .map((item) => ({ item, sentence: describe(item, intl) }))
    .filter((entry) => entry.sentence !== null);

  const timeZone = displayTimeZone(intl);
  const groups: { key: string; label: string; entries: typeof items }[] = [];
  for (const entry of items) {
    const date = new Date(entry.item.createdAt);
    const key = calendarDay(date, timeZone);
    const daysAgo = calendarDaysBetween(date, now, timeZone);
    let group = groups.find((candidate) => candidate.key === key);
    if (!group) {
      group = {
        key,
        label:
          daysAgo === 0
            ? intl.formatMessage(messages.today)
            : daysAgo === 1
              ? intl.formatMessage(messages.yesterday)
              : intl.formatDate(date, { weekday: "long", month: "short", day: "numeric" }),
        entries: [],
      };
      groups.push(group);
    }
    group.entries.push(entry);
  }

  function when(createdAt: string): string {
    const date = new Date(createdAt);
    const daysAgo = calendarDaysBetween(date, now, timeZone);
    const minutes = Math.round((now.getTime() - date.getTime()) / 60_000);
    if (daysAgo === 0) {
      return minutes < 60
        ? intl.formatRelativeTime(-Math.max(minutes, 0), "minute", { numeric: "auto" })
        : intl.formatRelativeTime(-Math.round(minutes / 60), "hour", { numeric: "auto" });
    }
    const time = intl.formatTime(date, { hour: "2-digit", minute: "2-digit" });
    return daysAgo === 1
      ? intl.formatMessage(messages.yesterdayAt, { time })
      : intl.formatDate(date, {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="md">
        <SheetHeader divider>
          <SheetTitle>
            <FormattedMessage {...messages.title} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...messages.description} values={{ name: dictionaryName }} />
          </SheetDescription>
        </SheetHeader>
        <Box
          role="group"
          aria-label={intl.formatMessage(messages.filterLabel)}
          display="flex"
          flexWrap="wrap"
          spacing="1u"
          paddingX="2u"
          paddingY="1.5u"
        >
          {(Object.keys(FILTERS) as ActivityFilter[]).map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={option === filter ? "secondary" : "outline"}
              aria-pressed={option === filter}
              shape="pill"
              onClick={() => setFilter(option)}
            >
              {intl.formatMessage(FILTER_LABELS[option])}
            </Button>
          ))}
        </Box>
        <ScrollArea overscroll="contain" height="fill">
          <Box paddingX="2u" paddingBottom="3u">
            {activity.isLoading ? (
              <Box display="grid" spacing="2u" paddingTop="1u">
                {[0, 1, 2, 3].map((index) => (
                  <Row key={index} spacing="1.5u" width="auto">
                    <Skeleton shape="round" size={7} />
                    <Box display="grid" flexSize="grow" spacing="0.75u">
                      <Skeleton height={3.5} width="4/5" />
                      <Skeleton height={3} width={24} />
                    </Box>
                  </Row>
                ))}
              </Box>
            ) : activity.isError ? (
              <LoadError title={activity.error.message} onRetry={() => void activity.refetch()} />
            ) : groups.length === 0 ? (
              <Box tagName="p" paddingTop="1u" textSize="small" textTone="subtle">
                <FormattedMessage {...messages.empty} />
              </Box>
            ) : (
              <Box display="grid" spacing="2.5u">
                {groups.map((group) => (
                  <Box tagName="section" key={group.key} display="grid" spacing="1.5u">
                    <Title
                      tagName="h3"
                      typographyRole="label-title"
                      weight="semibold"
                      tone="subtle"
                    >
                      {group.label}
                    </Title>
                    <List ordered spacing="2u">
                      {group.entries.map(({ item, sentence }) => {
                        const actorName = text(item.actor.displayName);
                        const imported = item.eventType === "dictionary_imported";
                        return (
                          <Row tagName="li" key={item.id} spacing="1.5u" width="auto">
                            <span
                              aria-hidden
                              className={cn(
                                "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-2xs font-semibold",
                                identityTintClass(actorName),
                              )}
                            >
                              {identityInitials(actorName)}
                            </span>
                            <Box display="grid" minWidth="0" flexSize="grow" spacing="0.5u">
                              <Text size="small" tone="subtle">
                                {sentence}
                              </Text>
                              {imported ? (
                                <Box display="flex">
                                  <Box
                                    tagName="p"
                                    borderRadius="standard"
                                    border="standard"
                                    background="muted"
                                    paddingX="1.25u"
                                    paddingY="0.75u"
                                    textSize="xsmall"
                                    textTone="subtle"
                                  >
                                    {intl.formatMessage(
                                      number(item.payload.skippedCount) > 0
                                        ? messages.importSummarySkipped
                                        : messages.importSummary,
                                      {
                                        b: (chunks: ReactNode[]) => (
                                          <Text
                                            tagName="span"
                                            weight="semibold"
                                            tone="content"
                                            size="inherit"
                                          >
                                            {chunks}
                                          </Text>
                                        ),
                                        added: intl.formatNumber(number(item.payload.itemCount)),
                                        skipped: intl.formatNumber(
                                          number(item.payload.skippedCount),
                                        ),
                                        locale: text(item.payload.locale),
                                      },
                                    )}
                                  </Box>
                                </Box>
                              ) : null}
                              <Text size="xsmall" tone="subtle">
                                {when(item.createdAt)}
                              </Text>
                            </Box>
                          </Row>
                        );
                      })}
                    </List>
                  </Box>
                ))}
                {activity.hasNextPage ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    width="content"
                    disabled={activity.isFetchingNextPage}
                    onClick={() => void activity.fetchNextPage()}
                  >
                    <FormattedMessage {...messages.loadMore} />
                  </Button>
                ) : null}
              </Box>
            )}
          </Box>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
