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
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { LoadError } from "@/components/ui/load-error";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Language } from "@/components/ui/language";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatRevisionActorKind } from "@/lib/go-svc/go-svc-cat-revisions.types";
import { fetchProjectFileContentEditorSegmentTarget } from "../project-file/use-content-editor-segment-target";
import { projectFileCatSegmentTargetQueryKey } from "../project-file/content-editor-segment-target-key";
import {
  ActivityFilterBar,
  activityFilterQuery,
  type ActivityFilters,
} from "./content-editor-activity-filters";
import { revisionAuthorMessage, SegmentRevisions } from "./content-editor-segment-revisions";
import { contentEditorSegmentRevisionsMessages as revisionMessages } from "./content-editor-segment-revisions.messages";

type Scope = {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
};
export type SegmentActivitySelection = Selection;
type Selection = {
  segmentId?: string;
  groupId?: string;
  sourcePath?: string;
  sourcePaths?: string;
  targetLocale?: string;
  label: string;
};
type Activity = {
  id: string;
  eventType: string;
  createdAt: string;
  actor: { displayName: string; kind: CatRevisionActorKind };
  payload: Record<string, unknown>;
};
const ActivityContext = createContext<((selection: Selection) => void) | null>(null);

/** Returns a function that opens the activity sheet, or null outside a provider. */
export function useSegmentActivityOpener() {
  return useContext(ActivityContext);
}

export function SegmentActivityProvider({ children, ...scope }: Scope & { children: ReactNode }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  return (
    <ActivityContext value={setSelection}>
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
    </ActivityContext>
  );
}

function ActivityPanel({ scope, selection }: { scope: Scope; selection: Selection }) {
  const intl = useIntl();
  // Someone here through a task sees a string's versions; the activity log is closed to them.
  const { taskScoped } = useContentEditorTaskScope();
  const [occurrence, setOccurrence] = useState<{ id: string; sourcePath?: string } | undefined>(
    selection.segmentId ? { id: selection.segmentId, sourcePath: selection.sourcePath } : undefined,
  );
  const [filters, setFilters] = useState<ActivityFilters>({});
  const segmentId = occurrence?.id;
  const query = {
    sourcePath: selection.sourcePath ?? scope.sourcePath,
    sourcePaths: selection.sourcePaths,
    targetLocale: selection.targetLocale ?? scope.targetLocale,
    segmentId,
    groupId: selection.groupId,
    limit: 50,
    ...activityFilterQuery(filters),
  };
  const occurrenceSourcePath = occurrence?.sourcePath ?? query.sourcePath;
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
    enabled: !taskScoped,
  });
  const events = (logs.data?.pages.flatMap((page) => page.activityLogs) ??
    []) as unknown as Activity[];
  const operations = new Map<string, Activity[]>();
  for (const event of events) {
    const key =
      typeof event.payload.operationId === "string" ? event.payload.operationId : event.id;
    const entries = operations.get(key) ?? [];
    entries.push(event);
    operations.set(key, entries);
  }
  const action = (type: string) => {
    switch (type) {
      case "string_segment_translation_updated":
        return intl.formatMessage({
          defaultMessage: "Updated translation",
          id: "Kn81SOzCXT",
          description: "Activity action",
        });
      case "string_segment_approved":
        return intl.formatMessage({
          defaultMessage: "Approved translation",
          id: "tqBVZwkSoj",
          description: "Activity action",
        });
      case "string_segment_source_approved":
        return intl.formatMessage({
          defaultMessage: "Approved source text",
          id: "T/9lA0Ztyk",
          description: "Activity action",
        });
      case "string_segment_source_review_requested":
        return intl.formatMessage({
          defaultMessage: "Sent source text back to review",
          id: "Hn1NvYDVPn",
          description: "Activity action",
        });
      case "string_segment_locked":
        return intl.formatMessage({
          defaultMessage: "Locked occurrence",
          id: "n8Z1u75jlR",
          description: "Activity action",
        });
      case "string_segment_unlocked":
        return intl.formatMessage({
          defaultMessage: "Unlocked occurrence",
          id: "drd4ZLYQ5x",
          description: "Activity action",
        });
      case "string_segment_qa_finding_ignored":
        return intl.formatMessage({
          defaultMessage: "Ignored a QA issue",
          id: "w5bYY/1Eqo",
          description: "Activity action",
        });
      case "string_segment_qa_finding_reopened":
        return intl.formatMessage({
          defaultMessage: "Reopened a QA issue",
          id: "Gfs5V3M5Qe",
          description: "Activity action",
        });
      case "string_segment_qa_error_marked":
        return intl.formatMessage({
          defaultMessage: "Marked a QA error",
          id: "LkRbVZfzF+",
          description: "Activity action",
        });
      case "string_segment_qa_error_removed":
        return intl.formatMessage({
          defaultMessage: "Removed a marked QA error",
          id: "GPeqfxfqIH",
          description: "Activity action",
        });
      case "string_segment_qa_finding_reclassified":
        return intl.formatMessage({
          defaultMessage: "Reclassified a QA issue",
          id: "iL/3xTby4e",
          description: "Activity action",
        });
      case "string_segment_commented":
        return intl.formatMessage({
          defaultMessage: "Added a comment",
          id: "H2zytAspiB",
          description: "Activity action",
        });
      case "string_segment_hidden":
        return intl.formatMessage({
          defaultMessage: "Hid occurrence",
          id: "Ybuu2P0L4t",
          description: "Activity action",
        });
      case "string_segment_unhidden":
        return intl.formatMessage({
          defaultMessage: "Unhid occurrence",
          id: "FLx49NPlCh",
          description: "Activity action",
        });
      case "string_segment_status_changed":
        return intl.formatMessage({
          defaultMessage: "Changed status",
          id: "pydxPv6nE3",
          description: "Activity action",
        });
      default:
        return intl.formatMessage({
          defaultMessage: "Updated file",
          id: "vD5zGexbZO",
          description: "Activity fallback action",
        });
    }
  };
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
          {selection.label} · <Language locale={query.targetLocale} show="name" />
        </SheetDescription>
      </SheetHeader>
      <Box display="flex" flexDirection="column" spacing="1.5u" paddingX="3u" paddingBottom="3u">
        {segmentId && occurrenceSourcePath !== "*" ? (
          <SegmentRevisions
            key={`${segmentId}:${occurrenceSourcePath}`}
            scope={scope}
            segmentId={segmentId}
            sourcePath={occurrenceSourcePath}
            targetLocale={query.targetLocale}
          />
        ) : null}
        {taskScoped ? null : <ActivityFilterBar filters={filters} onChange={setFilters} />}
        {selection.groupId && segmentId ? (
          <Button variant="outline" onClick={() => setOccurrence(undefined)}>
            <FormattedMessage
              defaultMessage="All occurrences"
              id="wu4jBnO8Ot"
              description="Return to group activity"
            />
          </Button>
        ) : null}
        {taskScoped ? null : logs.isPending ? (
          <Text size="inherit" role="status">
            <FormattedMessage
              defaultMessage="Loading activity…"
              id="WnNUs2UJBw"
              description="Activity loading"
            />
          </Text>
        ) : logs.isError ? (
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
        ) : events.length === 0 ? (
          <Text size="inherit">
            <FormattedMessage
              defaultMessage="No recorded activity for this occurrence and language."
              id="7ZwRKXo+Jx"
              description="Empty segment history"
            />
          </Text>
        ) : null}
        {Array.from(operations.entries()).map(([key, entries]) => {
          const event = entries[0];
          const count =
            typeof event.payload.operationMemberCount === "number"
              ? event.payload.operationMemberCount
              : Array.isArray(event.payload.operationMemberIds)
                ? event.payload.operationMemberIds.length
                : entries.length;
          return (
            <Box tagName="article" key={key} border="bottom" paddingY="1.5u">
              <Row
                tagName="p"
                spacing="1u"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                textWeight="medium"
              >
                <Badge variant={event.actor.kind === "user" ? "secondary" : "outline"}>
                  <FormattedMessage
                    {...revisionAuthorMessage({
                      actor: event.actor,
                      provenance: event.actor.kind === "agent" ? "agent" : "manual",
                    })}
                  />
                </Badge>
                {event.actor.displayName} · {action(event.eventType)}
              </Row>
              {typeof event.payload.restoredFromRevisionId === "string" ? (
                <Text size="xsmall" tone="subtle">
                  <FormattedMessage {...revisionMessages.restoredLabel} />
                </Text>
              ) : typeof event.payload.operationId === "string" &&
                event.payload.operationId.startsWith("undo:") ? (
                <Text size="xsmall" tone="subtle">
                  <FormattedMessage {...revisionMessages.undoneLabel} />
                </Text>
              ) : null}
              {event.payload.qaOverridden === true ? (
                <Text size="xsmall" tone="warn">
                  <FormattedMessage
                    defaultMessage="Saved past QA warnings"
                    id="mqP6p6j5+K"
                    description="Activity note on a translation someone saved despite QA warnings"
                  />
                </Text>
              ) : null}
              <Text size="xsmall" tone="subtle">
                {formatTimestamp(event.createdAt, intl)}
              </Text>
              {event.payload.operationId ? (
                <Text size="xsmall">
                  <FormattedMessage
                    defaultMessage="Bulk apply · {count, plural, one {# occurrence} other {# occurrences}}"
                    id="yEa9N0HEcy"
                    description="Activity bulk operation size"
                    values={{ count }}
                  />
                </Text>
              ) : null}
              {entries.map((entry) => (
                <Box key={entry.id} paddingTop="1.5u">
                  <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                    <Text tagName="span" breakBehavior="all" size="xsmall">
                      {typeof entry.payload.sourcePath === "string" ? entry.payload.sourcePath : ""}
                    </Text>
                    {selection.groupId &&
                    !segmentId &&
                    typeof entry.payload.segmentId === "string" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setOccurrence({
                            id: String(entry.payload.segmentId),
                            sourcePath:
                              typeof entry.payload.sourcePath === "string"
                                ? entry.payload.sourcePath
                                : undefined,
                          })
                        }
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
                  {typeof entry.payload.nextStatus === "string" ? (
                    <Text size="xsmall">{entry.payload.nextStatus}</Text>
                  ) : null}
                </Box>
              ))}
            </Box>
          );
        })}
        {logs.hasNextPage ? (
          <Button disabled={logs.isFetchingNextPage} onClick={() => void logs.fetchNextPage()}>
            <FormattedMessage
              defaultMessage="Load more"
              id="dvLFHYhBkY"
              description="Load more segment activity"
            />
          </Button>
        ) : null}
      </Box>
    </>
  );
}

function ActivityTranslationPreview({ scope, entry }: { scope: Scope; entry: Activity }) {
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
          {text || "—"}
        </Text>
      </Box>
    </Box>
  );
}
