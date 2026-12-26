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
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";
import { isWriteBackTranslationAllowed } from "@/api/auth/capability-guards";
import { canAccessStoredFile, resolveCallerProjectAccessLevel } from "@/api/auth/team-access";
import type { AuthVariables } from "@/api/auth/workos";
import {
  badRequestResponse,
  conflictResponse,
  payloadTooLargeResponse,
} from "@/api/response.schema";
import { db, schema } from "@/lib/database/client";
import { grantScopeAllowsLocale } from "@/lib/projects/access/project-grant-policy";
import { readVideoRefinements } from "@/lib/projects/files/video-refinements";
import { fileNotFoundResponse } from "../file/file.shared";
import { videoFrameParamsSchema } from "./project-video-frame-text.schema";
import {
  updateVideoRefinementsSchema,
  videoRefinementsQuerySchema,
} from "./project-video-refinements.schema";
import {
  getOwnedProject,
  projectForbiddenResponse,
  projectNotFoundResponse,
} from "./project.shared";

const MAX_BODY_BYTES = 1024 * 1024;

type Variables = AuthVariables & {
  videoFile: typeof schema.storedFiles.$inferSelect;
  videoLocale: string;
};

const loadVideo = createMiddleware<{ Variables: Variables }>(async (c, next) => {
  const params = videoFrameParamsSchema.safeParse(c.req.param());
  if (!params.success) return fileNotFoundResponse(c);
  const query = videoRefinementsQuerySchema.safeParse(c.req.query());
  if (!query.success) return badRequestResponse(c, "invalid_locale");
  const { projectId, fileId } = params.data;
  if (!(await getOwnedProject(c.var.auth, projectId, { includeGrants: true })))
    return projectNotFoundResponse(c);
  const [file] = await db
    .select()
    .from(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, fileId),
        eq(schema.storedFiles.organizationId, c.var.auth.organization.localOrganizationId),
        eq(schema.storedFiles.projectId, projectId),
      ),
    )
    .limit(1);
  if (!file || !(await canAccessStoredFile(c.var.auth, file, { includeGrants: true })))
    return fileNotFoundResponse(c);
  if (file.contentType !== "video/mp4") return badRequestResponse(c, "unsupported_video_type");
  c.set("videoFile", file);
  c.set("videoLocale", query.data.locale);
  c.header("Cache-Control", "private, no-store");
  await next();
});

/** What people want from the translation of a video, kept with the source video for each language. */
export function createProjectVideoRefinementsRoutes() {
  return new Hono<{ Variables: Variables }>()
    .use("/", loadVideo)
    .get("/", (c) => {
      const { metadata, sha256 } = c.var.videoFile;
      return c.json(readVideoRefinements(metadata, sha256, c.var.videoLocale));
    })
    .put(
      "/",
      bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => payloadTooLargeResponse(c) }),
      validator("json", (value, c) => {
        const parsed = updateVideoRefinementsSchema.safeParse(value);
        return parsed.success ? parsed.data : badRequestResponse(c, "invalid_video_refinements");
      }),
      async (c) => {
        const { videoFile: file, videoLocale: locale } = c.var;
        if (!isWriteBackTranslationAllowed(c.var.auth.membership.role))
          return projectForbiddenResponse(c);
        const level = await resolveCallerProjectAccessLevel(c.var.auth, file.projectId!);
        if (level.kind === "grant" && !grantScopeAllowsLocale(level.scope, "edit", locale))
          return projectForbiddenResponse(c);

        const input = c.req.valid("json");
        const conflict = () =>
          conflictResponse(
            c,
            "video_refinements_conflict",
            "Someone else saved these refinements. Reload before saving.",
          );
        if (input.revision !== readVideoRefinements(file.metadata, file.sha256, locale).revision)
          return conflict();

        const saved = { revision: crypto.randomUUID(), refinements: input.refinements };
        const all = sql`coalesce(${schema.storedFiles.metadata}->'videoRefinements', '{}'::jsonb)`;
        const before =
          (file.metadata.videoRefinements as Record<string, unknown> | undefined)?.[locale] ?? null;
        const [updated] = await db
          .update(schema.storedFiles)
          .set({
            // Only this language, so people who work on two languages don't undo each other.
            metadata: sql`jsonb_set(${schema.storedFiles.metadata}, '{videoRefinements}', ${all} || ${JSON.stringify({ [locale]: { ...saved, sourceHash: file.sha256 } })}::jsonb)`,
          })
          .where(
            and(
              eq(schema.storedFiles.id, file.id),
              eq(schema.storedFiles.organizationId, file.organizationId),
              eq(schema.storedFiles.sha256, file.sha256),
              sql`coalesce(${all}->${locale}::text, 'null'::jsonb) = ${JSON.stringify(before)}::jsonb`,
            ),
          )
          .returning({ id: schema.storedFiles.id });
        return updated ? c.json(saved) : conflict();
      },
    );
}
