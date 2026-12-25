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
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";

import {
  MemoryScoreCache,
  recordSavedWork,
  reportingStart,
  scoreProjectTexts,
  type SavedWork,
} from "./capture";
import { personSave, textOrigins } from "./completion-source";
import type { CompletionSource, ReportStep } from "@/packages/reports/measuring-work/report-units";
import {
  keyTaskSpansForStrings,
  personTaskForSave,
  personTasksForString,
  withKeyTasks,
  type PersonTaskLookup,
  type PersonTaskSave,
  type PersonTaskSpan,
} from "./task-analysis";

const logger = createLogger("reporting-editor-save-capture");

/** Events younger than this are left for the next run: `created_at` is the insert time, not the
 * commit time, so a slow save can commit an event with an earlier timestamp than one already seen. */
export const EDITOR_SAVE_CAPTURE_CUTOFF_MS = 2 * 60 * 1000;
const EVENTS_PER_ORGANIZATION = 2_000;
/**
 * Approvals made in the web app or through MCP reach the activity log through a queue and carry
 * the time they were queued, so one delivered late can land behind a position already passed.
 * Each run looks back this far for approvals that were passed without being recorded.
 */
const LATE_APPROVAL_LOOKBACK_MS = 24 * 60 * 60 * 1000;
const LATE_APPROVALS_PER_ORGANIZATION = 500;
const SAVE_EVENT_TYPES = ["string_segment_translation_updated", "string_segment_approved"] as const;

type SaveEvent = {
  id: string;
  organizationId: string;
  actorUserId: string | null;
  actorKind: string;
  eventType: string;
  targetId: string;
  payload: Record<string, unknown>;
  createdAt: Date;
};

export type EditorSaveCaptureResult = {
  organizationsProcessed: number;
  /** Workspaces given a first position at the cut-off, without recording earlier saves. */
  organizationsStarted: number;
  /** Approvals recorded late because they reached the activity log after the run that passed them. */
  lateApprovalsRecorded: number;
  eventsProcessed: number;
  segmentsRecorded: number;
  /** Why the run stopped before checking every workspace, if it did. */
  stopped: "time_budget" | null;
};

type WorkspaceToCheck = {
  organizationId: string;
  /** False the first time the task sees the workspace. */
  hasPosition: boolean;
};

/** Native string ids are uuids; an external tool's id (e.g. a Crowdin string id) is not. */
const NATIVE_STRING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNDO_OPERATION_PREFIX = "undo:";

/**
 * Records content editor saves for Reports from the activity events the Go service writes inside
 * each save's transaction. Runs from the reporting-capture cron. Every write it makes is
 * idempotent through Reports' unique keys, so a window can be re-run safely.
 */
export async function captureEditorSaves(
  input: {
    now?: Date;
    /** Limits the run to these workspaces; every workspace when left out. */
    organizationIds?: string[];
    /** Once aborted, the run starts no new batch and keeps what it has finished. */
    signal?: AbortSignal;
    /** Saves recorded before a workspace's position moves; all of the run's when left out. */
    eventsPerBatch?: number;
  } = {},
): Promise<EditorSaveCaptureResult> {
  const now = input.now ?? new Date();
  const cutoff = new Date(now.getTime() - EDITOR_SAVE_CAPTURE_CUTOFF_MS);
  const result: EditorSaveCaptureResult = {
    organizationsProcessed: 0,
    organizationsStarted: 0,
    lateApprovalsRecorded: 0,
    eventsProcessed: 0,
    segmentsRecorded: 0,
    stopped: null,
  };
  const memoryCache = new MemoryScoreCache();
  const eventsPerBatch = input.eventsPerBatch ?? EVENTS_PER_ORGANIZATION;
  workspaces: for (const workspace of await listWorkspaces(input.organizationIds)) {
    if (input.signal?.aborted) {
      result.stopped = "time_budget";
      break;
    }
    const { organizationId } = workspace;
    try {
      if (!workspace.hasPosition) {
        // Reports records work from when the task first sees a workspace, so earlier saves are
        // not recorded as today's work. Later saves are read next run.
        await moveCursorTo(organizationId, cutoff);
        await reportingStart(organizationId);
        result.organizationsStarted += 1;
        continue;
      }
      const events = await listPendingSaveEvents(organizationId, cutoff);
      if (events.length > 0) result.organizationsProcessed += 1;
      for (let start = 0; start < events.length; start += eventsPerBatch) {
        const batch = events.slice(start, start + eventsPerBatch);
        const saved = await recordSaves(organizationId, batch, memoryCache, input.signal);
        result.segmentsRecorded += saved.segments;
        result.eventsProcessed += saved.events;
        if (saved.events > 0) await advanceCursor(batch[saved.events - 1]);
        if (saved.stoppedBy) throw saved.stoppedBy;
      }
      if (events.length < EVENTS_PER_ORGANIZATION) {
        // Nothing left before the cut-off: move up to it, so the next run reads only newer events.
        await moveCursorTo(organizationId, cutoff);
      }
      const late = await listLateApprovals(organizationId, cutoff, input.signal);
      if (late.length > 0) {
        const saved = await recordSaves(organizationId, late, memoryCache, input.signal);
        result.lateApprovalsRecorded += saved.events;
        if (saved.stoppedBy) throw saved.stoppedBy;
      }
    } catch (error) {
      if (error instanceof TimeBudgetReached) {
        result.stopped = "time_budget";
        break workspaces;
      }
      logger.warn({ organizationId, error }, "editor save capture failed; will retry next run");
    }
  }
  return result;
}

/** Thrown once the run's time is up; saves not yet recorded are recorded next run. */
class TimeBudgetReached extends Error {}

/**
 * Every workspace, with whether it has a position, in a different order each run so a workspace
 * that keeps running out of time cannot hold back the ones after it.
 */
async function listWorkspaces(organizationIds?: string[]): Promise<WorkspaceToCheck[]> {
  if (organizationIds?.length === 0) return [];
  const rows = await db.execute<WorkspaceToCheck>(sql`
    select o.id as "organizationId",
      (c.organization_id is not null) as "hasPosition"
    from organizations o
    left join reporting_capture_cursors c on c.organization_id = o.id
    ${
      organizationIds
        ? sql`where o.id in (${sql.join(
            organizationIds.map((id) => sql`${id}`),
            sql`, `,
          )})`
        : sql``
    }
    order by random()
  `);
  return rows.rows;
}

/** A passed approval, with the jobs that a review of its string is recorded on. */
type PassedApproval = SaveEvent & {
  repositorySourceFileId: string | null;
  reviewedOn: (string | null)[];
};

/**
 * Approvals passed by the position that are not recorded yet: queued approvals that reached the
 * activity log late. One made while a task for people covers its string is that task's work, so
 * only a review on that task shows it was recorded: a post-edit task's work is stored as a review
 * too. For any other approval a review on any job does.
 */
async function listLateApprovals(
  organizationId: string,
  cutoff: Date,
  signal: AbortSignal | undefined,
): Promise<SaveEvent[]> {
  const late: SaveEvent[] = [];
  const fileTasks: FileTasks = new Map();
  let after: SaveEvent | undefined;
  while (late.length < LATE_APPROVALS_PER_ORGANIZATION) {
    if (signal?.aborted) throw new TimeBudgetReached();
    const passed = await listPassedApprovals(organizationId, cutoff, after);
    const reviewed = savedSegments(passed.filter(({ reviewedOn }) => reviewedOn.length > 0));
    const taskFor = await personTaskFinder(organizationId, reviewed, fileTasks);
    for (const { reviewedOn, ...approval } of passed) {
      if (reviewedOn.length > 0) {
        const [segment] = savedSegments([approval]);
        const task = segment && (await taskFor(segment, approval.repositorySourceFileId));
        if (!task || reviewedOn.includes(task.jobId)) continue;
      }
      late.push(approval);
    }
    if (passed.length < LATE_APPROVALS_PER_ORGANIZATION) break;
    after = passed.at(-1);
  }
  return late.slice(0, LATE_APPROVALS_PER_ORGANIZATION);
}

/**
 * A page of the approvals passed by the position within the lookback, after the workspace was
 * started, oldest first. Left out are those whose person has a review of the string dated at or
 * after the approval, on any job: the run that passed the approval recorded it with its own time,
 * and the task it belongs to may read differently now, as when that task was opened again.
 *
 * Approvals carry no source revision, so `reviewedOn` lists the jobs with a review of the string's
 * current source text, or with any review of it dated at or after the approval. A review of an
 * earlier source text dated before the approval does not count.
 */
async function listPassedApprovals(
  organizationId: string,
  cutoff: Date,
  after: SaveEvent | undefined,
): Promise<PassedApproval[]> {
  const rows = await db.execute<PassedApproval>(sql`
    select e.id, e.organization_id as "organizationId", e.actor_user_id as "actorUserId",
      e.actor_kind as "actorKind", e.event_type as "eventType", e.target_id as "targetId",
      e.payload, e.created_at as "createdAt",
      k.repository_source_file_id as "repositorySourceFileId", reviews.jobs as "reviewedOn"
    from organization_activity_events e
    join reporting_capture_cursors c on c.organization_id = e.organization_id
    join project_translation_keys k
      on k.organization_id = e.organization_id
      -- Casts the event's id, not the key's, so the join uses the key index; the case keeps a
      -- non-uuid id from failing the cast before the filter below drops it.
      and k.id = case when e.target_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then e.target_id::uuid end
    cross join lateral (
      select coalesce(json_agg(a.job_id) filter (where
          a.source_revision = encode(sha256(convert_to(k.source_text, 'UTF8')), 'hex')
          or r.created_at >= approved.at), '[]'::json) as jobs,
        coalesce(bool_or(r.created_at >= approved.at and r.actor_user_id is not distinct from
          case when e.actor_kind = 'agent' then null else e.actor_user_id end), false) as own
      -- Recorded work carries its save time to the millisecond, while the log keeps
      -- microseconds; compared at full precision a review would look older than its approval.
      from (select date_trunc('milliseconds', e.created_at) as at) approved
      join reporting_analyses a on a.organization_id = e.organization_id
        and a.segment_id = e.target_id
        and a.target_locale = e.payload ->> 'targetLocale'
        and a.step = 'review'
      join reporting_activity r on r.organization_id = a.organization_id
        and r.operation_key = 'completion:' || a.id || ':review'
    ) reviews
    where e.organization_id = ${organizationId}
      and e.event_type = 'string_segment_approved'
      and e.created_at >= greatest(c.started_at, ${new Date(cutoff.getTime() - LATE_APPROVAL_LOOKBACK_MS)}::timestamptz)
      and (e.created_at, e.id) <= (c.last_event_created_at, c.last_event_id)
      ${
        // Read from the event itself: a JavaScript Date would drop its microseconds.
        after
          ? sql`and (e.created_at, e.id) > (select created_at, id from organization_activity_events where id = ${after.id})`
          : sql``
      }
      and e.target_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and not reviews.own
    order by e.created_at, e.id
    limit ${LATE_APPROVALS_PER_ORGANIZATION}
  `);
  return rows.rows;
}

async function listPendingSaveEvents(organizationId: string, cutoff: Date): Promise<SaveEvent[]> {
  const cursors = schema.reportingCaptureCursors;
  const [cursor] = await db
    .select({ organizationId: cursors.organizationId })
    .from(cursors)
    .where(eq(cursors.organizationId, organizationId));
  const events = schema.organizationActivityEvents;
  // Compared against the stored cursor inside the database: its timestamp has microseconds, which
  // a JavaScript Date would drop, so the last event already recorded would read as newer.
  const stored = (column: typeof cursors.lastEventId | typeof cursors.lastEventCreatedAt) =>
    sql`(select ${column} from ${cursors} where ${cursors.organizationId} = ${organizationId})`;
  const afterCursor = cursor
    ? sql`(${events.createdAt}, ${events.id}) > (${stored(cursors.lastEventCreatedAt)}, ${stored(cursors.lastEventId)})`
    : undefined;
  return db
    .select({
      id: events.id,
      organizationId: events.organizationId,
      actorUserId: events.actorUserId,
      actorKind: events.actorKind,
      eventType: events.eventType,
      targetId: events.targetId,
      payload: events.payload,
      createdAt: events.createdAt,
    })
    .from(events)
    .where(
      and(
        eq(events.organizationId, organizationId),
        inArray(events.eventType, [...SAVE_EVENT_TYPES]),
        lt(events.createdAt, cutoff),
        afterCursor,
      ),
    )
    .orderBy(asc(events.createdAt), asc(events.id))
    .limit(EVENTS_PER_ORGANIZATION);
}

/** Copies the event's own timestamp inside the database: a JavaScript Date keeps milliseconds,
 * while `created_at` has microseconds, so a round trip would place the cursor before the event.
 * A position only moves forward, so an overlapping older run cannot move it back. */
async function advanceCursor(last: SaveEvent) {
  await db.execute(sql`
    insert into reporting_capture_cursors (organization_id, last_event_created_at, last_event_id, updated_at)
    select e.organization_id, e.created_at, e.id, now()
    from organization_activity_events e where e.id = ${last.id}
    on conflict (organization_id) do update
      set last_event_created_at = excluded.last_event_created_at,
          last_event_id = excluded.last_event_id,
          updated_at = now()
      where (excluded.last_event_created_at, excluded.last_event_id)
        > (reporting_capture_cursors.last_event_created_at, reporting_capture_cursors.last_event_id)
  `);
}

/** Moves a workspace's position up to the cut-off, starting it there if it has none. */
async function moveCursorTo(organizationId: string, cutoff: Date) {
  await db.execute(sql`
    insert into reporting_capture_cursors (organization_id, last_event_created_at, last_event_id, updated_at)
    values (${organizationId}, ${cutoff}, '00000000-0000-0000-0000-000000000000', now())
    on conflict (organization_id) do update
      set last_event_created_at = excluded.last_event_created_at,
          last_event_id = excluded.last_event_id,
          updated_at = now()
      where (excluded.last_event_created_at, excluded.last_event_id)
        > (reporting_capture_cursors.last_event_created_at, reporting_capture_cursors.last_event_id)
  `);
}

type SavedSegment = {
  projectId: string;
  translationKeyId: string;
  targetLocale: string;
  step: "translation" | "review";
  actorUserId: string | null;
  /** Done by an AI agent (MCP tools, in-app agents): recorded as automated, not billable. */
  automated: boolean;
  /** When the save was made: Reports dates the work by it, not by when this task ran. */
  occurredAt: Date;
  /** The version saved, in the editor's history, when the save names it. */
  revisionId?: string;
};

/** Names a person's (or an agent's) work on one string, language and step. */
const segmentKey = (segment: SavedSegment) =>
  [
    segment.projectId,
    segment.translationKeyId,
    segment.targetLocale,
    segment.step,
    segment.actorUserId ?? "",
    segment.automated,
  ].join(":");

/**
 * One record per saved occurrence, language, step and person; the person's latest event wins. Two
 * people who saved the same string in one run each keep their record, as they do in two runs: each
 * may have done it on a task of their own.
 */
function savedSegments(events: SaveEvent[]): SavedSegment[] {
  const latest = new Map<string, SavedSegment>();
  for (const event of events) {
    const projectId = event.payload.projectId;
    const targetLocale = event.payload.targetLocale;
    if (typeof projectId !== "string" || typeof targetLocale !== "string") continue;
    // Approvals made in an external translation tool name the tool's own string id, which has no
    // native string to record; looking it up as one would fail the whole batch on every run.
    if (!NATIVE_STRING_ID.test(event.targetId)) continue;
    // Restoring an earlier version or undoing an operation puts back work already recorded.
    if (typeof event.payload.restoredFromRevisionId === "string") continue;
    if (
      typeof event.payload.operationId === "string" &&
      event.payload.operationId.startsWith(UNDO_OPERATION_PREFIX)
    )
      continue;
    const approved =
      event.eventType === "string_segment_approved" || event.payload.nextStatus === "approved";
    const step = approved ? "review" : "translation";
    const segment = {
      projectId,
      translationKeyId: event.targetId,
      targetLocale,
      step,
      actorUserId: event.actorUserId,
      automated: event.actorKind === "agent",
      occurredAt: new Date(event.createdAt),
      // Only a uuid: anything else would fail the whole batch's lookup, every run.
      ...(typeof event.payload.revisionId === "string" &&
      NATIVE_STRING_ID.test(event.payload.revisionId)
        ? { revisionId: event.payload.revisionId }
        : {}),
    } as const;
    latest.set(segmentKey(segment), segment);
  }
  return [...latest.values()];
}

type SavedKey = {
  id: string;
  projectId: string;
  repositorySourceFileId: string | null;
  sourceText: string;
};

/** Names the memory a string is scored against: its project's, in one language. */
const memoryOf = (segment: { projectId: string; targetLocale: string }) =>
  `${segment.projectId}:${segment.targetLocale}`;

/**
 * Records a workspace's saves, oldest first, and says how many events it got through. Scoring the
 * texts against memory is the slow part, so each project and language's texts are scored in one
 * pass over its memory. When the time runs out or a memory cannot be read, the saves up to the
 * first one without a score are still recorded, so the next run starts further on.
 */
async function recordSaves(
  organizationId: string,
  events: SaveEvent[],
  memoryCache: MemoryScoreCache,
  signal: AbortSignal | undefined,
): Promise<{ events: number; segments: number; stoppedBy?: unknown }> {
  const segments = savedSegments(events);
  if (segments.length === 0) return { events: events.length, segments: 0 };
  const keys: SavedKey[] = await db
    .select({
      id: schema.projectTranslationKeys.id,
      projectId: schema.projectTranslationKeys.projectId,
      repositorySourceFileId: schema.projectTranslationKeys.repositorySourceFileId,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, organizationId),
        inArray(schema.projectTranslationKeys.id, [
          ...new Set(segments.map((segment) => segment.translationKeyId)),
        ]),
      ),
    );
  const keyById = new Map(keys.map((key) => [key.id, key]));
  const projects = await db
    .select({ id: schema.projects.id, sourceLocale: schema.projects.sourceLocale })
    .from(schema.projects)
    .where(inArray(schema.projects.id, [...new Set(segments.map((segment) => segment.projectId))]));
  const sourceLocales = new Map(projects.map((row) => [row.id, row.sourceLocale ?? "en"]));
  const textsByMemory = new Map<
    string,
    { projectId: string; targetLocale: string; texts: Set<string> }
  >();
  for (const segment of segments) {
    const key = keyById.get(segment.translationKeyId);
    if (!key || key.projectId !== segment.projectId) continue;
    const { projectId, targetLocale } = segment;
    const memory = textsByMemory.get(memoryOf(segment));
    if (memory) memory.texts.add(key.sourceText);
    else
      textsByMemory.set(memoryOf(segment), {
        projectId,
        targetLocale,
        texts: new Set([key.sourceText]),
      });
  }
  const scores = new Map<string, ReadonlyMap<string, number>>();
  let stoppedBy: unknown;
  // In the order of each memory's first save, so what is scored in time covers the oldest saves.
  for (const [memory, { projectId, targetLocale, texts }] of textsByMemory) {
    try {
      if (signal?.aborted) throw new TimeBudgetReached();
      scores.set(
        memory,
        await scoreProjectTexts(
          {
            organizationId,
            projectId,
            sourceLocale: sourceLocales.get(projectId) ?? "en",
            targetLocale,
            sourceTexts: [...texts],
          },
          memoryCache,
          signal,
        ),
      );
    } catch (error) {
      stoppedBy = error;
      break;
    }
  }
  if (!stoppedBy) {
    const recorded = await recordScoredSaves(
      organizationId,
      segments,
      keyById,
      sourceLocales,
      scores,
    );
    return { events: events.length, segments: recorded };
  }
  const unscored = events.findIndex((event) =>
    savedSegments([event]).some(
      (segment) => textsByMemory.has(memoryOf(segment)) && !scores.has(memoryOf(segment)),
    ),
  );
  const scored = events.slice(0, Math.max(0, unscored));
  const recorded = await recordScoredSaves(
    organizationId,
    savedSegments(scored),
    keyById,
    sourceLocales,
    scores,
  );
  return { events: scored.length, segments: recorded, stoppedBy };
}

/** The tasks for people on each file, by language and step, as they are read. */
type FileTasks = Map<string, Promise<PersonTaskSpan[]>>;

/**
 * Finds the task for people that a save belongs to. A save made while one covers the string is
 * that task's work, at the step `personTaskForSave` says; otherwise it belongs to the task that
 * produced the translation. The tasks are read once per file, language and step, and each save is
 * matched by its own time. Tasks made of chosen strings are read once for all of `segments` and
 * merged with the file's tasks for each save. A string in no file is covered by those alone.
 */
async function personTaskFinder(
  organizationId: string,
  segments: SavedSegment[],
  fileTasks: FileTasks = new Map(),
) {
  const keyTasks = await keyTaskSpansForStrings(organizationId, [
    ...new Set(segments.map((segment) => segment.translationKeyId)),
  ]);
  const tasksFor = async (lookup: PersonTaskLookup) => {
    const { translationKeyId, ...byFile } = lookup;
    const lookupKey = `${byFile.projectId}:${byFile.repositorySourceFileId}:${byFile.targetLocale}:${byFile.step}`;
    let tasks = fileTasks.get(lookupKey);
    if (!tasks) {
      tasks = byFile.repositorySourceFileId ? personTasksForString(byFile) : Promise.resolve([]);
      fileTasks.set(lookupKey, tasks);
    }
    return withKeyTasks(
      await tasks,
      translationKeyId ? keyTasks.get(translationKeyId) : undefined,
      lookup,
    );
  };
  return (
    segment: SavedSegment,
    repositorySourceFileId: string | null,
  ): Promise<PersonTaskSave | undefined> =>
    personTaskForSave(
      {
        organizationId,
        projectId: segment.projectId,
        repositorySourceFileId,
        translationKeyId: segment.translationKeyId,
        targetLocale: segment.targetLocale,
        step: segment.step,
        savedAt: segment.occurredAt,
        byPerson: !segment.automated,
        actorUserId: segment.actorUserId,
      },
      tasksFor,
    );
}

/** Records saves whose texts have their memory scores, in one transaction. */
async function recordScoredSaves(
  organizationId: string,
  segments: SavedSegment[],
  keyById: ReadonlyMap<string, SavedKey>,
  sourceLocales: ReadonlyMap<string, string>,
  scores: ReadonlyMap<string, ReadonlyMap<string, number>>,
): Promise<number> {
  if (segments.length === 0) return 0;
  const keyIds = [...new Set(segments.map((segment) => segment.translationKeyId))];
  const translations = await db
    .select({
      id: schema.projectTranslations.id,
      translationKeyId: schema.projectTranslations.translationKeyId,
      targetLocale: schema.projectTranslations.targetLocale,
      text: schema.projectTranslations.text,
      sourceJobId: schema.projectTranslations.sourceJobId,
    })
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.organizationId, organizationId),
        inArray(schema.projectTranslations.translationKeyId, keyIds),
      ),
    );
  const translationByKey = new Map(
    translations.map((row) => [`${row.translationKeyId}:${row.targetLocale}`, row]),
  );
  // What each person was given and whether they kept it, from the editor's own history at the
  // time of their save: the translation now may have been overwritten since.
  // The saves that will be recorded: a person's, of a string in its project with text saved.
  const personSaves = segments.flatMap((segment) => {
    const key = keyById.get(segment.translationKeyId);
    const translation = translationByKey.get(`${segment.translationKeyId}:${segment.targetLocale}`);
    return segment.automated ||
      !key ||
      key.projectId !== segment.projectId ||
      !translation?.text.trim()
      ? []
      : [{ segment, translation }];
  });
  const origins = await textOrigins(
    organizationId,
    personSaves.map(({ segment, translation }) => ({
      translationId: translation.id,
      revisionId: segment.revisionId,
      at: segment.occurredAt,
      actorUserId: segment.actorUserId,
    })),
  );
  const originOf = new Map(
    personSaves.map(({ segment }, index) => [segmentKey(segment), origins[index]]),
  );
  const taskFor = await personTaskFinder(organizationId, segments);
  // By job, language, step and person: what one analysis and its completions are recorded for.
  type Save = { segment: SavedSegment; sourceJobId: string | undefined; step: ReportStep };
  const groups = new Map<string, Save[]>();
  for (const segment of segments) {
    const key = keyById.get(segment.translationKeyId);
    const translation = translationByKey.get(`${segment.translationKeyId}:${segment.targetLocale}`);
    if (!key || key.projectId !== segment.projectId || !translation?.text.trim()) continue;
    const task = await taskFor(segment, key.repositorySourceFileId);
    const sourceJobId = task?.jobId ?? translation.sourceJobId ?? undefined;
    const step = task?.step ?? segment.step;
    const groupKey = `${segment.projectId}:${sourceJobId ?? ""}:${segment.targetLocale}:${step}:${segment.actorUserId ?? ""}:${segment.automated}`;
    const group = groups.get(groupKey) ?? [];
    group.push({ segment, sourceJobId, step });
    groups.set(groupKey, group);
  }
  const work = [...groups.values()].map((group): SavedWork => {
    const { segment, sourceJobId, step } = group[0];
    const saved = group.map(({ segment }) => {
      const origin = segment.automated
        ? { source: "ai" as CompletionSource, unchanged: undefined, postEditScore: null }
        : personSave(originOf.get(segmentKey(segment)));
      return [segment.translationKeyId, origin] as const;
    });
    return {
      projectId: segment.projectId,
      jobId: sourceJobId,
      sourceLocale: sourceLocales.get(segment.projectId) ?? "en",
      targetLocale: segment.targetLocale,
      step,
      sourceEntries: Object.fromEntries(
        group.map(({ segment }) => [
          segment.translationKeyId,
          keyById.get(segment.translationKeyId)!.sourceText,
        ]),
      ),
      occurredAt: Object.fromEntries(
        group.map(({ segment }) => [segment.translationKeyId, segment.occurredAt]),
      ),
      billable: !segment.automated,
      scores: scores.get(memoryOf(segment)) ?? new Map(),
      provenance: segment.automated ? "automated" : "human",
      actorUserId: segment.automated ? null : segment.actorUserId,
      sources: Object.fromEntries(saved.map(([key, origin]) => [key, origin.source])),
      unchanged: Object.fromEntries(
        saved.flatMap(([key, origin]) =>
          origin.unchanged === undefined ? [] : [[key, origin.unchanged] as const],
        ),
      ),
      postEditScores: Object.fromEntries(
        saved.flatMap(([key, origin]) =>
          origin.postEditScore === null ? [] : [[key, origin.postEditScore] as const],
        ),
      ),
    };
  });
  await recordSavedWork(organizationId, work);
  return [...groups.values()].reduce((count, group) => count + group.length, 0);
}
