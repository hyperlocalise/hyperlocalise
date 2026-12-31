"use client";
/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { PlanHistoryLimit } from "@/components/billing/plan-button";
import { activityHiddenAfterDays } from "@/lib/activity-log/activity-history-limit";
import { NoValue } from "@/components/ui/no-value";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { LoadError } from "@/components/ui/load-error";
import { Timeline, TimelineEntry, TimelineSkeleton } from "@/components/ui/timeline";
import {
  SegmentActivityOpenerContext,
  type SegmentActivitySelection,
} from "@/packages/content-editor/viewing-activity/activity-opener";
import { useState, type ReactNode } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Language } from "@/components/ui/language";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { ActivityLogItem } from "@/packages/workspace/following-activity/activity-log-list";
import { fetchProjectFileContentEditorSegmentTarget } from "../project-file/use-content-editor-segment-target";
import { projectFileCatSegmentTargetQueryKey } from "../project-file/content-editor-segment-target-key";
import {
  ActivityFilterBar,
  activityFilterQuery,
  type ActivityFilters,
} from "@/packages/content-editor/viewing-activity/activity-filters";
import {
  classifySegmentActivity,
  type SegmentActivityFilter,
} from "@/packages/content-editor/viewing-activity/activity-kinds";
import {
  historyActor,
  historyEventAction,
  historyEventTitle,
} from "@/packages/content-editor/viewing-activity/string-history";
import { stringHistoryMessages } from "@/packages/content-editor/viewing-activity/string-history.messages";
import { VersionStatus } from "@/packages/content-editor/viewing-activity/version-status";
import { ContentEditorStringHistory } from "./content-editor-string-history";

type Scope = {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
};
export function SegmentActivityProvider({ children, ...scope }: Scope & { children: ReactNode }) {
  const [selection, setSelection] = useState<SegmentActivitySelection | null>(null);
  return (
    <SegmentActivityOpenerContext value={setSelection}>
      {children}
      <Sheet
        open={Boolean(selection)}
        onOpenChange={(open) => {
          if (!open) setSelection(null);
        }}
      >
        <SheetContent size="lg" scroll="content">
          {selection ? (
            <ActivityPanel key={JSON.stringify(selection)} scope={scope} selection={selection} />
          ) : null}
        </SheetContent>
      </Sheet>
    </SegmentActivityOpenerContext>
  );
}

function ActivityPanel({
  scope,
  selection,
}: {
  scope: Scope;
  selection: SegmentActivitySelection;
}) {
  const [occurrence, setOccurrence] = useState<{ id: string; sourcePath?: string } | undefined>(
    selection.segmentId ? { id: selection.segmentId, sourcePath: selection.sourcePath } : undefined,
  );
  const [filter, setFilter] = useState<SegmentActivityFilter>("all");
  const targetLocale = selection.targetLocale ?? scope.targetLocale;
  const sourcePath = occurrence?.sourcePath ?? selection.sourcePath ?? scope.sourcePath;

  return (
    <>
      <SheetHeader>
        <SheetTitle>
          <FormattedMessage
            defaultMessage="Activity"
            id="/PgmP2vFLd"
            description="Segment activity panel title"
          />
        </SheetTitle>
        <SheetDescription>
          {selection.label} · <Language locale={targetLocale} show="name" />
        </SheetDescription>
      </SheetHeader>
      <Box display="flex" flexDirection="column" spacing="2u" paddingX="3u" paddingBottom="3u">
        {selection.groupId && occurrence ? (
          <Button variant="outline" onClick={() => setOccurrence(undefined)}>
            <FormattedMessage
              defaultMessage="All occurrences"
              id="wu4jBnO8Ot"
              description="Return to group activity"
            />
          </Button>
        ) : null}
        {occurrence ? (
          <ContentEditorStringHistory
            key={`${occurrence.id}:${sourcePath}`}
            scope={scope}
            segmentId={occurrence.id}
            sourcePath={sourcePath}
            targetLocale={targetLocale}
            filter={filter}
            onFilterChange={setFilter}
          />
        ) : (
          <GroupHistory
            scope={scope}
            selection={selection}
            sourcePath={sourcePath}
            targetLocale={targetLocale}
            onOpenOccurrence={setOccurrence}
          />
        )}
      </Box>
    </>
  );
}

/** What happened to a group of identical strings. A change to several of them is one row. */
function GroupHistory({
  scope,
  selection,
  sourcePath,
  targetLocale,
  onOpenOccurrence,
}: {
  scope: Scope;
  selection: SegmentActivitySelection;
  sourcePath: string;
  targetLocale: string;
  onOpenOccurrence: (occurrence: { id: string; sourcePath?: string }) => void;
}) {
  const [filters, setFilters] = useState<ActivityFilters>({});
  const query = {
    sourcePath,
    sourcePaths: selection.sourcePaths,
    targetLocale,
    groupId: selection.groupId,
    limit: 50,
    ...activityFilterQuery(filters),
  };
  const logs = useInfiniteQuery({
    queryKey: ["content-editor-activity-logs", scope.organizationSlug, scope.projectId, query],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) =>
      scope.client.cat.activityLogs(
        scope.organizationSlug,
        scope.projectId,
        { ...query, cursor: pageParam },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const events = (logs.data?.pages.flatMap((page) => page.activityLogs) ??
    []) as unknown as ActivityLogItem[];
  const hiddenAfter = activityHiddenAfterDays(logs.data?.pages);
  const operations = new Map<string, ActivityLogItem[]>();
  for (const event of events) {
    const key =
      typeof event.payload.operationId === "string" ? event.payload.operationId : event.id;
    const entries = operations.get(key) ?? [];
    entries.push(event);
    operations.set(key, entries);
  }

  return (
    <>
      <ActivityFilterBar filters={filters} onChange={setFilters} />
      {logs.isPending ? (
        <TimelineSkeleton />
      ) : logs.isError && !logs.data ? (
        <LoadError
          size="compact"
          title={
            <FormattedMessage
              defaultMessage="Couldn't load activity."
              id="gcdMIUwSgq"
              description="Activity load error"
            />
          }
          onRetry={() => void logs.refetch()}
        />
      ) : events.length === 0 && hiddenAfter !== null ? null : events.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...stringHistoryMessages.empty} />
        </Text>
      ) : (
        <Timeline
          items={[...operations.entries()]}
          keyOf={([key]) => key}
          timeOf={([, entries]) => entries[0]!.createdAt}
        >
          {([, entries]) => (
            <GroupHistoryRow scope={scope} entries={entries} onOpenOccurrence={onOpenOccurrence} />
          )}
        </Timeline>
      )}
      {logs.hasNextPage ? (
        <Row spacing="1u">
          <Button
            size="sm"
            variant="outline"
            pending={logs.isFetchingNextPage}
            onClick={() => void logs.fetchNextPage()}
          >
            <FormattedMessage {...stringHistoryMessages.older} />
          </Button>
        </Row>
      ) : hiddenAfter !== null ? (
        <PlanHistoryLimit organizationSlug={scope.organizationSlug} days={hiddenAfter} />
      ) : null}
    </>
  );
}

function GroupHistoryRow({
  scope,
  entries,
  onOpenOccurrence,
}: {
  scope: Scope;
  /** One change, once for each string that it reached. */
  entries: ActivityLogItem[];
  onOpenOccurrence: (occurrence: { id: string; sourcePath?: string }) => void;
}) {
  const event = entries[0]!;
  const { payload } = event;
  const kind = classifySegmentActivity(event);
  const isUndo = typeof payload.operationId === "string" && payload.operationId.startsWith("undo:");
  const isRestore = typeof payload.restoredFromRevisionId === "string";
  const title = isRestore
    ? stringHistoryMessages.restored
    : isUndo
      ? stringHistoryMessages.undone
      : historyEventTitle(event);
  const count =
    typeof payload.operationMemberCount === "number"
      ? payload.operationMemberCount
      : Array.isArray(payload.operationMemberIds)
        ? payload.operationMemberIds.length
        : entries.length;

  return (
    <TimelineEntry
      actor={historyActor(event.actor)}
      action={isRestore || isUndo ? "restore" : historyEventAction(kind)}
      at={event.createdAt}
      data-activity-kind={kind}
      title={(name) => <FormattedMessage {...title} values={{ name }} />}
      details={
        <>
          {typeof payload.nextStatus === "string" ? (
            <VersionStatus status={payload.nextStatus} />
          ) : null}
          {payload.operationId ? (
            <FormattedMessage
              defaultMessage="Bulk apply · {count, plural, one {# occurrence} other {# occurrences}}"
              id="yEa9N0HEcy"
              description="Activity bulk operation size"
              values={{ count }}
            />
          ) : null}
          {payload.qaOverridden === true ? (
            <Text tagName="span" size="inherit" tone="warn">
              <FormattedMessage {...stringHistoryMessages.savedPastQa} />
            </Text>
          ) : null}
        </>
      }
    >
      {entries.map((entry) => {
        const { segmentId, sourcePath } = entry.payload;
        const path = typeof sourcePath === "string" ? sourcePath : undefined;
        return (
          <Box key={entry.id} paddingTop="0.5u">
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <Text tagName="span" breakBehavior="anywhere" size="xsmall">
                {path}
              </Text>
              {typeof segmentId === "string" ? (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => onOpenOccurrence({ id: segmentId, sourcePath: path })}
                >
                  <FormattedMessage
                    defaultMessage="This occurrence"
                    id="ggh8otefhT"
                    description="Filter activity to an occurrence"
                  />
                </Button>
              ) : null}
            </Row>
            <ActivityTranslationPreview scope={scope} entry={entry} />
          </Box>
        );
      })}
    </TimelineEntry>
  );
}

function ActivityTranslationPreview({ scope, entry }: { scope: Scope; entry: ActivityLogItem }) {
  const [open, setOpen] = useState(false);
  if (entry.eventType !== "string_segment_translation_updated") {
    return null;
  }
  const segmentId = typeof entry.payload.segmentId === "string" ? entry.payload.segmentId : null;
  const sourcePath = typeof entry.payload.sourcePath === "string" ? entry.payload.sourcePath : null;
  const targetLocale =
    typeof entry.payload.targetLocale === "string"
      ? entry.payload.targetLocale
      : scope.targetLocale;
  // Events before HL-1097 carry only afterRevision, an xmin token that no current version matches.
  const savedVersion =
    typeof entry.payload.afterVersion === "number" ? entry.payload.afterVersion : undefined;
  if (!segmentId || !sourcePath || !targetLocale) {
    return null;
  }
  return (
    <details
      className="mt-2"
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>
        <FormattedMessage
          defaultMessage="View translation"
          id="QdCjMPan2W"
          description="Expand translation loaded from the editor"
        />
      </summary>
      {open ? (
        <ActivityTranslationText
          scope={scope}
          segmentId={segmentId}
          sourcePath={sourcePath}
          targetLocale={targetLocale}
          savedVersion={savedVersion}
        />
      ) : null}
    </details>
  );
}

function ActivityTranslationText({
  scope,
  segmentId,
  sourcePath,
  targetLocale,
  savedVersion,
}: {
  scope: Scope;
  segmentId: string;
  sourcePath: string;
  targetLocale: string;
  savedVersion?: number;
}) {
  const intl = useIntl();
  const target = useQuery({
    queryKey: projectFileCatSegmentTargetQueryKey({
      organizationSlug: scope.organizationSlug,
      projectId: scope.projectId,
      sourcePath,
      targetLocale,
      externalStringId: segmentId,
    }),
    queryFn: ({ signal }) =>
      fetchProjectFileContentEditorSegmentTarget({
        organizationSlug: scope.organizationSlug,
        projectId: scope.projectId,
        sourcePath,
        targetLocale,
        externalStringId: segmentId,
        intl,
        signal,
        goSvcClient: scope.client,
      }),
    staleTime: 30_000,
  });
  if (target.isPending) {
    return (
      <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="1u" role="status">
        <FormattedMessage
          defaultMessage="Loading translation…"
          id="sYhsdplS7o"
          description="Activity loading"
        />
      </Box>
    );
  }
  if (target.isError) {
    return (
      <Box tagName="p" textSize="xsmall" textTone="critical" paddingTop="1u" role="alert">
        <FormattedMessage
          defaultMessage="Couldn't load the translation."
          id="VrEHWBgfdJ"
          description="Activity load error"
        />
      </Box>
    );
  }
  const text = target.data?.text ?? "";
  const currentVersion = target.data?.version;
  const unchangedSinceEvent =
    savedVersion != null && currentVersion != null && savedVersion === currentVersion;
  return (
    <Box paddingTop="1u">
      <Box
        display="flex"
        flexDirection="column"
        spacing="1u"
        borderRadius="standard"
        background="muted"
        padding="1.5u"
      >
        <Text size="xsmall" tone="subtle">
          {unchangedSinceEvent ? (
            <FormattedMessage
              defaultMessage="Translation saved in this edit"
              id="9mUgfw4H53"
              description="Translation text matches the saved revision"
            />
          ) : (
            <FormattedMessage
              defaultMessage="Current translation on this occurrence"
              id="hcZfaMjHXW"
              description="Translation may have changed since this edit"
            />
          )}
        </Text>
        <Text preserveWhitespace breakBehavior="word" size="small">
          {text || <NoValue />}
        </Text>
      </Box>
    </Box>
  );
}
