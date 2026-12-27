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

import { createRequestBodyLimitMiddleware } from "@/api/middleware/request-body-limit";
import { maxProjectFileUploadBytes } from "@/api/routes/project/project.schema";
import { verifyGoSvcServiceToken } from "@/lib/go-svc/go-svc-service-token";
import { runIrisAutomationAction } from "@/lib/automations/iris-automation-actions";
import { runGoSvcCdnDestinationAction } from "@/lib/ota/go-svc-cdn-destination-actions";
import { publicOrigin } from "@/lib/projects/content-sync/manage-syncs";
import { runGoSvcAiEngineAction } from "@/lib/providers/go-svc-ai-engine-actions";
import {
  runIrisProjectAction,
  type IrisProjectActionDeps,
} from "@/lib/projects/iris-project-actions";
import { runGoSvcJobAction, type GoSvcJobActionDeps } from "@/lib/projects/jobs/go-svc-job-actions";
import { runGoSvcSettingsAction } from "@/lib/settings/go-svc-settings-actions";
import { serviceUnavailableResponse, unauthorizedResponse } from "@/api/response.schema";

import { createIrisAutomationAssistantRoutes } from "./iris-automation-assistant.route";
import { createIrisReleasesRoutes } from "./iris-releases.route";

/** Room for base64-encoded project file bytes plus JSON metadata (matches go-svc). */
const irisProjectActionBodyLimit = Math.ceil(maxProjectFileUploadBytes * (4 / 3)) + 64 * 1024;

export function createIrisProjectActionRoutes(
  deps: GoSvcJobActionDeps & Omit<IrisProjectActionDeps, "origin">,
) {
  return (
    new Hono()
      .use("*", async (c, next) => {
        const auth = verifyGoSvcServiceToken(c.req.raw);
        if (!auth.ok) {
          if (auth.reason === "misconfigured") {
            return serviceUnavailableResponse(c, "project_workflow_unconfigured");
          }
          return unauthorizedResponse(c, "unauthorized", "missing server call token");
        }
        await next();
      })
      .route("/automation-assistant", createIrisAutomationAssistantRoutes())
      .route("/orgs/:organizationSlug/projects", createIrisReleasesRoutes())
      .post(
        "/project-action",
        createRequestBodyLimitMiddleware({
          maxSize: irisProjectActionBodyLimit,
          onError: (c) =>
            c.json({ error: "file_upload_too_large", message: "File upload is too large" }, 413),
        }),
        async (c) => {
          const body = (await c.req.json().catch(() => null)) as {
            action?: string;
            payload?: Record<string, unknown>;
          } | null;
          if (!body?.action || !body.payload) {
            return c.json(
              { error: "invalid_request_body", message: "Invalid project action" },
              400,
            );
          }
          const result = await runIrisProjectAction(body.action, body.payload, {
            ...deps,
            origin: publicOrigin(c.req.url),
          });
          return c.json(result.body, result.status as 200);
        },
      )
      // The parts of go-svc's job routes that need this app's queues (go-svc-job-actions.ts).
      .post("/job-action", async (c) => {
        const body = (await c.req.json().catch(() => null)) as {
          action?: string;
          payload?: Record<string, unknown>;
        } | null;
        if (!body?.action || !body.payload) {
          return c.json({ error: "invalid_request_body", message: "Invalid job action" }, 400);
        }
        const result = await runGoSvcJobAction(body.action, body.payload, deps);
        return c.json(result.body, result.status as 200);
      })
      .post("/automation-action", async (c) => {
        const body = (await c.req.json().catch(() => null)) as {
          action?: string;
          payload?: Record<string, unknown>;
        } | null;
        if (!body?.action || !body.payload) {
          return c.json(
            { error: "invalid_request_body", message: "Invalid automation action" },
            400,
          );
        }
        const result = await runIrisAutomationAction(body.action, body.payload);
        return c.json(result.body, result.status as 200);
      })
      // CDN destination writes from go-svc's settings routes: this app holds the credential key.
      .post("/cdn-destination-action", async (c) => {
        const body = (await c.req.json().catch(() => null)) as {
          action?: string;
          payload?: Record<string, unknown>;
        } | null;
        if (!body?.action || !body.payload) {
          return c.json(
            { error: "invalid_request_body", message: "Invalid CDN destination action" },
            400,
          );
        }
        const result = await runGoSvcCdnDestinationAction(body.action, body.payload);
        return c.json(result.body, result.status as 200);
      })
      // AI engine settings from go-svc's settings routes, for the same reason.
      .post("/ai-engine-action", async (c) => {
        const body = (await c.req.json().catch(() => null)) as {
          action?: string;
          payload?: Record<string, unknown>;
        } | null;
        if (!body?.action || !body.payload) {
          return c.json(
            { error: "invalid_request_body", message: "Invalid AI engine action" },
            400,
          );
        }
        const result = await runGoSvcAiEngineAction(body.action, body.payload);
        return c.json(result.body, result.status as 200);
      })
      // Webhook tests and Slack channels, which need this app's keys.
      .post("/settings-action", async (c) => {
        const body = (await c.req.json().catch(() => null)) as {
          action?: string;
          payload?: Record<string, unknown>;
        } | null;
        if (!body?.action || !body.payload) {
          return c.json({ error: "invalid_request_body", message: "Invalid settings action" }, 400);
        }
        const result = await runGoSvcSettingsAction(body.action, body.payload);
        return c.json(result.body, result.status as 200);
      })
  );
}
