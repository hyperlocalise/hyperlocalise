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
import { z } from "zod";

import {
  conflictResponse,
  notFoundResponse,
  serviceUnavailableResponse,
  unauthorizedResponse,
} from "@/api/response.schema";
import { verifyGoSvcServiceToken } from "@/lib/go-svc/go-svc-service-token";
import { createLogger } from "@/lib/log";
import { findUxAudit, setUxAuditWorkflowRunId } from "@/lib/ux-audit/store";
import type { UxAuditQueue } from "@/lib/workflow/types";
import { createUxAuditQueue } from "@/workflows/adapters";

const logger = createLogger("internal-ux-audits");

const auditIdSchema = z.string().uuid();

/** go-svc saves an audit, then calls this to start its workflow. */
export function createInternalUxAuditRoutes(options: { queue?: UxAuditQueue } = {}) {
  const queue = options.queue ?? createUxAuditQueue();

  return new Hono()
    .use("*", async (c, next) => {
      const auth = verifyGoSvcServiceToken(c.req.raw);
      if (!auth.ok) {
        return auth.reason === "misconfigured"
          ? serviceUnavailableResponse(c, "ux_audit_misconfigured")
          : unauthorizedResponse(c, "unauthorized", "missing server call token");
      }
      await next();
    })
    .post("/:auditId/start", async (c) => {
      const parsed = auditIdSchema.safeParse(c.req.param("auditId"));
      const audit = parsed.success ? await findUxAudit(parsed.data) : null;
      if (!audit) return notFoundResponse(c, "ux_audit_not_found");
      const auditId = audit.id;
      if (audit.workflowRunId) {
        return c.json({ auditId, workflowRunId: audit.workflowRunId });
      }
      if (audit.status !== "queued") {
        return conflictResponse(c, "ux_audit_not_queued", "This UX audit is no longer queued.");
      }
      try {
        const workflowRunId = (await queue.enqueue({ auditId })).ids[0] ?? null;
        if (workflowRunId) await setUxAuditWorkflowRunId(auditId, workflowRunId);
        return c.json({ auditId, workflowRunId }, 202);
      } catch (error) {
        // go-svc removes the audit when the start is refused.
        logger.error({ err: error, auditId }, "failed to start ux audit workflow");
        return serviceUnavailableResponse(c, "ux_audit_start_failed");
      }
    });
}
