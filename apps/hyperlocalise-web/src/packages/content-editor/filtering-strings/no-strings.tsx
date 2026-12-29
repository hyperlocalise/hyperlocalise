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
import { Box } from "@/components/ui/layout/box";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { CommentIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { NothingFound } from "@/components/ui/nothing-found";
import { cn } from "@/lib/primitives/cn";
import {
  countAdvancedQueueFilterFields,
  isCatQueueFilterEmpty,
  withoutShownScope,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { parseTranslatedByQualifier } from "@/lib/projects/translations/translated-by-qualifier";

import { contentEditorQueueEmptyStateMessages as messages } from "./no-strings.messages";
import type { ContentEditorQueueFilter } from "./queue-filter";
import { queueFilterQualifierLabel } from "./filter-menu";
import { queueFilterMessageByValue } from "./filter-names";
import { contentEditorTranslatedByMessages } from "./translated-by.messages";
import type { RenderTranslatedByOptions, TranslatedByOption } from "./translated-by-options";

/** The filters that narrow the list: a quick filter, a search, tags and the Filters dialog. */
export type ContentEditorQueueActiveFilters = {
  queueFilter: ContentEditorQueueFilter;
  search: string;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  /** Native projects search by tag, so their tags are named; other projects count them. */
  tagsShown: boolean;
};

/** Whether any filter narrows the list. A key job's scope is not a filter: Reset keeps it. */
export function isContentEditorQueueFiltered(filters: ContentEditorQueueActiveFilters) {
  return (
    filters.queueFilter !== "all" ||
    filters.search.trim().length > 0 ||
    Boolean(filters.queueFilterQualifier) ||
    !isCatQueueFilterEmpty(withoutShownScope(filters.queueAdvanced, false))
  );
}

/**
 * Whether the filter is "Translated by" a member or a job. Its option is `user:<id>` or
 * `job:<id>`, whose name only the member and job lists have.
 */
function namesTranslatedByAuthor(filters: ContentEditorQueueActiveFilters) {
  if (filters.queueFilter !== "translated_by") return false;
  const author = parseTranslatedByQualifier(filters.queueFilterQualifier);
  return author?.kind === "member" || author?.kind === "job";
}

/** How the search was read, when it isn't plain text. The title quotes the text itself. */
function searchKindMessage(advanced: ContentEditorAdvancedQueueFilter | undefined) {
  if (advanced?.regex) return messages.regexSearch;
  return advanced?.wholeWord ? messages.wholeWordSearch : null;
}

/** The name of the quick filter's option, or undefined to name the filter alone. */
function qualifierName(
  intl: IntlShape,
  filters: ContentEditorQueueActiveFilters,
  authorName: string | undefined,
) {
  const qualifier = filters.queueFilterQualifier;
  if (!qualifier) return undefined;
  if (filters.queueFilter !== "translated_by") return queueFilterQualifierLabel(intl, qualifier);
  if (parseTranslatedByQualifier(qualifier)?.kind === "agent") {
    return intl.formatMessage(contentEditorTranslatedByMessages.agent);
  }
  // Never an id: until the member or job's name is known, the filter is named alone.
  return authorName;
}

/**
 * One line per filter that is on, in the order the toolbar shows them. `authorName` names the
 * member or job of a "Translated by" filter, as its menu does.
 */
export function describeContentEditorQueueFilters(
  intl: IntlShape,
  filters: ContentEditorQueueActiveFilters,
  authorName?: string,
): string[] {
  const lines: string[] = [];
  if (filters.queueFilter !== "all") {
    const filter = intl.formatMessage(queueFilterMessageByValue[filters.queueFilter]);
    const qualifier = qualifierName(intl, filters, authorName);
    lines.push(
      qualifier
        ? intl.formatMessage(messages.activeFilterWithQualifier, { filter, qualifier })
        : intl.formatMessage(messages.activeFilter, { filter }),
    );
  }
  const statuses = filters.queueAdvanced?.statuses ?? [];
  if (statuses.length > 0) {
    lines.push(
      intl.formatMessage(messages.activeStatuses, {
        statuses: intl.formatList(
          statuses.map((status) => intl.formatMessage(queueFilterMessageByValue[status])),
          { type: "disjunction" },
        ),
      }),
    );
  }
  const searchKind = filters.search.trim() ? searchKindMessage(filters.queueAdvanced) : null;
  if (searchKind) lines.push(intl.formatMessage(searchKind));
  const tags = filters.tagsShown ? (filters.queueAdvanced?.includeLabelIds ?? []) : [];
  if (tags.length > 0) {
    lines.push(
      intl.formatMessage(messages.activeTags, {
        count: tags.length,
        tags: intl.formatList(tags, { type: "conjunction" }),
      }),
    );
  }
  const commentText = filters.queueAdvanced?.commentText;
  if (commentText) {
    lines.push(intl.formatMessage(messages.activeCommentText, { text: commentText }));
  }
  const others = countAdvancedQueueFilterFields({
    ...withoutShownScope(filters.queueAdvanced, filters.tagsShown),
    commentText: undefined,
    statuses: undefined,
  });
  if (others > 0) {
    lines.push(intl.formatMessage(messages.activeAdvanced, { count: others }));
  }
  return lines;
}

function ActiveFilterList({ lines }: { lines: string[] }) {
  const intl = useIntl();
  if (lines.length === 0) return null;
  return (
    <Row
      tagName="ul"
      spacing="1u"
      alignX="center"
      wrap="wrap"
      constrainChildren={false}
      aria-label={intl.formatMessage(messages.activeFiltersAria)}
    >
      {lines.map((line) => (
        <Box tagName="li" key={line} minWidth="0">
          <Badge variant="secondary" maxWidth="full">
            <Text tagName="span" lineClamp={1} size="inherit">
              {line}
            </Text>
          </Badge>
        </Box>
      ))}
    </Row>
  );
}

/** The name of the member or job that a "Translated by" filter is about. */
function authorNameOf(
  options: readonly TranslatedByOption[],
  filters: ContentEditorQueueActiveFilters,
) {
  const qualifier = filters.queueFilterQualifier ?? "";
  // Member ids are compared without case, as go-svc reads them.
  return options.find(
    (option) =>
      option.qualifier === qualifier ||
      (qualifier.startsWith("user:") && option.qualifier.toLowerCase() === qualifier.toLowerCase()),
  )?.label;
}

/**
 * What an empty string list says: why it is empty or, when a search or filters hide every string,
 * what was searched, which filters are on, and how to clear each.
 */
export function ContentEditorQueueEmptyState({
  copy,
  showSpinner = false,
  filters,
  onClearSearch,
  onClearFilters,
  onSearchComments,
  renderTranslatedByOptions,
  className,
}: {
  /** Why there are no strings, when nothing hides them. */
  copy: { message: MessageDescriptor; values?: Record<string, string> };
  showSpinner?: boolean;
  filters?: ContentEditorQueueActiveFilters;
  onClearSearch?: () => void;
  /** Turns off the filter, tags and the Filters dialog, and keeps the search. */
  onClearFilters?: () => void;
  /** Looks for the search in comments instead. Left out where comments can't be searched. */
  onSearchComments?: () => void;
  /** Names the member or job of a "Translated by" filter. */
  renderTranslatedByOptions?: RenderTranslatedByOptions;
  className?: string;
}) {
  const intl = useIntl();
  const linesOf = (authorName?: string) =>
    filters ? describeContentEditorQueueFilters(intl, filters, authorName) : [];

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 text-center text-sm text-muted-foreground",
        className,
      )}
      data-testid="content-editor-queue-empty"
    >
      {filters && isContentEditorQueueFiltered(filters) ? (
        <NothingFound
          things="strings"
          size="compact"
          query={filters.search}
          isFiltered={isContentEditorQueueFiltered({ ...filters, search: "" })}
          onClearSearch={onClearSearch}
          onClearFilters={onClearFilters}
          details={
            renderTranslatedByOptions && namesTranslatedByAuthor(filters) ? (
              renderTranslatedByOptions((options) => (
                <ActiveFilterList lines={linesOf(authorNameOf(options, filters))} />
              ))
            ) : (
              <ActiveFilterList lines={linesOf()} />
            )
          }
        >
          {filters.search.trim() && onSearchComments ? (
            <Button type="button" variant="outline" size="sm" onClick={onSearchComments}>
              <CommentIcon data-icon="inline-start" />
              <FormattedMessage {...messages.searchComments} />
            </Button>
          ) : null}
        </NothingFound>
      ) : (
        <Row tagName="p" spacing="1u" alignY="center" width="auto">
          {showSpinner ? <Spinner /> : null}
          <FormattedMessage {...copy.message} values={copy.values} />
        </Row>
      )}
    </div>
  );
}
