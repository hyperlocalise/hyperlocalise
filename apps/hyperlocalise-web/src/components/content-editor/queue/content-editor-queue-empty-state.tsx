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
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";
import {
  countAdvancedQueueFilterFields,
  isCatQueueFilterEmpty,
  withoutShownScope,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { contentEditorQueueEmptyStateMessages as messages } from "./content-editor-queue-empty-state.messages";
import type { ContentEditorQueueFilter } from "./content-editor-queue-filter";
import { queueFilterQualifierLabel } from "./content-editor-queue-filter-menu";
import { queueFilterMessageByValue } from "./content-editor-queue-filter-messages";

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

/** One line per filter that is on, in the order the toolbar shows them. */
export function describeContentEditorQueueFilters(
  intl: IntlShape,
  filters: ContentEditorQueueActiveFilters,
): string[] {
  const lines: string[] = [];
  if (filters.queueFilter !== "all") {
    const filter = intl.formatMessage(queueFilterMessageByValue[filters.queueFilter]);
    lines.push(
      filters.queueFilterQualifier
        ? intl.formatMessage(messages.activeFilterWithQualifier, {
            filter,
            qualifier: queueFilterQualifierLabel(intl, filters.queueFilterQualifier),
          })
        : intl.formatMessage(messages.activeFilter, { filter }),
    );
  }
  const search = filters.search.trim();
  if (search) {
    lines.push(intl.formatMessage(messages.activeSearch, { search }));
  }
  const tags = filters.tagsShown ? (filters.queueAdvanced?.includeLabelIds ?? []) : [];
  if (tags.length > 0) {
    lines.push(
      intl.formatMessage(messages.activeTags, {
        count: tags.length,
        tags: intl.formatList(tags, { type: "conjunction" }),
      }),
    );
  }
  const others = countAdvancedQueueFilterFields(
    withoutShownScope(filters.queueAdvanced, filters.tagsShown),
  );
  if (others > 0) {
    lines.push(intl.formatMessage(messages.activeAdvanced, { count: others }));
  }
  return lines;
}

/**
 * What an empty string list says: why it is empty and, when filters hide every string, which
 * ones are on, with a Reset that turns them off.
 */
export function ContentEditorQueueEmptyState({
  copy,
  showSpinner = false,
  filters,
  onReset,
  className,
}: {
  copy: { message: MessageDescriptor; values?: Record<string, string> };
  showSpinner?: boolean;
  filters?: ContentEditorQueueActiveFilters;
  onReset?: () => void;
  className?: string;
}) {
  const intl = useIntl();
  const filtered = filters ? isContentEditorQueueFiltered(filters) : false;
  const lines = filters && filtered ? describeContentEditorQueueFilters(intl, filters) : [];

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 text-center text-sm text-muted-foreground",
        className,
      )}
      data-testid="content-editor-queue-empty"
    >
      <p className="flex items-center gap-2">
        {showSpinner ? <Spinner /> : null}
        <FormattedMessage {...copy.message} values={copy.values} />
      </p>
      {lines.length > 0 ? (
        <ul
          className="flex max-w-full flex-wrap justify-center gap-1.5"
          aria-label={intl.formatMessage(messages.activeFiltersAria)}
        >
          {lines.map((line) => (
            <li key={line} className="max-w-full">
              <Badge variant="secondary" className="max-w-full truncate">
                {line}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {filtered && onReset ? (
        <Button type="button" variant="outline" size="sm" onClick={onReset}>
          <ArrowCounterClockwiseIcon data-icon="inline-start" />
          <FormattedMessage {...messages.reset} />
        </Button>
      ) : null}
    </div>
  );
}
