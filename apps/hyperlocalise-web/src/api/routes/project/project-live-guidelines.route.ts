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
import { Hono, type Context } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { isInVendorTeam } from "@/api/auth/vendor-access";
import type { AuthVariables } from "@/api/auth/workos";
import { forbiddenResponse, notFoundResponse } from "@/api/response.schema";
import { resolveWorkspaceKnowledgeFlag } from "@/lib/flags/workspace-flags";
import {
  getProjectGuidelineDocument,
  listProjectGuidelineDocuments,
} from "@/lib/knowledge-memory/live-project-guidelines";

import {
  getOwnedProject,
  projectNotFoundResponse,
  providerProjectUnavailableResponse,
  resolveProjectResourceTarget,
} from "./project.shared";
import { projectIdParamsSchema } from "./project.schema";

const documentParamsSchema = projectIdParamsSchema.extend({ documentId: z.uuid() });

const validateProjectParams = validator("param", (value, c) => {
  const parsed = projectIdParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : projectNotFoundResponse(c);
});

function documentNotFoundResponse(c: Context) {
  return notFoundResponse(c, "guideline_document_not_found", "Guideline document not found");
}

const validateDocumentParams = validator("param", (value, c) => {
  const parsed = documentParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : documentNotFoundResponse(c);
});

/** A response that refuses the request, or null when the person may read the project's guidelines. */
async function refuseGuidelineRead(c: Context<{ Variables: AuthVariables }>, projectId: string) {
  const auth = c.var.auth;
  const target = await resolveProjectResourceTarget(auth, projectId);
  // Native projects read theirs from go-svc. Vendors may not read guidelines at all.
  if (target.kind === "native" || isInVendorTeam(auth)) {
    return projectNotFoundResponse(c);
  }
  if (target.kind === "provider_unavailable") {
    return providerProjectUnavailableResponse(c, target);
  }
  if (!(await getOwnedProject(auth, projectId))) {
    return projectNotFoundResponse(c);
  }
  const enabled = await resolveWorkspaceKnowledgeFlag({
    organizationId: auth.organization.localOrganizationId,
  });
  if (!enabled) {
    return forbiddenResponse(
      c,
      "feature_unavailable",
      "Guidelines are not enabled for this organization",
    );
  }
  return null;
}

/**
 * The guidelines a person reads in the editor of a project that lives in another TMS. The
 * guideline library in go-svc is open only to the people who manage it, and go-svc's editor
 * guidance needs a project row, which these projects may not have.
 */
export function createProjectLiveGuidelineRoutes() {
  return new Hono<{ Variables: AuthVariables }>()
    .get("/", validateProjectParams, async (c) => {
      const { projectId } = c.req.valid("param");
      const refused = await refuseGuidelineRead(c, projectId);
      if (refused) {
        return refused;
      }
      const guidelineDocuments = await listProjectGuidelineDocuments({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId,
      });
      return c.json({ guidelineDocuments }, 200);
    })
    .get("/:documentId", validateDocumentParams, async (c) => {
      const { projectId, documentId } = c.req.valid("param");
      const refused = await refuseGuidelineRead(c, projectId);
      if (refused) {
        return refused;
      }
      const guidelineDocument = await getProjectGuidelineDocument({
        organizationId: c.var.auth.organization.localOrganizationId,
        projectId,
        documentId,
      });
      return guidelineDocument ? c.json({ guidelineDocument }, 200) : documentNotFoundResponse(c);
    });
}
