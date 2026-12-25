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
import { useDoneMark, type DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { PageHeader } from "@/components/ui/page-header";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowCounterClockwiseIcon, ColumnsIcon } from "@phosphor-icons/react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { PersonAvatar } from "@/components/ui/person-avatar";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
} from "@/components/ui/view-toolbar";
import { languageFilterOption } from "@/components/ui/view-toolbar-language-option";
import type {
  GlossaryHistoryEventRecord,
  GlossaryHistoryPageResponse,
} from "@/lib/glossary/glossary-api.schema";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";

import {
  collapseGlossaryHistoryRuns,
  describeGlossaryEvent,
  type GlossaryHistoryRun,
} from "./glossary-activity";
import { glossaryActivityMessages } from "./glossary-activity.messages";
import { GlossaryCompareVersionsDialog } from "./glossary-compare-versions-dialog";
import { glossaryConceptHistoryMessages as messages } from "./glossary-concept-history-page.messages";
import { glossaryHistoryPageMessages } from "./glossary-history-page.messages";
import { GlossaryCategoryBadge, GlossaryChangeList } from "./glossary-history-visuals";
import { invalidateGlossaryContents } from "./invalidate-glossary";
import { useGlossary } from "./use-glossary";

const PAGE_SIZE = 50;

const KIND_FILTERS = [
  { value: "all", message: messages.filterAll, category: undefined },
  { value: "terms", message: messages.filterTerms, category: "term,proposal,delete" },
  { value: "status", message: messages.filterStatus, category: "status,review" },
  { value: "fields", message: messages.filterFields, category: "concept" },
] as const;
type KindFilter = (typeof KIND_FILTERS)[number]["value"];

/** Every change to one concept and its terms, with a way to undo each one. */
export function GlossaryConceptHistoryPage({
  organizationSlug,
  glossaryId,
  conceptId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  conceptId: string;
  canManageGlossaries: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { glossary, canContribute } = useGlossary({
    organizationSlug,
    glossaryId,
    canManageGlossaries,
  });
  const [kind, setKind] = useState<KindFilter>("all");
  const [locale, setLocale] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const conceptHref = `/org/${organizationSlug}/glossaries/${glossaryId}/concepts/${conceptId}`;
  const category = KIND_FILTERS.find((filter) => filter.value === kind)?.category;
  const hasFilters = kind !== "all" || locale !== null;

  const conceptQuery = useQuery({
    queryKey: ["glossary-concept", organizationSlug, glossaryId, conceptId],
    queryFn: async ({ signal }) => {
      const body = await goSvcClient.glossary.concepts.get(
        organizationSlug,
        glossaryId,
        conceptId,
        { includeTerms: false },
        { signal },
      );
      return body.concept;
    },
    // A deleted concept is a 404; its history still loads.
    retry: false,
  });

  const historyQuery = useInfiniteQuery({
    queryKey: [
      "glossary-history",
      organizationSlug,
      glossaryId,
      "concept",
      conceptId,
      kind,
      locale,
    ],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) =>
      (await goSvcClient.glossary.concepts.history(
        organizationSlug,
        glossaryId,
        {
          conceptId,
          limit: PAGE_SIZE,
          ...(category ? { category } : {}),
          ...(locale ? { locale } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        { signal },
      )) as unknown as GlossaryHistoryPageResponse,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const events = useMemo(
    () => historyQuery.data?.pages.flatMap((page) => page.events) ?? [],
    [historyQuery.data?.pages],
  );
  const timeZone = displayTimeZone(intl);
  const runs = useMemo(() => collapseGlossaryHistoryRuns(events, timeZone), [events, timeZone]);
  const conceptName = conceptQuery.data?.primaryTerm ?? events[0]?.primaryTerm ?? null;

  useAppShellBreadcrumbAppend({
    id: "glossary-concept-history",
    label: conceptName ?? intl.formatMessage(messages.titleFallback),
    isLoading: conceptQuery.isLoading,
  });

  const restored = useDoneMark();
  const restore = useMutation({
    onMutate: failure.clear,
    mutationFn: (eventId: string) =>
      goSvcClient.glossary.concepts.historyRestore(
        organizationSlug,
        glossaryId,
        conceptId,
        eventId,
      ),
    onError: (error) => {
      const title = intl.formatMessage(messages.restoreFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
    onSettled: async (_, error, eventId) => {
      await invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);
      if (!error) restored.show(intl.formatMessage(doneMarkMessages.restored), eventId);
    },
  });

  const languages = glossary?.languages.map((language) => language.locale) ?? [];
  const languageField = intl.formatMessage(messages.languageLabel);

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
            link: <OrgNavLink href={conceptHref} />,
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
              onClick={() => setCompareOpen(true)}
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
              selectedViewId={kind}
              onSelectView={(value) => setKind(value as KindFilter)}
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
                onToggleValue={(_, value) =>
                  setLocale((current) => (current === value ? null : value))
                }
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

      {historyQuery.isPending ? (
        <Box display="grid" spacing="1.5u" aria-busy="true">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} height={20} width="full" />
          ))}
        </Box>
      ) : historyQuery.isError ? (
        <LoadError
          title={<FormattedMessage {...glossaryHistoryPageMessages.errorTitle} />}
          description={historyQuery.error?.message}
          onRetry={() => void historyQuery.refetch()}
          retrying={historyQuery.isFetching}
        />
      ) : events.length === 0 ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyDescription>
              <FormattedMessage {...(hasFilters ? messages.noMatches : messages.empty)} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Box display="grid" spacing="3u">
          {runs.map((run) => (
            <HistoryRun
              key={run.id}
              run={run}
              canRestore={canContribute}
              restoring={restore.isPending}
              onRestore={(eventId) => restore.mutate(eventId)}
              failedEventId={restore.variables}
              failure={failure.notice}
              markAt={restored.markAt}
            />
          ))}
          {historyQuery.hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              selfAlign="center"
              disabled={historyQuery.isFetchingNextPage}
              onClick={() => void historyQuery.fetchNextPage()}
            >
              <FormattedMessage {...messages.loadMore} />
            </Button>
          ) : null}
        </Box>
      )}
      {events.length >= 2 ? (
        <GlossaryCompareVersionsDialog
          open={compareOpen}
          onOpenChange={setCompareOpen}
          organizationSlug={organizationSlug}
          glossaryId={glossaryId}
          conceptId={conceptId}
          events={events}
        />
      ) : null}
    </main>
  );
}

function HistoryRun({
  run,
  ...entryProps
}: {
  run: GlossaryHistoryRun;
  canRestore: boolean;
  restoring: boolean;
  onRestore: (eventId: string) => void;
  /** The entry whose restore failed, and the notice that says so. */
  failedEventId?: string;
  failure?: ReactNode;
  /** What was just restored, beside the button that did it. */
  markAt: DoneMarkState["markAt"];
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      {[...run.shown, ...(expanded ? run.hidden : [])].map((event) => (
        <HistoryEntry key={event.id} event={event} {...entryProps} />
      ))}
      {run.hidden.length > 0 && !expanded ? (
        <Box paddingStart="4u">
          <Button
            type="button"
            variant="quiet"
            size="sm"
            width="content"
            onClick={() => setExpanded(true)}
          >
            <FormattedMessage {...messages.showMore} values={{ count: run.hidden.length }} />
          </Button>
        </Box>
      ) : null}
    </>
  );
}

function HistoryEntry({
  event,
  canRestore,
  restoring,
  onRestore,
  failedEventId,
  failure,
  markAt,
}: {
  event: GlossaryHistoryEventRecord;
  canRestore: boolean;
  restoring: boolean;
  onRestore: (eventId: string) => void;
  /** The entry whose restore failed, and the notice that says so. */
  failedEventId?: string;
  failure?: ReactNode;
  /** What was just restored, beside the button that did it. */
  markAt: DoneMarkState["markAt"];
}) {
  const intl = useIntl();
  const summary = describeGlossaryEvent(event, intl);
  return (
    <Row tagName="article" spacing="1.5u" textSize="small" width="auto">
      <PersonAvatar
        name={event.actorDisplayName}
        userId={event.actorUserId}
        avatarUrl={event.actorAvatarUrl}
      />
      <Box display="grid" minWidth="0" flexSize="grow" spacing="1u">
        <Row
          spacing="1.5u"
          spacingY="0.5u"
          alignX="spaceBetween"
          alignY="start"
          wrap="wrap"
          constrainChildren={false}
        >
          <Box minWidth="0">
            <Text wrapStyle="pretty" breakBehavior="anywhere" size="inherit">
              <Text tagName="span" weight="medium" size="inherit">
                {event.actorDisplayName}
              </Text>{" "}
              <Text tagName="span" tone="subtle" size="inherit">
                {summary}
              </Text>
            </Text>
            <time dateTime={event.occurredAt} className="text-xs text-muted-foreground">
              {intl.formatDate(event.occurredAt, { dateStyle: "medium", timeStyle: "short" })}
            </time>
          </Box>
          <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
            <GlossaryCategoryBadge category={event.category} />
            {markAt(event.id)}
            {canRestore && event.restorable ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={restoring}
                aria-label={intl.formatMessage(messages.restoreLabel, { summary })}
                onClick={() => onRestore(event.id)}
              >
                <ArrowCounterClockwiseIcon data-icon="inline-start" />
                <FormattedMessage {...messages.restore} />
              </Button>
            ) : null}
          </Box>
        </Row>
        {event.reason ? (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...glossaryActivityMessages.reason}
              values={{ reason: event.reason }}
            />
          </Text>
        ) : null}
        <GlossaryChangeList changes={event.changes} />
        {failedEventId === event.id ? failure : null}
      </Box>
    </Row>
  );
}
