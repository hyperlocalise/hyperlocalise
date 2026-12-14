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
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";
import type {
  CreateProjectBody,
  GoSvcRequestOptions,
  ApprovedTranslationsOnSourceChange,
  ProjectContentEditorBehavior,
  ProjectContentEditorBehaviorPreview,
  ProjectFileRecord,
  ProjectFilesQuery,
  ProjectLocaleProgressRow,
  ProjectRecord,
  UpdateProjectBody,
  WorkspaceFileRecord,
  WorkspaceFilesQuery,
} from "./go-svc-client.types";
import type { ProjectFileProgressRecord } from "@/api/routes/project/project.schema";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export class GoSvcProjectApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ projects: ProjectRecord[] }>(
      orgPath(organizationSlug, "projects"),
      options,
    );
  }

  create(organizationSlug: string, body: CreateProjectBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ project: ProjectRecord }>(orgPath(organizationSlug, "projects"), {
      method: "POST",
      body,
      ...options,
    });
  }

  get(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ project: ProjectRecord }>(
      orgPath(organizationSlug, "projects", projectId),
      options,
    );
  }

  update(
    organizationSlug: string,
    projectId: string,
    body: UpdateProjectBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ project: ProjectRecord }>(
      orgPath(organizationSlug, "projects", projectId),
      { method: "PATCH", body, ...options },
    );
  }

  /** Hard-deletes a project. `confirmName` must match the project name (trimmed). */
  delete(
    organizationSlug: string,
    projectId: string,
    confirmName: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(orgPath(organizationSlug, "projects", projectId), {
      method: "DELETE",
      body: { confirmName },
      ...options,
    });
  }

  /** Progress per target locale on one branch; the default branch when `branch` is omitted. */
  localeProgress(
    organizationSlug: string,
    projectId: string,
    { branch, ...options }: GoSvcRequestOptions & { branch?: string | null } = {},
  ) {
    return this.request.json<{ locales: ProjectLocaleProgressRow[] }>(
      orgPath(organizationSlug, "projects", projectId, "locale-progress"),
      { query: { branch: branch?.trim() || undefined }, ...options },
    );
  }

  openJobCount(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ openJobCount: number }>(
      orgPath(organizationSlug, "projects", projectId, "open-job-count"),
      options,
    );
  }

  contentEditorBehavior(
    organizationSlug: string,
    projectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ contentEditorBehavior: ProjectContentEditorBehavior }>(
      orgPath(organizationSlug, "projects", projectId, "content-editor-behavior"),
      options,
    );
  }

  previewContentEditorBehavior(
    organizationSlug: string,
    projectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ preview: ProjectContentEditorBehaviorPreview }>(
      orgPath(organizationSlug, "projects", projectId, "content-editor-behavior", "preview"),
      options,
    );
  }

  updateContentEditorBehavior(
    organizationSlug: string,
    projectId: string,
    body: {
      automaticallyGroupIdenticalStrings?: boolean;
      approvedTranslationsOnSourceChange?: ApprovedTranslationsOnSourceChange;
      sourceTextEditable?: boolean;
      /** Sets the fields given; turning confirmation off also turns locking off. */
      pretranslation?: Partial<PretranslationPolicy>;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ contentEditorBehavior: ProjectContentEditorBehavior }>(
      orgPath(organizationSlug, "projects", projectId, "content-editor-behavior"),
      { method: "PATCH", body, ...options },
    );
  }

  files(
    organizationSlug: string,
    projectId: string,
    query: ProjectFilesQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ files: ProjectFileRecord[] }>(
      orgPath(organizationSlug, "projects", projectId, "files"),
      { query, ...options },
    );
  }

  /** Per-file progress for one locale on one branch; the default branch when `branch` is omitted. */
  fileProgress(
    organizationSlug: string,
    projectId: string,
    locale: string,
    { branch, ...options }: GoSvcRequestOptions & { branch?: string | null } = {},
  ) {
    return this.request.json<{ files: ProjectFileProgressRecord[] }>(
      orgPath(organizationSlug, "projects", projectId, "file-progress"),
      { query: { locale, branch: branch?.trim() || undefined }, ...options },
    );
  }

  workspaceFiles(
    organizationSlug: string,
    query: WorkspaceFilesQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ files: WorkspaceFileRecord[] }>(
      orgPath(organizationSlug, "workspace-files"),
      { query, ...options },
    );
  }
}
