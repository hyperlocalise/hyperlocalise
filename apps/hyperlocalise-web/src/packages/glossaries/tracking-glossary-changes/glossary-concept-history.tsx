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
import { useState, type ReactElement, type ReactNode } from "react";
import { ArrowCounterClockwiseIcon, ColumnsIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Timeline, TimelineEntry, TimelineSkeleton } from "@/components/ui/timeline";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
} from "@/components/ui/view-toolbar";
import { languageFilterOption } from "@/components/ui/view-toolbar-language-option";
import { NothingFound } from "@/components/ui/nothing-found";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import {
  GlossaryCategoryBadge,
  GlossaryChangeList,
} from "./describing-changes/glossary-change-visuals";
import { glossaryActivityFeedMessages as feedMessages } from "./glossary-activity-feed.messages";
import {
  describeGlossaryEvent,
  glossaryEventAction,
  glossaryEventActor,
  glossaryWayBack,
  type GlossaryHistoryEvent,
  type GlossaryWayBack,
} from "./glossary-changes";
import { glossaryActivityMessages } from "./glossary-changes.messages";
import { glossaryConceptHistoryMessages as messages } from "./glossary-concept-history.messages";

const KIND_FILTERS = [
  { value: "all", message: messages.filterAll, category: undefined },
  { value: "terms", message: messages.filterTerms, category: "term,proposal,delete" },
  { value: "status", message: messages.filterStatus, category: "status,review" },
  { value: "fields", message: messages.filterFields, category: "concept" },
] as const;
type ConceptHistoryKind = (typeof KIND_FILTERS)[number]["value"];

export type ConceptHistoryFilters = { kind: ConceptHistoryKind; locale: string | null };
export const NO_CONCEPT_HISTORY_FILTERS: ConceptHistoryFilters = { kind: "all", locale: null };

/** The categories of change that a kind stands for, or undefined for all. */
export function conceptHistoryCategories(kind: ConceptHistoryKind): string | undefined {
  return KIND_FILTERS.find((filter) => filter.value === kind)?.category;
}

/** Every change to one concept and its terms, with the way back from each one. */
export function GlossaryConceptHistory({
  conceptName,
  backLink,
  languages,
  filters,
  onFiltersChange,
  events,
  loading,
  loadError,
  retrying,
  onRetry,
  hasMore,
  loadingMore,
  onLoadMore,
  canRestore,
  onRestore,
  onCompare,
  now,
}: {
  /** Null until it is known. */
  conceptName: string | null;
  /** An empty link to the concept, which the page fills. */
  backLink: ReactElement;
  /** The languages of the glossary, to filter by. */
  languages: readonly string[];
  filters: ConceptHistoryFilters;
  onFiltersChange: (filters: ConceptHistoryFilters) => void;
  /** Newest first. */
  events: readonly GlossaryHistoryEvent[];
  loading: boolean;
  /** Why the changes couldn't be loaded. Left out when they could. */
  loadError?: string;
  retrying: boolean;
  onRetry: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  canRestore: boolean;
  /**
   * Goes back to the values of a change, or takes it back. Resolves once `events` has the new change,
   * and rejects when it can't be done, with the reason.
   */
  onRestore: (eventId: string, way: GlossaryWayBack) => Promise<void>;
  /** Opens `GlossaryCompareVersionsDialog`. */
  onCompare: () => void;
  /** Fixes today, for stories and tests. */
  now?: number;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const restored = useDoneMark();
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string>();
  const { locale } = filters;
  const hasFilters = filters.kind !== "all" || locale !== null;
  const setLocale = (value: string | null) => onFiltersChange({ ...filters, locale: value });
  const languageField = intl.formatMessage(messages.languageLabel);

  const restore = async (eventId: string, way: GlossaryWayBack) => {
    failure.clear();
    setRestoringId(eventId);
    try {
      await onRestore(eventId, way);
      restored.show(intl.formatMessage(doneMarkMessages.restored), eventId);
    } catch (error) {
      setFailedId(eventId);
      failure.show(intl.formatMessage(messages.restoreFailed), error);
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <main
      className="mx-auto flex w-full max-w-4xl flex-col gap-6"
      data-testid="page-glossary-concept-history"
    >
      <Rows tagName="section" spacing="1.5u">
        <PageHeader
          titleVisibility="visible"
          back={{
            label: <FormattedMessage {...messages.back} />,
            link: backLink,
          }}
          title={
            conceptName ? (
              <FormattedMessage {...messages.title} values={{ term: conceptName }} />
            ) : (
              <FormattedMessage {...messages.titleFallback} />
            )
          }
          actions={
            <Button
              type="button"
              variant="outline"
              disabled={events.length < 2}
              onClick={onCompare}
            >
              <ColumnsIcon data-icon="inline-start" />
              <FormattedMessage {...messages.compare} />
            </Button>
          }
        />
        <Box>
          <ViewToolbar variant="page">
            <ViewToolbarViews
              views={KIND_FILTERS.map((filter) => ({
                id: filter.value,
                label: intl.formatMessage(filter.message),
                kind: "system",
              }))}
              selectedViewId={filters.kind}
              onSelectView={(value) =>
                onFiltersChange({ ...filters, kind: value as ConceptHistoryKind })
              }
            />
            <ViewToolbarControls>
              <ViewToolbarFilterMenu
                categories={[
                  {
                    id: "locale",
                    label: languageField,
                    options: languages.map((value) => languageFilterOption(intl, value)),
                  },
                ]}
                selectedValues={locale ? { locale: [locale] } : {}}
                onToggleValue={(_, value) => setLocale(locale === value ? null : value)}
                activeCount={locale ? 1 : 0}
              />
            </ViewToolbarControls>
          </ViewToolbar>
          <ViewToolbarActiveFilters
            filters={
              locale
                ? [
                    {
                      id: "locale",
                      field: "locale",
                      fieldLabel: languageField,
                      valueLabel: formatLocaleDisplayName(intl, locale),
                    },
                  ]
                : []
            }
            onRemove={() => setLocale(null)}
            onClearAll={() => setLocale(null)}
            variant="page"
          />
        </Box>
      </Rows>

      {loading ? (
        <TimelineSkeleton rows={4} />
      ) : loadError !== undefined ? (
        <LoadError
          title={<FormattedMessage {...feedMessages.errorTitle} />}
          description={loadError}
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : events.length === 0 ? (
        hasFilters ? (
          <NothingFound
            things="changes"
            size="compact"
            frame="dashed"
            isFiltered
            onClearFilters={() => onFiltersChange({ ...filters, kind: "all", locale: null })}
          />
        ) : (
          <Empty size="compact" frame="dashed">
            <EmptyHeader>
              <EmptyDescription>
                <FormattedMessage {...messages.empty} />
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )
      ) : (
        <Box display="grid" spacing="3u">
          <Timeline
            items={events}
            keyOf={(event) => event.id}
            timeOf={(event) => event.occurredAt}
            now={now}
          >
            {(event) => (
              <HistoryEntry
                event={event}
                canRestore={canRestore}
                busy={restoringId !== null}
                restoring={restoringId === event.id}
                onRestore={(way) => void restore(event.id, way)}
                failure={failedId === event.id ? failure.notice : null}
                mark={restored.markAt(event.id)}
              />
            )}
          </Timeline>
          {hasMore ? (
            <Button
              type="button"
              variant="outline"
              selfAlign="center"
              disabled={loadingMore}
              onClick={onLoadMore}
            >
              <FormattedMessage {...messages.loadMore} />
            </Button>
          ) : null}
        </Box>
      )}
    </main>
  );
}

function HistoryEntry({
  event,
  canRestore,
  busy,
  restoring,
  onRestore,
  failure,
  mark,
}: {
  event: GlossaryHistoryEvent;
  canRestore: boolean;
  /** Some change is being restored. */
  busy: boolean;
  /** This one is. */
  restoring: boolean;
  onRestore: (way: GlossaryWayBack) => void;
  failure: ReactNode;
  mark: ReactNode;
}) {
  const intl = useIntl();
  const way = canRestore ? glossaryWayBack(event) : null;
  return (
    <TimelineEntry
      actor={glossaryEventActor(event)}
      action={glossaryEventAction(event)}
      at={event.occurredAt}
      title={(name) => (
        <>
          {name} {describeGlossaryEvent(event, intl)}
        </>
      )}
      details={
        <>
          <GlossaryCategoryBadge category={event.category} />
          {event.reason ? (
            <FormattedMessage
              {...glossaryActivityMessages.reason}
              values={{ reason: event.reason }}
            />
          ) : null}
          {mark}
        </>
      }
      actions={
        way ? (
          <Button
            size="xs"
            variant="outline"
            disabled={busy && !restoring}
            pending={restoring}
            onClick={() => onRestore(way)}
          >
            <ArrowCounterClockwiseIcon data-icon="inline-start" />
            <FormattedMessage
              {...(way === "version"
                ? messages.restoreVersion
                : event.eventType === "deleted"
                  ? messages.restoreTerm
                  : messages.undo)}
            />
          </Button>
        ) : null
      }
      notice={failure}
    >
      <GlossaryChangeList changes={event.changes} />
    </TimelineEntry>
  );
}
