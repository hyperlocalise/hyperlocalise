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
import { Hono } from "hono";
import { validator } from "hono/validator";

import {
  figmaConnectionAuthMiddleware,
  type FigmaConnectionVariables,
} from "@/api/auth/figma-connection";
import { figmaCorsMiddleware } from "@/api/auth/figma-cors";
import {
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  notFoundResponse,
} from "@/api/response.schema";
import {
  getFigmaConnectionSession,
  resolveTeamAccessForFigmaConnection,
  touchFigmaConnectionUsage,
} from "@/lib/figma/connections";
import {
  collectFigmaPage,
  generateFigmaLocaleJobs,
  generateFigmaLocalization,
  getAccessibleFigmaProject,
  getCurrentFigmaPageJob,
  getFigmaLocalizationStatus,
  listFigmaPageLocaleStatuses,
  pullFigmaPageLocaleContent,
  startFigmaLocalization,
} from "@/lib/figma/localize-file";
import {
  getFigmaKeyTranslations,
  matchFigmaTextsToKeys,
  searchFigmaProjectKeys,
  syncFigmaFrameVisualContext,
} from "@/lib/figma/design-context";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createLogger } from "@/lib/log";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { PROJECT_ARCHIVED_ERROR } from "@/lib/projects/archived-project";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";
import { env } from "@/lib/env";

import {
  collectFigmaPageBodySchema,
  createFigmaJobBodySchema,
  currentFigmaJobQuerySchema,
  figmaJobIdParamSchema,
  figmaKeyTranslationsBodySchema,
  figmaLocalesQuerySchema,
  matchFigmaKeysBodySchema,
  pullFigmaTranslationsQuerySchema,
  searchFigmaKeysQuerySchema,
  syncFigmaVisualContextBodySchema,
} from "./figma-integration.schema";

const validateCollectBody = validator("json", (value, c) => {
  const parsed = collectFigmaPageBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_collect_payload",
      "Figma collect payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateLocalesQuery = validator("query", (value, c) => {
  const parsed = figmaLocalesQuerySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_locales_query",
      "Figma locales query is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateCreateJobBody = validator("json", (value, c) => {
  const parsed = createFigmaJobBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_job_payload",
      "Figma job payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateJobIdParams = validator("param", (value, c) => {
  const parsed = figmaJobIdParamSchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_figma_job_id", "Figma job id is invalid.");
  }
  return parsed.data;
});

const validateCurrentJobQuery = validator("query", (value, c) => {
  const parsed = currentFigmaJobQuerySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_current_job_query",
      "Figma current job query is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validatePullQuery = validator("query", (value, c) => {
  const parsed = pullFigmaTranslationsQuerySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_translations_query",
      "Figma translations query is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateMatchKeysBody = validator("json", (value, c) => {
  const parsed = matchFigmaKeysBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_key_match_payload",
      "Figma key match payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateSearchKeysQuery = validator("query", (value, c) => {
  const parsed = searchFigmaKeysQuerySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_key_search_query",
      "Figma key search query is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateKeyTranslationsBody = validator("json", (value, c) => {
  const parsed = figmaKeyTranslationsBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_key_translations_payload",
      "Figma key translations payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

const validateSyncVisualContextBody = validator("json", (value, c) => {
  const parsed = syncFigmaVisualContextBodySchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(
      c,
      "invalid_figma_visual_context_payload",
      "Figma visual context payload is invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
});

/** Go-svc 4xx codes the plugin can act on pass through; anything else is a server failure. */
const FIGMA_VISUAL_CONTEXT_PASSTHROUGH_STATUS = new Set([400, 404, 413, 415]);

type CreateFigmaIntegrationRoutesOptions = {
  jobQueue?: JobQueue<TranslationJobEventData>;
  fileStorageAdapter?: FileStorageAdapter;
};

const figmaIntegrationLogger = createLogger("figma-integration");

function localizeErrorResponse(
  c: Parameters<typeof badRequestResponse>[0] & { var: FigmaConnectionVariables },
  error: unknown,
) {
  const message = error instanceof Error ? error.message : "figma_localize_failed";
  const notFoundCodes = new Set([
    "figma_project_not_found",
    "figma_session_not_found",
    "translation_job_not_found",
    "job_not_found",
  ]);
  if (notFoundCodes.has(message)) {
    return notFoundResponse(c, message);
  }
  if (message === PROJECT_ARCHIVED_ERROR.code) {
    return conflictResponse(c, message, PROJECT_ARCHIVED_ERROR.message);
  }

  if (message === "figma_api_key_unauthorized") {
    return forbiddenResponse(c, message);
  }
  if (message === "source_upload_forbidden") {
    return forbiddenResponse(
      c,
      message,
      "Your role cannot add or change source text in Hyperlocalise. Ask an admin, localization manager or developer to upload this page.",
    );
  }

  const badRequestCodes = new Set([
    "figma_no_text_segments",
    "figma_page_not_collected",
    "figma_source_ingest_timeout",
    "job_not_enqueueable",
    "job_already_running",
    "file_translation_job_required",
    "native_job_required",
    "job_source_locale_not_in_project",
    "job_target_locale_not_in_project",
    "duplicate_job_target_locales",
    "invalid_job_source_locale",
    "invalid_job_target_locale",
  ]);
  if (badRequestCodes.has(message)) {
    return badRequestResponse(c, message);
  }

  figmaIntegrationLogger.warn("figma integration request failed", {
    connectionId: c.var.figmaConnection.id,
    organizationId: c.var.figmaConnection.organizationId,
    errorCode: message,
  });

  return c.json({ error: "figma_localize_failed" }, 500);
}

async function resolveConnectionAuth(connection: FigmaConnectionVariables["figmaConnection"]) {
  const auth = await resolveTeamAccessForFigmaConnection({
    organizationId: connection.organizationId,
    apiKeyId: connection.apiKeyId,
    userId: connection.userId,
  });
  if (!auth) {
    throw new Error("figma_api_key_unauthorized");
  }
  return auth;
}

export function createFigmaIntegrationRoutes(options: CreateFigmaIntegrationRoutesOptions = {}) {
  return new Hono<{ Variables: FigmaConnectionVariables }>()
    .use("*", figmaCorsMiddleware)
    .get("/health", async (c) => {
      const figmaOauthConfigured = Boolean(env.FIGMA_OAUTH_CLIENT_ID);
      return c.json(
        {
          ok: true,
          figmaOauthConfigured,
          ...(figmaOauthConfigured && env.FIGMA_OAUTH_CLIENT_ID
            ? { figmaOauthClientId: env.FIGMA_OAUTH_CLIENT_ID }
            : {}),
        },
        200,
      );
    })
    .get("/session", figmaConnectionAuthMiddleware, async (c) => {
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const session = await getFigmaConnectionSession({
          organizationId: connection.organizationId,
          connectionId: connection.id,
          userId: connection.userId,
        });
        return c.json({ session }, 200);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .post("/collect", figmaConnectionAuthMiddleware, validateCollectBody, async (c) => {
      const payload = c.req.valid("json");
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const auth = await resolveConnectionAuth(connection);
        const result = await collectFigmaPage({
          auth,
          apiKeyId: connection.apiKeyId,
          projectId: payload.projectId,
          fileKey: payload.fileKey,
          pageId: payload.pageId,
          fileName: payload.fileName,
          pageName: payload.pageName,
          segments: payload.segments,
          tags: payload.tags,
          keepApprovedTranslations: payload.keepApprovedTranslations,
          fileStorageAdapter: options.fileStorageAdapter,
        });
        return c.json(result, 201);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .get("/locales", figmaConnectionAuthMiddleware, validateLocalesQuery, async (c) => {
      const query = c.req.valid("query");
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const auth = await resolveConnectionAuth(connection);
        const result = await listFigmaPageLocaleStatuses({
          auth,
          projectId: query.projectId,
          fileKey: query.fileKey,
          pageIds: query.pageIds,
        });
        return c.json(result, 200);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .post("/jobs", figmaConnectionAuthMiddleware, validateCreateJobBody, async (c) => {
      if (!options.jobQueue) {
        return c.json({ error: "translation_job_queue_unavailable" }, 503);
      }

      const payload = c.req.valid("json");
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const auth = await resolveConnectionAuth(connection);
        const project = await getAccessibleFigmaProject(auth, payload.projectId);
        if (!project) {
          throw new Error("figma_project_not_found");
        }
        const sourceLocale = payload.sourceLocale?.trim() || project.sourceLocale?.trim() || "";
        const targetLocales = payload.targetLocales;

        if (payload.segments && payload.segments.length > 0) {
          const result = await startFigmaLocalization({
            auth,
            apiKeyId: connection.apiKeyId,
            projectId: payload.projectId,
            fileKey: payload.fileKey,
            pageId: payload.pageId,
            fileName: payload.fileName,
            pageName: payload.pageName,
            sourceLocale,
            targetLocales,
            segments: payload.segments,
            generate: payload.generate,
            jobQueue: options.jobQueue,
            fileStorageAdapter: options.fileStorageAdapter,
          });
          return c.json({ job: result }, 201);
        }

        const result = await generateFigmaLocaleJobs({
          auth,
          projectId: payload.projectId,
          fileKey: payload.fileKey,
          pageId: payload.pageId,
          sourceLocale,
          targetLocales,
          jobQueue: options.jobQueue,
        });
        return c.json({ job: result }, 201);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .get("/jobs/current", figmaConnectionAuthMiddleware, validateCurrentJobQuery, async (c) => {
      const query = c.req.valid("query");
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const auth = await resolveConnectionAuth(connection);
        const result = await getCurrentFigmaPageJob({
          auth,
          fileKey: query.fileKey,
          pageId: query.pageId,
          projectId: query.projectId,
        });
        return c.json(result, 200);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .get("/jobs/:jobId", figmaConnectionAuthMiddleware, validateJobIdParams, async (c) => {
      const { jobId } = c.req.valid("param");
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const auth = await resolveConnectionAuth(connection);
        const status = await getFigmaLocalizationStatus({
          auth,
          jobId,
        });
        return c.json({ job: status }, 200);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .post(
      "/jobs/:jobId/generate",
      figmaConnectionAuthMiddleware,
      validateJobIdParams,
      async (c) => {
        if (!options.jobQueue) {
          return c.json({ error: "translation_job_queue_unavailable" }, 503);
        }

        const { jobId } = c.req.valid("param");
        const connection = c.var.figmaConnection;
        await touchFigmaConnectionUsage(connection.id);

        try {
          const auth = await resolveConnectionAuth(connection);
          const result = await generateFigmaLocalization({
            auth,
            jobId,
            jobQueue: options.jobQueue,
          });
          return c.json({ job: { jobId: result.jobId, generated: true } }, 202);
        } catch (error) {
          return localizeErrorResponse(c, error);
        }
      },
    )
    .get("/translations", figmaConnectionAuthMiddleware, validatePullQuery, async (c) => {
      const query = c.req.valid("query");
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const auth = await resolveConnectionAuth(connection);
        const pullResult = await pullFigmaPageLocaleContent({
          auth,
          projectId: query.projectId,
          fileKey: query.fileKey,
          pageId: query.pageId,
          locale: query.locale,
        });
        if (pullResult.kind === "source") {
          return c.json({ sourcePage: pullResult.sourcePage }, 200);
        }
        return c.json({ translations: pullResult.translations }, 200);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .post("/keys/match", figmaConnectionAuthMiddleware, validateMatchKeysBody, async (c) => {
      const payload = c.req.valid("json");
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const auth = await resolveConnectionAuth(connection);
        const matches = await matchFigmaTextsToKeys({
          auth,
          projectId: payload.projectId,
          texts: payload.texts,
        });
        return c.json({ matches }, 200);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .get("/keys/search", figmaConnectionAuthMiddleware, validateSearchKeysQuery, async (c) => {
      const query = c.req.valid("query");
      const connection = c.var.figmaConnection;
      await touchFigmaConnectionUsage(connection.id);

      try {
        const auth = await resolveConnectionAuth(connection);
        const keys = await searchFigmaProjectKeys({
          auth,
          projectId: query.projectId,
          query: query.q,
        });
        return c.json({ keys }, 200);
      } catch (error) {
        return localizeErrorResponse(c, error);
      }
    })
    .post(
      "/keys/translations",
      figmaConnectionAuthMiddleware,
      validateKeyTranslationsBody,
      async (c) => {
        const payload = c.req.valid("json");
        const connection = c.var.figmaConnection;
        await touchFigmaConnectionUsage(connection.id);

        try {
          const auth = await resolveConnectionAuth(connection);
          const translations = await getFigmaKeyTranslations({
            auth,
            projectId: payload.projectId,
            locale: payload.locale,
            keyIds: payload.keyIds,
          });
          return c.json({ translations }, 200);
        } catch (error) {
          return localizeErrorResponse(c, error);
        }
      },
    )
    .post(
      "/visual-context",
      figmaConnectionAuthMiddleware,
      validateSyncVisualContextBody,
      async (c) => {
        const payload = c.req.valid("json");
        const connection = c.var.figmaConnection;
        await touchFigmaConnectionUsage(connection.id);

        try {
          const auth = await resolveConnectionAuth(connection);
          const visualContext = await syncFigmaFrameVisualContext({
            auth,
            projectId: payload.projectId,
            fileKey: payload.fileKey,
            nodeId: payload.nodeId,
            name: payload.name,
            figmaUrl: payload.figmaUrl,
            contentType: payload.contentType,
            imageBase64: payload.imageBase64,
            bindings: payload.bindings,
          });
          return c.json({ visualContext }, 201);
        } catch (error) {
          if (
            error instanceof GoSvcClientError &&
            error.status !== null &&
            FIGMA_VISUAL_CONTEXT_PASSTHROUGH_STATUS.has(error.status)
          ) {
            return c.json(
              { error: error.code, message: error.message },
              error.status as 400 | 404 | 413 | 415,
            );
          }
          return localizeErrorResponse(c, error);
        }
      },
    );
}
