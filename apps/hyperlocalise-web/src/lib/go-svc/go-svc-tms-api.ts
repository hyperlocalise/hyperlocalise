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
import type { ProjectFileContentEditorPaginationInput } from "@/lib/projects/content-editor/project-file-content-editor-pagination";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type GoSvcTmsJobsQuery = {
  mine?: boolean;
  recent?: boolean;
};

export type GoSvcTmsCreateJobsBody = {
  title: string;
  targetLocales: string[];
  fileIds: string[];
  assigneeExternalUserIds?: string[];
  kind?: "translation" | "proofread" | "review";
  description?: string;
};

export type GoSvcTmsUpdateJobBody = {
  title?: string;
  description?: string | null;
  assigneeExternalUserIds?: string[];
  /** ISO 8601 date and time. */
  dueDate?: string;
};

export type GoSvcTmsGlossariesQuery = {
  /** Required for every TMS but Crowdin, which also pages, orders and filters. */
  externalProjectId?: string;
  limit?: number;
  offset?: number;
  orderBy?: string;
  filter?: string;
};

export type SaveTmsTranslationsRequest = {
  organizationId: string;
  providerKind: "smartling";
  credentialId: string;
  externalProjectId: string;
  externalFileId: string;
  targetLocale: string;
  translations: Array<{ externalStringId: string; text: string }>;
};

/** What the content editor can do with the strings of a connected TMS project. */
export type TmsStringAction =
  | "list"
  | "list-project"
  | "file"
  | "labels"
  | "translation"
  | "save-translation"
  | "comments"
  | "add-comment"
  | "resolve-comment"
  | "set-hidden";

export type TmsStringActionRequest = {
  organizationId: string;
  providerKind: string;
  credentialId: string;
  actorUserId?: string;
  externalProjectId: string;
  targetLocale?: string;
  externalStringId?: string;
  externalStringIds?: string[];
  externalResourceId?: string;
  resourceType?: "file" | "key";
  sourcePath?: string;
  text?: string;
  /** The translation the person saw. `save-translation` is refused if the TMS has another now. */
  baseText?: string;
  commentType?: "comment" | "issue";
  issueType?: string;
  externalCommentId?: string;
  isHidden?: boolean;
  /** Asks `file` for what the file holds. */
  includeContent?: boolean;
  /** Narrows `list-project` to some files. */
  sourcePaths?: readonly string[];
  /** Required by `list` and `list-project`. */
  list?: ProjectFileContentEditorPaginationInput;
};

/** What the server does with one TMS job. */
export type TmsJobAction = "detail" | "files" | "content" | "save" | "review" | "comment";

export type TmsJobTranslation = {
  externalStringId: string;
  /** Smartling saves by file. */
  fileId?: string;
  locale: string;
  text: string;
};

/** A problem an agent found in a translation. */
export type TmsJobFinding = {
  findingId: string;
  externalStringId: string;
  locale?: string;
  severity: "error" | "warning" | "info";
  text: string;
};

/** `skipped` when the TMS already has a comment on the finding. */
export type TmsJobFindingResult = {
  findingId: string;
  status: "posted" | "skipped" | "failed";
  externalCommentId: string | null;
  message: string | null;
};

export type TmsJobActionRequest = {
  organizationId: string;
  actorUserId?: string;
  /** `ext:{provider}:{project}:{job}` */
  jobId: string;
  /** Required by `save`. */
  translations?: TmsJobTranslation[];
  /** Required by `comment`. */
  findings?: TmsJobFinding[];
};

/** Where to look a source text up in a TMS. */
export type TmsMatchSearch = "glossary" | "memory";

export type TmsMatchSearchRequest = {
  organizationId: string;
  providerKind: string;
  credentialId: string;
  actorUserId?: string;
  /** Only a Crowdin glossary search can go without. */
  externalProjectId?: string;
  expressions: string[];
  /** The TMS's own language ids. */
  sourceLanguage: string;
  targetLanguage: string;
  externalMemoryId?: string;
  externalJobId?: string;
  checkTranslatable?: boolean;
  /** Required by `memory`, up to 50. */
  limit?: number;
};

export type TmsGlossaryMatchTerm = {
  id: string;
  language: string;
  text: string;
  description: string | null;
  status: string | null;
  type: string | null;
  partOfSpeech: string | null;
  gender: string | null;
};

export type TmsGlossaryMatch = {
  externalGlossaryId: string;
  glossaryName: string;
  externalConceptId: string | null;
  subject: string | null;
  definition: string | null;
  translatable: boolean;
  forbidden: boolean;
  caseSensitive: boolean;
  sourceTerms: TmsGlossaryMatchTerm[];
  targetTerms: TmsGlossaryMatchTerm[];
};

export type TmsMemoryMatch = {
  externalMemoryId: string;
  memoryName: string;
  externalSegmentId: string;
  sourceText: string;
  targetText: string;
  /** From 0 to 100. */
  matchScore: number | null;
};

export class GoSvcTmsApi {
  constructor(private readonly request: GoSvcRequest) {}

  listProjects<T>(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ projects: T[] }>(
      orgPath(organizationSlug, "tms", "projects"),
      options,
    );
  }

  /** How far a project is translated, keyed by language. */
  getLocaleReadiness(
    organizationSlug: string,
    projectId: string,
    languageId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ localeReadiness: Record<string, unknown> }>(
      orgPath(organizationSlug, "projects", projectId, "locale-readiness"),
      { query: { languageId }, ...options },
    );
  }

  listJobs<T>(
    organizationSlug: string,
    query: GoSvcTmsJobsQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobs: T[] }>(orgPath(organizationSlug, "tms", "jobs"), {
      query: tmsBoolQuery(query),
      ...options,
    });
  }

  listProjectJobs<T>(
    organizationSlug: string,
    projectId: string,
    query: GoSvcTmsJobsQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobs: T[] }>(
      orgPath(organizationSlug, "projects", projectId, "jobs"),
      { query: tmsBoolQuery(query), ...options },
    );
  }

  createProjectJobs<T>(
    organizationSlug: string,
    projectId: string,
    body: GoSvcTmsCreateJobsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ jobs: T[] }>(
      orgPath(organizationSlug, "projects", projectId, "jobs"),
      { method: "POST", body, ...options },
    );
  }

  getJob<T>(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ job: T }>(orgPath(organizationSlug, "jobs", jobId), options);
  }

  updateJob<T>(
    organizationSlug: string,
    jobId: string,
    body: GoSvcTmsUpdateJobBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T }>(orgPath(organizationSlug, "jobs", jobId), {
      method: "PATCH",
      body,
      ...options,
    });
  }

  updateJobDescription<T>(
    organizationSlug: string,
    jobId: string,
    description: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ job: T }>(orgPath(organizationSlug, "jobs", jobId, "description"), {
      method: "PATCH",
      body: { description },
      ...options,
    });
  }

  deleteJob(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "jobs", jobId), {
      method: "DELETE",
      ...options,
    });
  }

  listJobFiles<T>(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ files: T[] }>(
      orgPath(organizationSlug, "jobs", jobId, "files"),
      options,
    );
  }

  listJobComments<T>(organizationSlug: string, jobId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ comments: T[] }>(
      orgPath(organizationSlug, "jobs", jobId, "comments"),
      options,
    );
  }

  listProjectMembers<T>(
    organizationSlug: string,
    projectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ members: T[] }>(
      orgPath(organizationSlug, "projects", projectId, "members"),
      options,
    );
  }

  /** The connected TMS's glossaries, read in place. */
  listGlossaries<T>(
    organizationSlug: string,
    query: GoSvcTmsGlossariesQuery,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      glossaries: T[];
      pagination: { offset: number; limit: number; hasMore: boolean };
    }>(orgPath(organizationSlug, "tms", "live-glossaries"), { query, ...options });
  }

  /** The translation memories one TMS project uses, read in place. */
  listTranslationMemories<T>(
    organizationSlug: string,
    externalProjectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ translationMemories: T[] }>(
      orgPath(organizationSlug, "tms", "live-translation-memories"),
      { query: { externalProjectId }, ...options },
    );
  }

  /**
   * Saves translations of one file and locale to the TMS. Server only: it needs the service token,
   * and the caller checks access. Strings the TMS did not take come back in `failures`.
   */
  /** Server only: it needs the service token, and the caller checks access. */
  runJobAction<T>(
    action: TmsJobAction,
    body: TmsJobActionRequest,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<T>(`/internal/tms/jobs/${action}`, {
      method: "POST",
      body,
      ...options,
    });
  }

  /** Server only: it needs the service token, and the caller checks access. */
  searchMatches<T>(
    search: TmsMatchSearch,
    body: TmsMatchSearchRequest,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ matches: T[] }>(`/internal/tms/matches/${search}`, {
      method: "POST",
      body,
      ...options,
    });
  }

  /** Server only: it needs the service token, and the caller checks access. */
  runStringAction<T>(
    action: TmsStringAction,
    body: TmsStringActionRequest,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<T>(`/internal/tms/strings/${action}`, {
      method: "POST",
      body,
      ...options,
    });
  }
}

function tmsBoolQuery(query: GoSvcTmsJobsQuery) {
  return {
    ...(query.mine !== undefined ? { mine: query.mine ? "true" : "false" } : {}),
    ...(query.recent !== undefined ? { recent: query.recent ? "true" : "false" } : {}),
  };
}
