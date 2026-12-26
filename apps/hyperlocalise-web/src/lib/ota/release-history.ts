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
import { and, count, desc, eq, gte, inArray, lt, sql, type AnyColumn, type SQL } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type {
  OtaDistributionEventDetails,
  OtaDistributionEventKind,
  OtaPublicFormat,
  OtaReleaseChangeSummary,
} from "@/lib/database/schema/ota";
import type { OtaDistribution, OtaRelease } from "@/lib/database/types";

import { releaseLocales } from "./locale-delivery";
import {
  diffOtaRelease,
  otaWireKey,
  parseOtaFileEntries,
  type OtaReleaseReview,
  type OtaReviewBaseline,
  type OtaReviewChange,
} from "./release-review";
import type { OtaReleaseSnapshot } from "./snapshot";

/** `name` is null when the member has not set one. */
export type OtaHistoryPerson = { id: string; name: string | null };

/** A release as lists show it: no file bodies, no manifest. */
export type OtaReleaseHistoryItem = {
  id: string;
  sequence: number;
  status: OtaRelease["status"];
  releasedAt: string;
  /** Null when the member's account was deleted. */
  publishedBy: OtaHistoryPerson | null;
  /** Null for releases published before the counts were recorded. */
  changes: OtaReleaseChangeSummary | null;
  /** What apps get now. Never true for a revoked distribution. */
  isLive: boolean;
};

type DateWindow = {
  /** Included. */
  from?: Date;
  /** Not included. */
  to?: Date;
};

const releasePersonColumns = {
  userId: schema.users.id,
  firstName: schema.users.firstName,
  lastName: schema.users.lastName,
};

/** Everything a list needs from a release. `contents` can be many megabytes: never add it here. */
const releaseColumns = {
  id: schema.otaReleases.id,
  sequence: schema.otaReleases.sequence,
  status: schema.otaReleases.status,
  releasedAt: schema.otaReleases.releasedAt,
  changeSummary: schema.otaReleases.changeSummary,
  ...releasePersonColumns,
};

type PersonRow = { userId: string | null; firstName: string | null; lastName: string | null };

function toPerson(row: PersonRow): OtaHistoryPerson | null {
  if (!row.userId) {
    return null;
  }
  const name = [row.firstName?.trim(), row.lastName?.trim()].filter(Boolean).join(" ");
  return { id: row.userId, name: name || null };
}

function toPeople(rows: readonly PersonRow[]): OtaHistoryPerson[] {
  const people = new Map<string, OtaHistoryPerson>();
  for (const row of rows) {
    const person = toPerson(row);
    if (person) {
      people.set(person.id, person);
    }
  }
  return [...people.values()].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
}

function withinWindow(column: AnyColumn, window: DateWindow): (SQL | undefined)[] {
  return [
    window.from ? gte(column, window.from) : undefined,
    window.to ? lt(column, window.to) : undefined,
  ];
}

async function loadLiveReleaseId(
  distribution: Pick<OtaDistribution, "id" | "revokedAt">,
): Promise<string | null> {
  if (distribution.revokedAt) {
    return null;
  }
  const [live] = await db
    .select({ id: schema.otaReleases.id })
    .from(schema.otaReleases)
    .where(
      and(
        eq(schema.otaReleases.distributionId, distribution.id),
        eq(schema.otaReleases.status, "success"),
      ),
    )
    .orderBy(desc(schema.otaReleases.sequence))
    .limit(1);
  return live?.id ?? null;
}

type ReleaseRow = PersonRow &
  Pick<OtaRelease, "id" | "sequence" | "status" | "releasedAt" | "changeSummary">;

function toHistoryItem(row: ReleaseRow, liveReleaseId: string | null): OtaReleaseHistoryItem {
  return {
    id: row.id,
    sequence: row.sequence,
    status: row.status,
    releasedAt: row.releasedAt.toISOString(),
    publishedBy: toPerson(row),
    changes: row.changeSummary,
    isLive: row.id === liveReleaseId,
  };
}

export type OtaReleaseHistoryPage = {
  releases: OtaReleaseHistoryItem[];
  /** Releases the filters keep, on every page. */
  total: number;
  /** Pass as `cursor` for the older page; null on the last one. */
  nextCursor: number | null;
  /** Everyone who published a release here, whatever the filters. */
  publishers: OtaHistoryPerson[];
};

/** One distribution's releases, newest first, a page at a time. */
export async function listOtaReleaseHistory(
  distribution: Pick<OtaDistribution, "id" | "revokedAt">,
  input: DateWindow & {
    /** The last sequence of the previous page. */
    cursor?: number;
    limit: number;
    publishedByUserId?: string;
  },
): Promise<OtaReleaseHistoryPage> {
  const releases = schema.otaReleases;
  const filters = and(
    eq(releases.distributionId, distribution.id),
    input.publishedByUserId ? eq(releases.releasedByUserId, input.publishedByUserId) : undefined,
    ...withinWindow(releases.releasedAt, input),
  );
  const [rows, [totals], liveReleaseId, publisherRows] = await Promise.all([
    db
      .select(releaseColumns)
      .from(releases)
      .leftJoin(schema.users, eq(schema.users.id, releases.releasedByUserId))
      .where(and(filters, input.cursor ? lt(releases.sequence, input.cursor) : undefined))
      .orderBy(desc(releases.sequence))
      .limit(input.limit + 1),
    db.select({ total: count() }).from(releases).where(filters),
    loadLiveReleaseId(distribution),
    db
      .selectDistinct(releasePersonColumns)
      .from(releases)
      .innerJoin(schema.users, eq(schema.users.id, releases.releasedByUserId))
      .where(eq(releases.distributionId, distribution.id)),
  ]);
  const page = rows.slice(0, input.limit);
  return {
    releases: page.map((row) => toHistoryItem(row, liveReleaseId)),
    total: totals?.total ?? 0,
    nextCursor: rows.length > input.limit ? (page.at(-1)?.sequence ?? null) : null,
    publishers: toPeople(publisherRows),
  };
}

export type OtaHistoryChange = Pick<
  OtaReviewChange,
  "locale" | "exportPath" | "key" | "change" | "before" | "after"
>;

export type OtaReleaseComparison = {
  release: OtaReleaseHistoryItem;
  /** The release apps had before this one; null for a first release. */
  previous: OtaReleaseHistoryItem | null;
  /**
   * `content_missing`: the files of one of the two are no longer saved, so nothing can be
   * compared. Showing the rest as added or removed would be wrong.
   */
  status: "ready" | "content_missing";
  missingSequences: number[];
  /** Null unless `status` is `ready`. */
  diff: {
    format: OtaPublicFormat;
    previousFormat: OtaPublicFormat | null;
    totals: { added: number; updated: number; removed: number };
    locales: { locale: string; changes: number }[];
    files: { exportPath: string; changes: number }[];
    changes: OtaHistoryChange[];
    /** True when `changes` was cut; the counts still cover every change. */
    changesTruncated: boolean;
  } | null;
};

type StoredRelease = Pick<OtaRelease, "manifest" | "contents">;

/** False when a file the manifest lists has no saved body. An empty file still has one. */
function hasEveryBody({ manifest, contents }: StoredRelease): boolean {
  return Object.entries(manifest.content).every(([locale, paths]) => {
    const prefix = `/content/${locale}/`;
    return paths.every((path) => contents[locale]?.[path.slice(prefix.length)] !== undefined);
  });
}

/**
 * A published release in the shape `diffOtaRelease` takes for a proposed one, so history and the
 * release review compare the same way. An Android file only has resource names; where the previous
 * release was in another format, its keys are used so the same string is not removed and added.
 * Two keys can share a name (`a.b` and `a_b`); as in the review, the one with the same text wins,
 * then the exact key.
 */
export function toComparableSnapshot(
  release: StoredRelease,
  previous: StoredRelease | null,
): OtaReleaseSnapshot {
  const { contents, manifest } = release;
  const locales = releaseLocales(manifest);
  const renamed =
    previous !== null &&
    manifest.format === "android-xml" &&
    previous.manifest.format !== "android-xml";
  return {
    // A locale that is turned off is still in the release, so it is not a removed one.
    manifest: { ...manifest, languages: locales },
    files: [],
    entries: locales.flatMap((locale) =>
      manifest.files.map((exportPath) => {
        const path = exportPath.replace(/^\//, "");
        const originals = new Map<string, { key: string; text: string }[]>();
        const previousBody = renamed ? previous.contents[locale]?.[path] : undefined;
        if (previous && previousBody !== undefined) {
          for (const [key, text] of parseOtaFileEntries(previous.manifest.format, previousBody)) {
            const name = otaWireKey(manifest.format, key);
            originals.set(name, [...(originals.get(name) ?? []), { key, text }]);
          }
        }
        const originalKey = (name: string, text: string) => {
          const candidates = originals.get(name) ?? [];
          const match =
            candidates.find((candidate) => candidate.text === text) ??
            candidates.find((candidate) => candidate.key === name) ??
            candidates[0];
          return match?.key ?? name;
        };
        const saved = parseOtaFileEntries(manifest.format, contents[locale]?.[path] ?? "");
        return {
          locale,
          exportPath,
          sourcePath: "",
          fileId: "",
          entries: [...saved].map(([key, text]) => ({
            keyId: "",
            key: originalKey(key, text),
            text,
          })),
          excluded: [],
        };
      }),
    ),
  };
}

function toHistoryDiff(review: OtaReleaseReview): NonNullable<OtaReleaseComparison["diff"]> {
  const changesOf = (stat: { added: number; updated: number; removed: number }) =>
    stat.added + stat.updated + stat.removed;
  return {
    format: review.format,
    previousFormat: review.baseline?.format ?? null,
    totals: {
      added: review.totals.added,
      updated: review.totals.updated,
      removed: review.totals.removed,
    },
    locales: review.locales.map((stat) => ({ locale: stat.locale, changes: changesOf(stat) })),
    files: review.files.map((stat) => ({
      exportPath: stat.exportPath,
      changes: changesOf(stat),
    })),
    changes: review.changes.map((change) => ({
      locale: change.locale,
      exportPath: change.exportPath,
      key: change.key,
      change: change.change,
      before: change.before,
      after: change.after,
    })),
    changesTruncated: review.changesTruncated,
  };
}

/**
 * Compares a release with the one apps had before it. The only history read that loads file
 * bodies, and only those of the two releases.
 */
export async function compareOtaReleaseWithPrevious(
  distribution: Pick<OtaDistribution, "id" | "revokedAt">,
  releaseId: string,
): Promise<OtaReleaseComparison | null> {
  const releases = schema.otaReleases;
  const load = (where: SQL | undefined) =>
    db
      .select({ ...releaseColumns, manifest: releases.manifest, contents: releases.contents })
      .from(releases)
      .leftJoin(schema.users, eq(schema.users.id, releases.releasedByUserId))
      .where(and(eq(releases.distributionId, distribution.id), where))
      .orderBy(desc(releases.sequence))
      .limit(1);
  const [release] = await load(eq(releases.id, releaseId));
  if (!release) {
    return null;
  }
  const [[previous], liveReleaseId] = await Promise.all([
    // A failed release never reached apps, so it is not what this one replaced.
    load(and(eq(releases.status, "success"), lt(releases.sequence, release.sequence))),
    loadLiveReleaseId(distribution),
  ]);

  const missingSequences = [release, previous]
    .filter((row) => row !== undefined)
    .filter((row) => !hasEveryBody(row))
    .map((row) => row.sequence);
  const summary = {
    release: toHistoryItem(release, liveReleaseId),
    previous: previous ? toHistoryItem(previous, liveReleaseId) : null,
    missingSequences,
  };
  if (missingSequences.length > 0) {
    return { ...summary, status: "content_missing", diff: null };
  }

  const baseline: OtaReviewBaseline | null = previous
    ? {
        releaseId: previous.id,
        sequence: previous.sequence,
        releasedAt: previous.releasedAt,
        manifest: previous.manifest,
        contents: previous.contents,
      }
    : null;
  const review = diffOtaRelease({
    proposed: toComparableSnapshot(release, previous ?? null),
    baseline,
    sourceLocale: null,
    hasSelection: true,
  });
  return { ...summary, status: "ready", diff: toHistoryDiff(review) };
}

export const OTA_ACTIVITY_CATEGORIES = ["publishing", "distributions", "experiments"] as const;
export type OtaActivityCategory = (typeof OTA_ACTIVITY_CATEGORIES)[number];

/** Hyperlab writes these to the workspace activity log (`apps/go-svc/hyperlab-readiness.go`). */
const EXPERIMENT_EVENT_TYPES = [
  "hyperlab_experiment_created",
  "hyperlab_experiment_updated",
  "hyperlab_experiment_status_changed",
] as const;
type ExperimentEventType = (typeof EXPERIMENT_EVENT_TYPES)[number];

type OtaActivityBase = {
  id: string;
  at: string;
  /** Null when the member's account was deleted, or the actor was not recorded. */
  actor: OtaHistoryPerson | null;
};

export type OtaActivityEntry = OtaActivityBase &
  (
    | {
        category: "publishing";
        distribution: { id: string; name: string };
        release: {
          id: string;
          sequence: number;
          status: OtaRelease["status"];
          changes: OtaReleaseChangeSummary | null;
        };
      }
    | {
        category: "distributions";
        distribution: { id: string; name: string };
        kind: OtaDistributionEventKind;
        details: OtaDistributionEventDetails;
      }
    | {
        category: "experiments";
        experiment: { id: string; name: string };
        eventType: ExperimentEventType;
        part: string | null;
        status: string | null;
      }
  );

export type OtaActivityPage = {
  activity: OtaActivityEntry[];
  /** Pass as `cursor` for older entries; null at the end. */
  nextCursor: string | null;
  /** Everyone in the feed, for the filter. Only sent with the first page. */
  people: OtaHistoryPerson[] | null;
};

/** A position in the feed. `at` keeps Postgres' microseconds, which a `Date` would drop. */
type ActivityCursor = { at: string; id: string };

const CURSOR_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const CURSOR_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function encodeOtaActivityCursor(cursor: ActivityCursor): string {
  return Buffer.from(`${cursor.at}|${cursor.id}`, "utf8").toString("base64url");
}

export function decodeOtaActivityCursor(raw: string): ActivityCursor | null {
  const [at, id, ...rest] = Buffer.from(raw, "base64url").toString("utf8").split("|");
  if (!at || !id || rest.length > 0 || !CURSOR_AT.test(at) || !CURSOR_ID.test(id)) {
    return null;
  }
  return Number.isNaN(Date.parse(at)) ? null : { at, id };
}

/** Fixed width and always UTC, so entries of different tables sort as text. */
function cursorTime(column: AnyColumn) {
  return sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

/**
 * The project's release activity, newest first: releases from `ota_releases`, other changes from
 * `ota_distribution_events`, and experiments that deliver this project's distributions from the
 * workspace activity log. Each source reads one page after the same cursor; the merge keeps the
 * newest, so a page costs the same however long the history is.
 */
export async function listOtaActivity(
  input: DateWindow & {
    organizationId: string;
    projectId: string;
    cursor?: ActivityCursor;
    limit: number;
    category?: OtaActivityCategory;
    distributionId?: string;
    actorUserId?: string;
    /** Whether this member may read the workspace's experiment activity. */
    includeExperiments: boolean;
  },
): Promise<OtaActivityPage> {
  const { otaDistributionEvents: events, otaDistributions, otaReleases: releases, users } = schema;
  const log = schema.organizationActivityEvents;
  const wants = (category: OtaActivityCategory) =>
    (input.category === undefined || input.category === category) &&
    (category !== "experiments" || input.includeExperiments);
  const afterCursor = (at: AnyColumn, id: AnyColumn) =>
    input.cursor
      ? sql`(${at}, ${id}) < (${input.cursor.at}::timestamptz, ${input.cursor.id}::uuid)`
      : undefined;
  const pageOf = (at: AnyColumn, id: AnyColumn, actor: AnyColumn) => [
    input.actorUserId ? eq(actor, input.actorUserId) : undefined,
    ...withinWindow(at, input),
    afterCursor(at, id),
  ];

  const inProject = eq(otaDistributions.projectId, input.projectId);
  const onDistribution = input.distributionId
    ? eq(otaDistributions.id, input.distributionId)
    : undefined;
  // An experiment has no project of its own: it belongs here while a variant delivers one of this
  // project's distributions.
  const experimentScope = (distribution?: SQL) =>
    and(
      eq(log.organizationId, input.organizationId),
      eq(log.targetKind, "hyperlab_experiment"),
      inArray(log.eventType, [...EXPERIMENT_EVENT_TYPES]),
      inArray(
        log.targetId,
        db
          .select({ id: sql<string>`${schema.experimentVariants.experimentId}::text` })
          .from(schema.otaExperimentBindings)
          .innerJoin(
            schema.experimentVariants,
            eq(schema.experimentVariants.id, schema.otaExperimentBindings.variantId),
          )
          .innerJoin(
            otaDistributions,
            eq(otaDistributions.id, schema.otaExperimentBindings.distributionId),
          )
          .where(and(inProject, distribution)),
      ),
    );

  const [releaseRows, eventRows, experimentRows, people] = await Promise.all([
    wants("publishing")
      ? db
          .select({
            ...releaseColumns,
            at: cursorTime(releases.releasedAt),
            distributionId: otaDistributions.id,
            distributionName: otaDistributions.name,
          })
          .from(releases)
          .innerJoin(otaDistributions, eq(otaDistributions.id, releases.distributionId))
          .leftJoin(users, eq(users.id, releases.releasedByUserId))
          .where(
            and(
              inProject,
              onDistribution,
              ...pageOf(releases.releasedAt, releases.id, releases.releasedByUserId),
            ),
          )
          .orderBy(desc(releases.releasedAt), desc(releases.id))
          .limit(input.limit + 1)
      : [],
    wants("distributions")
      ? db
          .select({
            ...releasePersonColumns,
            id: events.id,
            at: cursorTime(events.createdAt),
            kind: events.kind,
            details: events.details,
            distributionId: otaDistributions.id,
            distributionName: otaDistributions.name,
          })
          .from(events)
          .innerJoin(otaDistributions, eq(otaDistributions.id, events.distributionId))
          .leftJoin(users, eq(users.id, events.actorUserId))
          .where(
            and(
              inProject,
              onDistribution,
              ...pageOf(events.createdAt, events.id, events.actorUserId),
            ),
          )
          .orderBy(desc(events.createdAt), desc(events.id))
          .limit(input.limit + 1)
      : [],
    wants("experiments")
      ? db
          .select({
            ...releasePersonColumns,
            id: log.id,
            at: cursorTime(log.createdAt),
            eventType: log.eventType,
            payload: log.payload,
            experimentId: schema.experiments.id,
            experimentName: schema.experiments.name,
          })
          .from(log)
          .innerJoin(schema.experiments, sql`${schema.experiments.id}::text = ${log.targetId}`)
          .leftJoin(users, eq(users.id, log.actorUserId))
          .where(
            and(experimentScope(onDistribution), ...pageOf(log.createdAt, log.id, log.actorUserId)),
          )
          .orderBy(desc(log.createdAt), desc(log.id))
          .limit(input.limit + 1)
      : [],
    input.cursor ? null : loadActivityPeople(),
  ]);

  /** Everyone in the project's whole feed, so choosing one filter never hides the choices of another. */
  async function loadActivityPeople(): Promise<OtaHistoryPerson[]> {
    const [publishers, editors, experimenters] = await Promise.all([
      db
        .selectDistinct(releasePersonColumns)
        .from(releases)
        .innerJoin(otaDistributions, eq(otaDistributions.id, releases.distributionId))
        .innerJoin(users, eq(users.id, releases.releasedByUserId))
        .where(inProject),
      db
        .selectDistinct(releasePersonColumns)
        .from(events)
        .innerJoin(users, eq(users.id, events.actorUserId))
        .where(eq(events.projectId, input.projectId)),
      input.includeExperiments
        ? db
            .selectDistinct(releasePersonColumns)
            .from(log)
            .innerJoin(users, eq(users.id, log.actorUserId))
            .where(experimentScope())
        : [],
    ]);
    return toPeople([...publishers, ...editors, ...experimenters]);
  }

  const entries: OtaActivityEntry[] = [
    ...releaseRows.map((row) => ({
      category: "publishing" as const,
      id: row.id,
      at: row.at,
      actor: toPerson(row),
      distribution: { id: row.distributionId, name: row.distributionName },
      release: {
        id: row.id,
        sequence: row.sequence,
        status: row.status,
        changes: row.changeSummary,
      },
    })),
    ...eventRows.map((row) => ({
      category: "distributions" as const,
      id: row.id,
      at: row.at,
      actor: toPerson(row),
      distribution: { id: row.distributionId, name: row.distributionName },
      kind: row.kind,
      details: row.details,
    })),
    ...experimentRows.map((row) => ({
      category: "experiments" as const,
      id: row.id,
      at: row.at,
      actor: toPerson(row),
      experiment: { id: row.experimentId, name: row.experimentName },
      eventType: row.eventType as ExperimentEventType,
      part: typeof row.payload.part === "string" ? row.payload.part : null,
      status: typeof row.payload.status === "string" ? row.payload.status : null,
    })),
  ].sort((a, b) => compareDescending(a.at, b.at) || compareDescending(a.id, b.id));

  const page = entries.slice(0, input.limit);
  const last = page.at(-1);
  return {
    activity: page,
    nextCursor:
      entries.length > input.limit && last
        ? encodeOtaActivityCursor({ at: last.at, id: last.id })
        : null,
    people,
  };
}

/** Plain code-unit order, as Postgres orders timestamps and lowercase uuids. */
function compareDescending(a: string, b: string): number {
  return a === b ? 0 : a < b ? 1 : -1;
}
