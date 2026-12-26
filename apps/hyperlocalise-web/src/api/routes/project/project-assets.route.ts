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
import { createProjectVideoFrameTextRoutes } from "./project-video-frame-text.route";
import { createProjectVideoRefinementsRoutes } from "./project-video-refinements.route";
import { createProjectImageTextLayerRoutes } from "./project-image-text-layers.route";

import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { canAccessStoredFile } from "@/api/auth/team-access";
import type { AuthVariables } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import { parseByteRange, sliceStream } from "@/lib/file-storage/byte-range";
import { getStoredFileStore } from "@/lib/file-storage/stored-file-store";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { projectIdSchema } from "@/lib/projects/identity/project-id";
import {
  resolveTaskRouteProjectAccess,
  taskRouteAccessCovers,
} from "@/lib/projects/jobs/task-access";

import { fileNotFoundResponse } from "../file/file.shared";
import { projectNotFoundResponse } from "./project.shared";

const projectAssetParamsSchema = z.object({
  projectId: projectIdSchema,
  fileId: z.string().trim().min(1).max(128),
});

const validateProjectAssetParams = validator("param", (value, c) => {
  const parsed = projectAssetParamsSchema.safeParse(value);
  if (!parsed.success) {
    return fileNotFoundResponse(c);
  }
  return parsed.data;
});

/** The language of a translated image, video or document. A source file has none. */
function translatedFileLocale(metadata: Record<string, unknown>) {
  return typeof metadata.targetLocale === "string" ? metadata.targetLocale : undefined;
}

type CreateProjectAssetRoutesOptions = {
  fileStorageAdapter?: FileStorageAdapter;
};

export function createProjectAssetRoutes(options: CreateProjectAssetRoutesOptions = {}) {
  return new Hono<{ Variables: AuthVariables }>()
    .route("/:fileId/text-layers", createProjectImageTextLayerRoutes(options))
    .route("/:fileId/frame-text", createProjectVideoFrameTextRoutes())
    .route("/:fileId/refinements", createProjectVideoRefinementsRoutes())
    .get("/:fileId", validateProjectAssetParams, async (c) => {
      const params = c.req.valid("param");
      const organizationId = c.var.auth.organization.localOrganizationId;

      // Open to the owner of an open task in the project, a vendor included
      // (`vendor-access.ts`): the task's own source file only.
      const access = await resolveTaskRouteProjectAccess(c.var.auth, params.projectId);
      if (!access || !taskRouteAccessCovers(access, { sourceFileId: params.fileId })) {
        return projectNotFoundResponse(c);
      }

      const [file] = await db
        .select({
          id: schema.storedFiles.id,
          organizationId: schema.storedFiles.organizationId,
          projectId: schema.storedFiles.projectId,
          createdByUserId: schema.storedFiles.createdByUserId,
          sourceInteractionId: schema.storedFiles.sourceInteractionId,
          storageKey: schema.storedFiles.storageKey,
          filename: schema.storedFiles.filename,
          contentType: schema.storedFiles.contentType,
          metadata: schema.storedFiles.metadata,
          byteSize: schema.storedFiles.byteSize,
        })
        .from(schema.storedFiles)
        .where(
          and(
            eq(schema.storedFiles.id, params.fileId),
            eq(schema.storedFiles.organizationId, organizationId),
          ),
        )
        .limit(1);

      if (
        !file ||
        (file.projectId !== null && file.projectId !== params.projectId) ||
        (access.kind === "team" &&
          (!taskRouteAccessCovers(access, {
            sourceFileId: params.fileId,
            locale: translatedFileLocale(file.metadata),
          }) ||
            !(await canAccessStoredFile(
              c.var.auth,
              { ...file, viaProjectId: params.projectId },
              { includeGrants: true },
            ))))
      ) {
        return fileNotFoundResponse(c);
      }

      // Browsers can only jump to a moment of a video that is sent in parts.
      const isVideo = file.contentType.startsWith("video/");
      const range = isVideo ? parseByteRange(c.req.header("Range"), file.byteSize) : null;
      if (range === "unsatisfiable") {
        return c.body(null, 416, { "Content-Range": `bytes */${file.byteSize}` });
      }

      const storedObject = await getStoredFileStore(options.fileStorageAdapter).read(file);

      if (!storedObject) {
        return fileNotFoundResponse(c);
      }

      c.header(
        "Content-Type",
        storedObject.contentType ?? file.contentType ?? "application/octet-stream",
      );
      c.header(
        "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      );
      c.header("Content-Security-Policy", "default-src 'none'; sandbox;");
      c.header("X-Content-Type-Options", "nosniff");
      c.header("Cache-Control", "private, max-age=60");

      if (isVideo) c.header("Accept-Ranges", "bytes");
      if (range) {
        c.header("Content-Range", `bytes ${range.start}-${range.end}/${file.byteSize}`);
        c.header("Content-Length", String(range.end - range.start + 1));
        return c.body(sliceStream(storedObject.body, range), 206);
      }
      return c.body(storedObject.body);
    });
}
