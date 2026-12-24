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
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import {
  countAdvancedQueueFilterFields,
  isCatQueueFilterEmpty,
  withoutShownScope,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { parseTranslatedByQualifier } from "@/lib/projects/translations/translated-by-qualifier";

import { contentEditorQueueEmptyStateMessages as messages } from "./content-editor-queue-empty-state.messages";
import type { ContentEditorQueueFilter } from "./content-editor-queue-filter";
import { queueFilterQualifierLabel } from "./content-editor-queue-filter-menu";
import { queueFilterMessageByValue } from "./content-editor-queue-filter-messages";
import { contentEditorTranslatedByMessages } from "./content-editor-translated-by.messages";
import { useContentEditorTranslatedByOptions } from "./use-content-editor-translated-by-options";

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

function ActiveFilterList({ lines }: { lines: string[] }) {
  const intl = useIntl();
  if (lines.length === 0) return null;
  return (
    <Row
      tagName="ul"
      spacing="0.75u"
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

/** Loads the workspace's members and the project's jobs to name a "Translated by" filter. */
function TranslatedByActiveFilterList({
  filters,
  organizationSlug,
  projectId,
}: {
  filters: ContentEditorQueueActiveFilters;
  organizationSlug?: string;
  projectId?: string;
}) {
  const intl = useIntl();
  const { members, jobs } = useContentEditorTranslatedByOptions({ organizationSlug, projectId });
  const qualifier = filters.queueFilterQualifier ?? "";
  // Member ids are compared without case, as go-svc reads them.
  const authorName = [...members, ...jobs].find(
    (option) =>
      option.qualifier === qualifier ||
      (qualifier.startsWith("user:") && option.qualifier.toLowerCase() === qualifier.toLowerCase()),
  )?.label;
  return <ActiveFilterList lines={describeContentEditorQueueFilters(intl, filters, authorName)} />;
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
  organizationSlug,
  projectId,
  className,
}: {
  copy: { message: MessageDescriptor; values?: Record<string, string> };
  showSpinner?: boolean;
  filters?: ContentEditorQueueActiveFilters;
  onReset?: () => void;
  /** Name the member or job of a "Translated by" filter. */
  organizationSlug?: string;
  projectId?: string;
  className?: string;
}) {
  const intl = useIntl();
  const filtered = filters ? isContentEditorQueueFiltered(filters) : false;

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 text-center text-sm text-muted-foreground",
        className,
      )}
      data-testid="content-editor-queue-empty"
    >
      <Row tagName="p" spacing="1u" alignY="center" width="auto">
        {showSpinner ? <Spinner /> : null}
        <FormattedMessage {...copy.message} values={copy.values} />
      </Row>
      {filters && filtered ? (
        namesTranslatedByAuthor(filters) ? (
          <TranslatedByActiveFilterList
            filters={filters}
            organizationSlug={organizationSlug}
            projectId={projectId}
          />
        ) : (
          <ActiveFilterList lines={describeContentEditorQueueFilters(intl, filters)} />
        )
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
