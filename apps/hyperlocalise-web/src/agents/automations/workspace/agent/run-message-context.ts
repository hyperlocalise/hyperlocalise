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
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { createLogger } from "@/lib/log";
import { fromThrowableAsync, isErr } from "@/lib/primitives/result/results";
import { SITE_URL } from "@/lib/seo/site-url";

import type { WorkspaceOrchestratorSession } from "./context";
import type { RunMessageContext } from "./summary-message";

const logger = createLogger("workspace-automation-message");

export function publicAppOrigin(): string {
  return (env.HYPERLOCALISE_PUBLIC_APP_URL ?? SITE_URL).replace(/\/$/, "");
}

async function readContext(session: WorkspaceOrchestratorSession): Promise<RunMessageContext> {
  const { organizationId, automation, stepResults } = session;
  const sourceFileId = stepResults.create_native_tms_job?.sourceFileId;
  const [[organization], [project], [file]] = await Promise.all([
    db
      .select({ name: schema.organizations.name, slug: schema.organizations.slug })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, organizationId))
      .limit(1),
    automation.projectId
      ? db
          .select({ name: schema.projects.name })
          .from(schema.projects)
          .where(
            and(
              eq(schema.projects.id, automation.projectId),
              eq(schema.projects.organizationId, organizationId),
            ),
          )
          .limit(1)
      : [],
    typeof sourceFileId === "string"
      ? db
          .select({ filename: schema.storedFiles.filename })
          .from(schema.storedFiles)
          .where(
            and(
              eq(schema.storedFiles.id, sourceFileId),
              eq(schema.storedFiles.organizationId, organizationId),
            ),
          )
          .limit(1)
      : [],
  ]);
  const path = organization?.slug
    ? `/org/${encodeURIComponent(organization.slug)}/automations/${encodeURIComponent(automation.id)}`
    : null;
  return {
    workspaceName: organization?.name ?? "Hyperlocalise",
    automationUrl: path && `${publicAppOrigin()}${path}`,
    projectName: project?.name ?? null,
    sourceFilename: file?.filename ?? null,
  };
}

/** The names and the link for a message about a run. The message goes out without them if need be. */
export async function loadRunMessageContext(
  session: WorkspaceOrchestratorSession,
): Promise<RunMessageContext | null> {
  const context = await fromThrowableAsync(readContext(session));
  if (!isErr(context)) return context.value;
  logger.warn({ runId: session.run.id }, "names for an automation message not loaded");
  return null;
}
