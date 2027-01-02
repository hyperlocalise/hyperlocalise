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
import type { QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";
import type {
  CreateProjectBody,
  GoSvcRecord,
  GoSvcRequestOptions,
  ApprovedTranslationsOnSourceChange,
  ProjectDeliveryRequirement,
  ProjectSourceReview,
  LivePreviewSession,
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
import type {
  TranslationFileImportRecord,
  TranslationImportProtections,
  TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** How a file's text is split, its placeholder syntax, or its import filters. */
export type ProjectFileSettingsKind = "segmentation" | "placeholder" | "import";

/** The strings the last content sync, or the last upload, added or changed on one branch. */
export type ProjectSourceChanges = {
  /** These are all the strings the branch has, so nothing was updated. */
  firstImport: boolean;
  strings: number;
  newStrings: number;
  changedStrings: number;
  words: number;
  files: ProjectSourceChangesFile[];
  /** What is left to do on these strings, per target language. */
  locales: ProjectSourceChangesLocale[];
};

export type ProjectSourceChangesFile = {
  sourcePath: string;
  newStrings: number;
  changedStrings: number;
  words: number;
  /** The file versions that hold the changes; a key job takes them as `sourceVersionIds`. */
  versionIds: string[];
  /** The languages where an AI key job can draft some of these strings. */
  untranslatedLocales: string[];
};

export type ProjectSourceChangesLocale = {
  locale: string;
  /** What an AI key job can draft: strings with no text yet that are not locked. */
  untranslatedStrings: number;
  untranslatedWords: number;
  /** Strings whose translation was written for the text they had before. */
  outdatedStrings: number;
};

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
    return this.request.json<{
      project: ProjectRecord;
      /** Only for native projects, and missing from a go-svc released before these fields. */
      qaChecks?: Partial<QaCheckPolicy>;
      placeholderPatterns?: string[];
    }>(orgPath(organizationSlug, "projects", projectId), options);
  }

  update(
    organizationSlug: string,
    projectId: string,
    body: UpdateProjectBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      project: ProjectRecord;
      /** Open jobs that got the project's new due date. */
      movedJobCount?: number;
    }>(orgPath(organizationSlug, "projects", projectId), { method: "PATCH", body, ...options });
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

  /** Pins a project for the person, or unpins it. Also takes the ID of a connected TMS's project. */
  setPinned(
    organizationSlug: string,
    projectId: string,
    isPinned: boolean,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ pin: { projectId: string; isPinned: boolean } }>(
      orgPath(organizationSlug, "projects", projectId, "pin"),
      { method: "PUT", body: { isPinned }, ...options },
    );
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
      deliveryRequirement?: ProjectDeliveryRequirement;
      sourceTextEditable?: boolean;
      sourceReviewRequired?: boolean;
      /** Sets the fields given; turning confirmation off also turns locking off. */
      pretranslation?: Partial<PretranslationPolicy>;
      aiDisabled?: boolean;
      /** Replaces the list. */
      livePreviewUrls?: string[];
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ contentEditorBehavior: ProjectContentEditorBehavior }>(
      orgPath(organizationSlug, "projects", projectId, "content-editor-behavior"),
      { method: "PATCH", body, ...options },
    );
  }

  /** Starts or renews a live preview on a website that the project's settings list. */
  createLivePreviewSession(
    organizationSlug: string,
    projectId: string,
    origin: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ livePreviewSession: LivePreviewSession }>(
      orgPath(organizationSlug, "projects", projectId, "live-preview", "sessions"),
      { method: "POST", body: { origin }, ...options },
    );
  }

  /** How many strings of a branch wait for their source text to be approved. */
  sourceReview(
    organizationSlug: string,
    projectId: string,
    branch?: string | null,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ sourceReview: ProjectSourceReview }>(
      orgPath(organizationSlug, "projects", projectId, "source-review"),
      { ...options, query: { branch: branch || undefined } },
    );
  }

  /** Records a source file uploaded with `storedFile.startUpload`, as a new version. */
  uploadFile(
    organizationSlug: string,
    projectId: string,
    body: {
      uploadId: string;
      sourcePath: string;
      branch?: string | null;
      keepApproved?: boolean;
      /** Delete the keys the file no longer has, instead of hiding them. */
      deleteMissingKeys?: boolean;
      workflowRunId?: string | null;
      uploadSurface?: "files_page";
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      sourcePath: string;
      fileId: string;
      file: { id: string; sourceFileVersionId: string; filename: string };
    }>(orgPath(organizationSlug, "projects", projectId, "files"), {
      method: "POST",
      body,
      ...options,
    });
  }

  /**
   * Queues the import of a translated file, uploaded with `storedFile.startUpload` or, from
   * server code, sent in the request.
   */
  importTranslations(
    organizationSlug: string,
    projectId: string,
    body: ({ uploadId: string } | { contentBase64: string; filename: string }) & {
      sourcePath: string;
      locale: string;
      status?: TranslationImportStatus;
      branch?: string | null;
      uploadSurface?: "files_page_translation_import";
    } & Partial<TranslationImportProtections>,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ import: { id: string } }>(
      orgPath(organizationSlug, "projects", projectId, "files", "translations", "import"),
      { method: "POST", body, ...options },
    );
  }

  /** Queues AI translation of a file's newest version into the given languages. */
  translateFile(
    organizationSlug: string,
    projectId: string,
    body: { sourcePath: string; locales: string[]; branch?: string; forceEmpty?: boolean },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "files", "translate"),
      { method: "POST", body, ...options },
    );
  }

  fileSettings(
    organizationSlug: string,
    projectId: string,
    query: { sourcePath: string; kind: ProjectFileSettingsKind },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ settings: unknown }>(
      orgPath(organizationSlug, "projects", projectId, "files", "settings"),
      { query, ...options },
    );
  }

  /** The visible sheets of an `.xlsx` file, which its import filters can leave out. */
  async fileSheets(
    organizationSlug: string,
    projectId: string,
    { sourcePath, branch }: { sourcePath: string; branch?: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    const { sheets } = await this.request.json<{ sheets: string[] }>(
      orgPath(organizationSlug, "projects", projectId, "files", "sheets"),
      { query: { sourcePath, branch: branch?.trim() || undefined }, ...options },
    );
    return sheets;
  }

  updateFileSettings(
    organizationSlug: string,
    projectId: string,
    body: { sourcePath: string; kind: ProjectFileSettingsKind; settings: unknown },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "files", "settings"),
      { method: "POST", body, ...options },
    );
  }

  /** Sends one language of a file as the source of another project, on its default branch. */
  useTranslationAsSource(
    organizationSlug: string,
    projectId: string,
    body: {
      sourcePath: string;
      locale: string;
      destinationProjectId: string;
      replaceVersionId?: string;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "files", "use-translation-as-source"),
      { method: "POST", body, ...options },
    );
  }

  /** Where one translation import stands. */
  translationImport(
    organizationSlug: string,
    projectId: string,
    importId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ import: TranslationFileImportRecord }>(
      orgPath(organizationSlug, "projects", projectId, "files", "translations", "import", importId),
      options,
    );
  }

  /** Imports a Content Editor bilingual export uploaded with `storedFile.startUpload`. */
  importBilingual<TResult>(
    organizationSlug: string,
    projectId: string,
    body: {
      uploadId: string;
      sourcePath: string;
      locale: string;
      status?: TranslationImportStatus;
      branch?: string | null;
    } & Partial<TranslationImportProtections>,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ import: TResult }>(
      orgPath(organizationSlug, "projects", projectId, "files", "bilingual", "import"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * The files without `localeReadiness`: the app doesn't show it, and counting it reads every
   * translation of the listed files. Progress comes from `fileProgress`.
   */
  files(
    organizationSlug: string,
    projectId: string,
    query: ProjectFilesQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ files: ProjectFileRecord[] }>(
      orgPath(organizationSlug, "projects", projectId, "files"),
      { query: { ...query, readiness: false }, ...options },
    );
  }

  /**
   * Hides a native file from the content editor's files panel for everyone on the project, or
   * brings it back. Managers and above only.
   */
  setFileHidden(
    organizationSlug: string,
    projectId: string,
    body: { sourcePath: string; isHidden: boolean; branch?: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      file: { sourcePath: string; branch: string; isFileHidden: boolean };
    }>(orgPath(organizationSlug, "projects", projectId, "files", "hidden"), {
      method: "PUT",
      body: { ...body, branch: body.branch?.trim() || undefined },
      ...options,
    });
  }

  /**
   * Per-file progress on one branch, the default branch when `branch` is omitted. It is for one
   * locale, or for all target locales added up when `locale` is null.
   */
  fileProgress(
    organizationSlug: string,
    projectId: string,
    locale: string | null,
    { branch, ...options }: GoSvcRequestOptions & { branch?: string | null } = {},
  ) {
    return this.request.json<{ files: ProjectFileProgressRecord[] }>(
      orgPath(organizationSlug, "projects", projectId, "file-progress"),
      { query: { locale: locale ?? undefined, branch: branch?.trim() || undefined }, ...options },
    );
  }

  /** Strings the last content sync or upload added or changed on one branch. Native only. */
  sourceChanges(
    organizationSlug: string,
    projectId: string,
    { branch, ...options }: GoSvcRequestOptions & { branch?: string | null } = {},
  ) {
    return this.request.json<{ sourceChanges: ProjectSourceChanges }>(
      orgPath(organizationSlug, "projects", projectId, "source-changes"),
      { query: { branch: branch?.trim() || undefined }, ...options },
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
