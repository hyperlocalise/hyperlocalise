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

import type { ApiAuthContext } from "@/api/auth/workos";
import { buildAccessibleJobsWhere } from "@/api/auth/team-access";
import { keyJobKeyCountSql } from "@/lib/projects/jobs/key-job";
import { db, schema } from "@/lib/database/client";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import { enrichJobsWithSourceFileDisplay } from "./enrich-jobs-with-source-file-names";

const jobWithProjectSelect = {
  id: schema.jobs.id,
  organizationId: schema.jobs.organizationId,
  projectId: schema.jobs.projectId,
  createdByUserId: schema.jobs.createdByUserId,
  ownerUserId: schema.jobs.ownerUserId,
  assigneeType: schema.jobs.assigneeType,
  kind: schema.jobs.kind,
  type: schema.translationJobDetails.type,
  status: schema.jobs.status,
  inputPayload: schema.jobs.inputPayload,
  outcomeKind: schema.translationJobDetails.outcomeKind,
  outcomePayload: schema.jobs.outcomePayload,
  lastError: schema.jobs.lastError,
  workflowRunId: schema.jobs.workflowRunId,
  interactionId: schema.jobs.interactionId,
  contextSnapshot: schema.jobs.contextSnapshot,
  reviewCriteria: schema.reviewJobDetails.criteria,
  reviewTargetLocale: schema.reviewJobDetails.targetLocale,
  reviewConfig: schema.reviewJobDetails.config,
  syncConnectorKind: schema.syncJobDetails.connectorKind,
  syncDirection: schema.syncJobDetails.direction,
  syncExternalIdentifiers: schema.syncJobDetails.externalIdentifiers,
  assetType: schema.assetManagementJobDetails.assetType,
  assetOperation: schema.assetManagementJobDetails.operation,
  assetConfig: schema.assetManagementJobDetails.config,
  externalProviderKind: schema.externalJobDetails.providerKind,
  externalJobId: schema.externalJobDetails.externalJobId,
  externalTaskId: schema.externalJobDetails.externalTaskId,
  externalStatus: schema.externalJobDetails.externalStatus,
  externalTitle: schema.externalJobDetails.title,
  externalDueDate: schema.externalJobDetails.dueDate,
  dueAt: schema.jobs.dueAt,
  externalTargetLocales: schema.externalJobDetails.targetLocales,
  externalAssignedUsers: schema.externalJobDetails.assignedUsers,
  externalUrl: schema.externalJobDetails.externalUrl,
  externalSyncState: schema.externalJobDetails.syncState,
  externalProviderPayload: schema.externalJobDetails.providerPayload,
  linkedJobId: schema.externalJobDetails.linkedJobId,
  afterJobId: schema.jobs.afterJobId,
  createdAt: schema.jobs.createdAt,
  updatedAt: schema.jobs.updatedAt,
  completedAt: schema.jobs.completedAt,
  keyCount: keyJobKeyCountSql,
  projectName: schema.projects.name,
};

class OrganizationJobQueryService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "projects.jobs");
  }

  async getById(auth: ApiAuthContext, jobId: string) {
    const [job] = await this.database
      .select(jobWithProjectSelect)
      .from(schema.jobs)
      .leftJoin(
        schema.translationJobDetails,
        eq(schema.translationJobDetails.jobId, schema.jobs.id),
      )
      .leftJoin(schema.reviewJobDetails, eq(schema.reviewJobDetails.jobId, schema.jobs.id))
      .leftJoin(schema.syncJobDetails, eq(schema.syncJobDetails.jobId, schema.jobs.id))
      .leftJoin(
        schema.assetManagementJobDetails,
        eq(schema.assetManagementJobDetails.jobId, schema.jobs.id),
      )
      .leftJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
      .leftJoin(
        schema.projects,
        and(
          eq(schema.projects.id, schema.jobs.projectId),
          eq(schema.projects.organizationId, schema.jobs.organizationId),
        ),
      )
      .where(and(await buildAccessibleJobsWhere(auth), eq(schema.jobs.id, jobId)))
      .limit(1);

    if (!job) {
      this.log.debug(
        { organizationId: auth.organization.localOrganizationId, jobId },
        "organization job not found",
      );
      return null;
    }

    const [enriched] = await enrichJobsWithSourceFileDisplay([job]);
    return enriched ?? job;
  }
}

const organizationJobQueryService = new OrganizationJobQueryService();

export const getOrganizationJobById = (auth: ApiAuthContext, jobId: string) =>
  organizationJobQueryService.getById(auth, jobId);
