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
import { ListEnd } from "@/components/ui/list-end";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import {
  Timeline,
  TimelineEntry,
  TimelineSkeleton,
  type TimelineAction,
} from "@/components/ui/timeline";
import { Text } from "@/components/ui/typography";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { activityLogTimelineActor } from "@/packages/workspace/following-activity/activity-log-actor";

import { dictionaryStatusLabel, type DictionaryStatus } from "./dictionary-status";
import { dictionaryActivityMessages as messages } from "./dictionary-activity-sheet.messages";

/** One thing that happened to a dictionary. What `payload` holds depends on the event. */
export type DictionaryActivityEvent = {
  id: string;
  eventType: string;
  actor: Record<string, unknown>;
  target: Record<string, unknown>;
  payload: Record<string, unknown>;
  createdAt: string;
};

/** The events behind each filter, for the app to load. "All" has none, which means every event. */
export const DICTIONARY_ACTIVITY_EVENTS = {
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
export type DictionaryActivityFilter = keyof typeof DICTIONARY_ACTIVITY_EVENTS;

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

const EVENT_ACTIONS: Partial<Record<string, TimelineAction>> = {
  dictionary_words_added: "add",
  dictionary_words_removed: "remove",
  dictionary_words_moved: "edit",
  dictionary_word_match_case_changed: "edit",
  dictionary_imported: "import",
  dictionary_status_changed: "edit",
  dictionary_updated: "edit",
  dictionary_project_attached: "add",
  dictionary_project_detached: "remove",
  dictionary_created: "add",
};

const strong = (chunks: ReactNode[]) => (
  <Text tagName="span" weight="medium" size="inherit">
    {chunks}
  </Text>
);

/** An event as a sentence. */
function describe(item: DictionaryActivityEvent, actor: ReactNode, intl: IntlShape): ReactNode {
  const payload = item.payload;
  const rich = { actor: () => actor, b: strong };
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

function DictionaryActivityRow({
  item,
  action,
}: {
  item: DictionaryActivityEvent;
  action: TimelineAction;
}) {
  const intl = useIntl();
  const skipped = number(item.payload.skippedCount);
  return (
    <TimelineEntry
      actor={activityLogTimelineActor(item.actor)}
      action={action}
      at={item.createdAt}
      title={(name) => describe(item, name, intl)}
      details={
        item.eventType === "dictionary_imported" ? (
          <Text tagName="span" size="inherit">
            {intl.formatMessage(
              skipped > 0 ? messages.importSummarySkipped : messages.importSummary,
              {
                b: strong,
                added: intl.formatNumber(number(item.payload.itemCount)),
                skipped: intl.formatNumber(skipped),
                locale: text(item.payload.locale),
              },
            )}
          </Text>
        ) : null
      }
    />
  );
}

/** What people did to a dictionary, by day. */
export function DictionaryActivitySheet({
  open,
  onOpenChange,
  dictionaryName,
  filter,
  onFilterChange,
  events,
  isLoading,
  loadError,
  hasMore,
  isLoadingMore,
  onLoadMore,
  olderNotice,
  now,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dictionaryName: string;
  filter: DictionaryActivityFilter;
  onFilterChange: (filter: DictionaryActivityFilter) => void;
  /** Newest first. */
  events: readonly DictionaryActivityEvent[];
  isLoading: boolean;
  loadError: { message: string; onRetry: () => void } | null;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  /** Why older changes don't show, such as a `PlanHistoryNotice`. */
  olderNotice?: ReactNode;
  /** Fixes today, for stories and tests. */
  now?: number;
}) {
  const intl = useIntl();
  // A newer server can send an event that this panel can't describe.
  const items = events.filter(({ eventType }) => EVENT_ACTIONS[eventType]);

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
          {(Object.keys(DICTIONARY_ACTIVITY_EVENTS) as DictionaryActivityFilter[]).map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={option === filter ? "secondary" : "outline"}
              aria-pressed={option === filter}
              shape="pill"
              onClick={() => onFilterChange(option)}
            >
              {intl.formatMessage(FILTER_LABELS[option])}
            </Button>
          ))}
        </Box>
        <ScrollArea overscroll="contain" height="fill">
          <Box paddingX="2u" paddingBottom="3u">
            {isLoading ? (
              <Box paddingTop="1u">
                <TimelineSkeleton rows={4} />
              </Box>
            ) : loadError ? (
              <LoadError title={loadError.message} onRetry={loadError.onRetry} />
            ) : items.length === 0 && olderNotice ? (
              olderNotice
            ) : items.length === 0 ? (
              <Box tagName="p" paddingTop="1u" textSize="small" textTone="subtle">
                <FormattedMessage {...messages.empty} />
              </Box>
            ) : (
              <Box display="grid" spacing="3u">
                <Timeline
                  items={items}
                  keyOf={({ id }) => id}
                  timeOf={({ createdAt }) => createdAt}
                  now={now}
                >
                  {(item) => (
                    <DictionaryActivityRow
                      item={item}
                      action={EVENT_ACTIONS[item.eventType] ?? "edit"}
                    />
                  )}
                </Timeline>
                {hasMore ? (
                  <ListEnd
                    shown={items.length}
                    onShowMore={onLoadMore}
                    isLoadingMore={isLoadingMore}
                  />
                ) : (
                  olderNotice
                )}
              </Box>
            )}
          </Box>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
