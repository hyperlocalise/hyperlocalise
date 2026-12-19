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
import type { z } from "zod";

import type {
  JobTemplateApplyBody,
  JobTemplateChain,
  JobTemplateRecord,
  jobTemplateBodySchema,
  jobTemplateUpdateSchema,
} from "@/lib/projects/job-templates/job-template-types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type JobTemplateCreateBody = z.input<typeof jobTemplateBodySchema>;
export type JobTemplateUpdateBody = z.input<typeof jobTemplateUpdateSchema>;

/** What applying a job template made, or with `dryRun` would make. */
export type JobTemplateApplication = {
  template: { id: string; revision: number };
  chains: JobTemplateChain[];
  jobCount: number;
};

export type JobTemplateApplyOptions = GoSvcRequestOptions & {
  /** Only check and work out the chains; make nothing. */
  dryRun?: boolean;
  /** The same key and request returns the first apply's chains instead of making new ones. */
  idempotencyKey?: string;
};

/** Job templates on go-svc's `/v1/orgs/{slug}/job-templates`. */
export class GoSvcJobTemplateApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(
    organizationSlug: string,
    options: GoSvcRequestOptions & { includeArchived?: boolean } = {},
  ) {
    const { includeArchived, ...rest } = options;
    return this.request.json<{ jobTemplates: JobTemplateRecord[] }>(
      orgPath(organizationSlug, "job-templates"),
      { ...rest, query: includeArchived ? { includeArchived: "true" } : undefined },
    );
  }

  get(organizationSlug: string, templateId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ jobTemplate: JobTemplateRecord }>(
      orgPath(organizationSlug, "job-templates", templateId),
      options,
    );
  }

  create(organizationSlug: string, body: JobTemplateCreateBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ jobTemplate: JobTemplateRecord }>(
      orgPath(organizationSlug, "job-templates"),
      { method: "POST", body, ...options },
    );
  }

  update(
    organizationSlug: string,
    templateId: string,
    body: JobTemplateUpdateBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobTemplate: JobTemplateRecord }>(
      orgPath(organizationSlug, "job-templates", templateId),
      { method: "PATCH", body, ...options },
    );
  }

  archive(organizationSlug: string, templateId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ jobTemplate: JobTemplateRecord }>(
      orgPath(organizationSlug, "job-templates", templateId, "archive"),
      { method: "POST", ...options },
    );
  }

  restore(organizationSlug: string, templateId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ jobTemplate: JobTemplateRecord }>(
      orgPath(organizationSlug, "job-templates", templateId, "restore"),
      { method: "POST", ...options },
    );
  }

  /** Makes the template's chains of tasks in a project. */
  apply(
    organizationSlug: string,
    templateId: string,
    body: JobTemplateApplyBody,
    options: JobTemplateApplyOptions = {},
  ) {
    const { dryRun, idempotencyKey, ...rest } = options;
    return this.request.json<{ application: JobTemplateApplication }>(
      orgPath(organizationSlug, "job-templates", templateId, "apply"),
      {
        ...rest,
        method: "POST",
        body,
        query: dryRun ? { dryRun: "true" } : undefined,
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      },
    );
  }
}
