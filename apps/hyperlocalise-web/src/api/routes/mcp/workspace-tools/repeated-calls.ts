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
import { createHash } from "node:crypto";

import { and, desc, eq, gt, inArray, like, sql } from "drizzle-orm";

import type { ApiAuthContext } from "@/api/auth/workos";
import { type DatabaseClient, db, schema } from "@/lib/database/client";
import { canonicalizeLocale } from "@/lib/i18n/locales";

import type { BranchChange, RepeatedCalls } from "./workspace-tool";

/**
 * How long a project counts as made by the same call. An agent repeats a call within seconds of
 * losing its connection; later the same request is more likely a wish for a second project.
 */
const REPEATED_PROJECT_MINUTES = 10;

/** How long after a create or merge ended a repeated call still gets its result. */
const REPEATED_BRANCH_MS = 10 * 60_000;

const localeKey = (locale: string) => (canonicalizeLocale(locale) ?? locale).toLowerCase();

const localeSet = (locales: readonly string[]) =>
  [...new Set(locales.map(localeKey))].sort().join(" ");

/**
 * Finds what an earlier, identical call of the same person already made, so an agent that repeats
 * a call after a lost connection does not make it twice. Identical calls run one after another:
 * the second one waits for the first and then finds its result.
 */
export function createRepeatedCalls(auth: ApiAuthContext): RepeatedCalls {
  const organizationId = auth.organization.localOrganizationId;
  const userId = auth.user.localUserId;

  function oneAtATime<T>(key: string, run: (tx: DatabaseClient) => Promise<T>) {
    return db.transaction(async (tx) => {
      const lock = `mcp-call:${organizationId}:${userId}:${key}`;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`);
      return run(tx);
    });
  }

  /**
   * Whether the change is already made, so that making it again would be refused: the name is taken
   * by the branch it created, or the branch it merged is gone. A sync can always be done again, and
   * may then bring in newer changes.
   */
  async function isStillMade(change: BranchChange, result: unknown) {
    if (change.type === "branch.sync") return false;
    const typed = change.type === "branch.create" ? change.body.name : change.name;
    // As go-svc saves it: without spaces and slashes around it.
    const name = typed.trim().replace(/^\/+|\/+$/g, "");
    const [active] = await db
      .select({ id: schema.projectBranches.id })
      .from(schema.projectBranches)
      .where(
        and(
          eq(schema.projectBranches.organizationId, organizationId),
          eq(schema.projectBranches.projectId, change.projectId),
          eq(schema.projectBranches.name, name),
          eq(schema.projectBranches.status, "active"),
        ),
      )
      .limit(1);
    if (change.type === "branch.merge") return !active;
    const created = result as { branch?: { id?: string } } | null;
    return active !== undefined && active.id === created?.branch?.id;
  }

  return {
    // Needs no lock: calls that arrive together find the same last operation, so they get the same
    // key, and go-svc starts one operation for a key.
    async branchChange(change) {
      const hash = createHash("sha256").update(JSON.stringify(change)).digest("hex");
      const prefix = `mcp:${hash}`;
      const operations = schema.operations;
      const [last] = await db
        .select({
          id: operations.id,
          idempotencyKey: operations.idempotencyKey,
          status: operations.status,
          result: operations.result,
          createdAt: operations.createdAt,
          completedAt: operations.completedAt,
        })
        .from(operations)
        .where(
          and(
            eq(operations.organizationId, organizationId),
            eq(operations.createdByUserId, userId),
            like(operations.idempotencyKey, `${prefix}%`),
          ),
        )
        .orderBy(desc(operations.createdAt))
        .limit(1);
      if (!last?.idempotencyKey) return { idempotencyKey: prefix, startedAt: new Date() };

      const isRunning = last.status === "queued" || last.status === "running";
      const endedLately =
        last.status === "succeeded" &&
        Date.now() - (last.completedAt?.getTime() ?? 0) < REPEATED_BRANCH_MS;
      if (isRunning || (endedLately && (await isStillMade(change, last.result)))) {
        return { idempotencyKey: last.idempotencyKey, startedAt: last.createdAt };
      }
      return { idempotencyKey: `${prefix}:${last.id}`, startedAt: new Date() };
    },

    createProject(input, create) {
      const name = input.name.trim();
      return oneAtATime(`project:${name}`, async (tx) => {
        const [template] = input.templateId
          ? await tx
              .select({
                description: schema.projectTemplates.projectDescription,
                translationContext: schema.projectTemplates.translationContext,
                sourceLocale: schema.projectTemplates.sourceLocale,
                targetLocales: schema.projectTemplates.targetLocales,
              })
              .from(schema.projectTemplates)
              .where(
                and(
                  eq(schema.projectTemplates.id, input.templateId),
                  eq(schema.projectTemplates.organizationId, organizationId),
                ),
              )
              .limit(1)
          : [];
        const recent = await tx
          .select({
            id: schema.projects.id,
            sourceLocale: schema.projects.sourceLocale,
            targetLocales: schema.projects.targetLocales,
          })
          .from(schema.projects)
          .where(
            and(
              eq(schema.projects.organizationId, organizationId),
              eq(schema.projects.createdByUserId, userId),
              eq(schema.projects.source, "native"),
              eq(schema.projects.isActive, true),
              eq(schema.projects.name, name),
              eq(schema.projects.description, input.description ?? template?.description ?? ""),
              eq(
                schema.projects.translationContext,
                input.translationContext ?? template?.translationContext ?? "",
              ),
              input.teamId ? eq(schema.projects.teamId, input.teamId) : undefined,
              gt(
                schema.projects.createdAt,
                sql`now() - make_interval(mins => ${REPEATED_PROJECT_MINUTES})`,
              ),
            ),
          )
          .orderBy(desc(schema.projects.createdAt));
        const sourceLocale = input.sourceLocale ?? template?.sourceLocale ?? "";
        const targetLocales = localeSet(input.targetLocales ?? template?.targetLocales ?? []);
        const same = recent.find(
          (project) =>
            localeKey(project.sourceLocale ?? "") === localeKey(sourceLocale) &&
            localeSet(project.targetLocales) === targetLocales,
        );
        return same ? { repeatedId: same.id } : { created: await create() };
      });
    },

    translateFile({ projectId, sourcePath, locales, forceEmpty }, create) {
      return oneAtATime(`translate:${projectId}:${sourcePath}`, async (tx) => {
        const versions = schema.repositorySourceFileVersions;
        const files = schema.repositorySourceFiles;
        const [newest] = await tx
          .select({ id: versions.id })
          .from(versions)
          .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
          .where(
            and(
              eq(versions.organizationId, organizationId),
              eq(versions.projectId, projectId),
              eq(files.sourcePath, sourcePath),
              eq(files.branchName, "main"),
            ),
          )
          .orderBy(desc(versions.createdAt), desc(versions.id))
          .limit(1);
        // A job of an older version does not translate what the newest one added.
        const open = newest
          ? await tx
              .select({ id: schema.jobs.id, input: schema.jobs.inputPayload })
              .from(schema.jobs)
              .innerJoin(
                schema.translationJobDetails,
                eq(schema.translationJobDetails.jobId, schema.jobs.id),
              )
              .where(
                and(
                  eq(schema.jobs.organizationId, organizationId),
                  eq(schema.jobs.projectId, projectId),
                  eq(schema.jobs.createdByUserId, userId),
                  eq(schema.jobs.kind, "translation"),
                  eq(schema.jobs.assigneeType, "agent"),
                  inArray(schema.jobs.status, ["queued", "running"]),
                  eq(schema.translationJobDetails.type, "file"),
                  eq(schema.translationJobDetails.sourceFileVersionId, newest.id),
                ),
              )
              .orderBy(desc(schema.jobs.createdAt))
          : [];
        const same = open.find(({ input }) => {
          const job = input as {
            targetLocales?: string[];
            metadata?: { forceEmpty?: string };
          } | null;
          return (
            localeSet(job?.targetLocales ?? []) === localeSet(locales) &&
            (job?.metadata?.forceEmpty === "true") === Boolean(forceEmpty)
          );
        });
        return same ? { repeatedId: same.id } : { created: await create() };
      });
    },
  };
}
