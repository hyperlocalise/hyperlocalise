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
import type {
  CreateGlossaryProposalBody,
  GlossaryConcept,
  GlossaryConceptPageQuery,
  GlossaryConceptSnapshot,
  GlossaryDetailResponse,
  GlossaryExportQuery,
  GlossaryHistoryActor,
  GlossaryHistoryFilters,
  GlossaryIgnoredTerm,
  GlossaryImportColumnTarget,
  GlossaryImportInspection,
  GlossaryImportMode,
  GlossaryInterchangeReport,
  GlossaryInterchangeRunsResponse,
  GlossaryUploadSession,
  GlossaryProject,
  GlossaryProposal,
  GlossaryProposalSource,
  GlossaryRecord,
  GlossarySaveProjectsBody,
  GlossarySort,
  GlossaryTerm,
  GlossaryTermCandidatesQuery,
  GlossaryTermCandidatesResponse,
  GlossaryTermPageQuery,
  GoSvcPageQuery,
  GoSvcRecord,
  GoSvcRequestOptions,
  GlossaryUpdateBody,
  ReviewGlossaryProposalsBody,
  TmsGlossariesResponse,
} from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

type GlossaryImportStart = { reportId: string; operation: "import"; status: string };

export class GoSvcGlossaryApi {
  readonly projects: GoSvcGlossaryProjectsApi;
  readonly concepts: GoSvcGlossaryConceptsApi;
  readonly terms: GoSvcGlossaryTermsApi;
  readonly proposals: GoSvcGlossaryProposalsApi;
  readonly termCandidates: GoSvcGlossaryTermCandidatesApi;

  constructor(private readonly request: GoSvcRequest) {
    this.projects = new GoSvcGlossaryProjectsApi(request);
    this.concepts = new GoSvcGlossaryConceptsApi(request);
    this.terms = new GoSvcGlossaryTermsApi(request);
    this.proposals = new GoSvcGlossaryProposalsApi(request);
    this.termCandidates = new GoSvcGlossaryTermCandidatesApi(request);
  }

  /**
   * Stores a picture for a concept. The concept takes it when it is saved with the picture's id as
   * its `figure`.
   */
  async uploadPicture(
    organizationSlug: string,
    glossaryId: string,
    picture: File,
    options: GoSvcRequestOptions = {},
  ) {
    const form = new FormData();
    form.set("file", picture, picture.name || "picture.png");
    const { file } = await this.request.json<{ file: { id: string; url: string } }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "pictures"),
      { method: "POST", body: form, ...options },
    );
    return file;
  }

  list(
    organizationSlug: string,
    query: GoSvcPageQuery & {
      search?: string;
      source?: "native" | "external_tms";
      projectId?: string;
      locale?: string;
      sort?: GlossarySort;
    } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      glossaries: GlossaryRecord[];
      total: number;
      unfilteredTotal?: number;
    }>(orgPath(organizationSlug, "glossaries"), { query, ...options });
  }

  create(
    organizationSlug: string,
    body: {
      name: string;
      description?: string;
      sourceLocale: string;
      controlLevel?: "org" | "team";
      teamId?: string;
      projectIds?: string[];
      projectId?: string;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ glossary: GlossaryRecord }>(
      orgPath(organizationSlug, "glossaries"),
      { method: "POST", body, ...options },
    );
  }

  get(organizationSlug: string, glossaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<GlossaryDetailResponse>(
      orgPath(organizationSlug, "glossaries", glossaryId),
      options,
    );
  }

  update(
    organizationSlug: string,
    glossaryId: string,
    body: GlossaryUpdateBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryDetailResponse>(
      orgPath(organizationSlug, "glossaries", glossaryId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(organizationSlug: string, glossaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "glossaries", glossaryId), {
      method: "DELETE",
      ...options,
    });
  }

  export(
    organizationSlug: string,
    glossaryId: string,
    query: GlossaryExportQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download(orgPath(organizationSlug, "glossaries", glossaryId, "export"), {
      query,
      ...options,
    });
  }

  createExport(
    organizationSlug: string,
    glossaryId: string,
    query: GlossaryExportQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ reportId: string; operation: "export"; status: string }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "export"),
      { method: "POST", query, ...options },
    );
  }

  report(
    organizationSlug: string,
    glossaryId: string,
    reportId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryInterchangeReport>(
      orgPath(organizationSlug, "glossaries", glossaryId, "import-reports", reportId),
      options,
    );
  }

  listRuns(
    organizationSlug: string,
    glossaryId: string,
    query: {
      limit?: number;
      cursor?: string;
      operation?: "import" | "export";
      status?: string;
    } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryInterchangeRunsResponse>(
      orgPath(organizationSlug, "glossaries", glossaryId, "import-reports"),
      { query, ...options },
    );
  }

  downloadUrl(
    organizationSlug: string,
    glossaryId: string,
    reportId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      url: string;
      method: "GET";
      expiresAt: string;
      filename?: string | null;
    }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "import-reports", reportId, "download"),
      options,
    );
  }

  importUpload(
    organizationSlug: string,
    glossaryId: string,
    body: {
      format: "csv" | "tbx" | "xlsx";
      sourceFilename: string;
      contentType: string;
      /** Exact size of the upload; the signed PUT accepts nothing else. */
      byteSize: number;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryUploadSession>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "import", "uploads"),
      { method: "POST", body, ...options },
    );
  }

  importFinalize(
    organizationSlug: string,
    glossaryId: string,
    body: {
      reportId: string;
      mode?: "preview" | GlossaryImportMode;
      previewForMode?: GlossaryImportMode;
      strictLocale?: boolean;
      localeMapping?: Record<string, string>;
      /**
       * Merge entries the file does not identify into existing ones with the same source term.
       * Defaults to true; send false to keep such entries apart.
       */
      deduplicate?: boolean;
      /** What each column holds, for a CSV or XLSX file with one column per language. */
      columnMapping?: Record<string, GlossaryImportColumnTarget>;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryImportStart>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "import"),
      { method: "POST", body, ...options },
    );
  }

  /** Reads the columns and languages of an uploaded file whose import has not started. */
  importInspect(
    organizationSlug: string,
    glossaryId: string,
    reportId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryImportInspection>(
      orgPath(organizationSlug, "glossaries", glossaryId, "import-reports", reportId, "inspect"),
      { method: "POST", ...options },
    );
  }

  /** Imports what a completed preview showed. Doing it again returns the same run. */
  importCommit(
    organizationSlug: string,
    glossaryId: string,
    reportId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryImportStart>(
      orgPath(organizationSlug, "glossaries", glossaryId, "import-reports", reportId, "commit"),
      { method: "POST", ...options },
    );
  }

  /** The glossaries of the workspace's connected TMS. */
  tmsGlossaries(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<TmsGlossariesResponse>(
      orgPath(organizationSlug, "tms", "glossaries"),
      options,
    );
  }

  importFromTms(
    organizationSlug: string,
    glossaryId: string,
    body: {
      credentialId: string;
      externalId: string;
      mode?: "preview" | GlossaryImportMode;
      previewForMode?: GlossaryImportMode;
      deduplicate?: boolean;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryImportStart>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "import", "from-tms"),
      { method: "POST", body, ...options },
    );
  }

  legacyDownload(
    organizationSlug: string,
    glossaryId: string,
    query: GlossaryExportQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download(orgPath(organizationSlug, "glossaries", glossaryId, "export"), {
      query,
      ...options,
    });
  }

  importReport(
    organizationSlug: string,
    glossaryId: string,
    reportId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryInterchangeReport>(
      orgPath(organizationSlug, "glossaries", glossaryId, "import-reports", reportId),
      options,
    );
  }

  importBackup(
    organizationSlug: string,
    glossaryId: string,
    reportId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download(
      orgPath(organizationSlug, "glossaries", glossaryId, "import-reports", reportId, "backup"),
      options,
    );
  }
}

export class GoSvcGlossaryProjectsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, glossaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ projects: GlossaryProject[] }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "projects"),
      options,
    );
  }

  attach(
    organizationSlug: string,
    glossaryId: string,
    body: { projectId: string; priority?: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ projects: GlossaryProject[] }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "projects"),
      { method: "POST", body, ...options },
    );
  }

  /** Attaches, detaches and reorders in one save: either all of it applies or none. */
  save(
    organizationSlug: string,
    glossaryId: string,
    body: GlossarySaveProjectsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ projects: GlossaryProject[] }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "projects"),
      { method: "PUT", body, ...options },
    );
  }

  detach(
    organizationSlug: string,
    glossaryId: string,
    projectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "glossaries", glossaryId, "projects", projectId),
      { method: "DELETE", ...options },
    );
  }
}

export class GoSvcGlossaryProposalsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(
    organizationSlug: string,
    glossaryId: string,
    query: GoSvcPageQuery & {
      locale?: string;
      source?: GlossaryProposalSource;
      search?: string;
    } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ proposals: GlossaryProposal[]; total: number }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "proposals"),
      { query, ...options },
    );
  }

  create(
    organizationSlug: string,
    glossaryId: string,
    body: CreateGlossaryProposalBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ proposal: GlossaryProposal }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "proposals"),
      { method: "POST", body, ...options },
    );
  }

  review(
    organizationSlug: string,
    glossaryId: string,
    body: ReviewGlossaryProposalsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      reviewedTermIds: string[];
      skippedTermIds: string[];
      proposalCount: number;
    }>(orgPath(organizationSlug, "glossaries", glossaryId, "proposals", "review"), {
      method: "POST",
      body,
      ...options,
    });
  }
}

/** Terms found in the source text of a glossary's projects. */
export class GoSvcGlossaryTermCandidatesApi {
  constructor(private readonly request: GoSvcRequest) {}

  find(
    organizationSlug: string,
    glossaryId: string,
    query: GlossaryTermCandidatesQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryTermCandidatesResponse>(
      orgPath(organizationSlug, "glossaries", glossaryId, "term-candidates"),
      { query, ...options },
    );
  }

  ignored(organizationSlug: string, glossaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ terms: GlossaryIgnoredTerm[] }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "term-candidates", "ignored"),
      options,
    );
  }

  /** Adds each term as a new concept, or proposes it when the person can't review. */
  accept(
    organizationSlug: string,
    glossaryId: string,
    terms: readonly string[],
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ added: number; skipped: number; proposed: boolean }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "term-candidates", "accept"),
      { method: "POST", body: { terms }, ...options },
    );
  }

  /** Keeps the terms out of later searches. */
  ignore(
    organizationSlug: string,
    glossaryId: string,
    terms: readonly string[],
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ ignored: number }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "term-candidates", "ignore"),
      { method: "POST", body: { terms }, ...options },
    );
  }

  restore(
    organizationSlug: string,
    glossaryId: string,
    terms: readonly string[],
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ restored: number }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "term-candidates", "restore"),
      { method: "POST", body: { terms }, ...options },
    );
  }
}

export class GoSvcGlossaryConceptsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, glossaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ concepts: GlossaryConcept[]; total: number }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts"),
      options,
    );
  }

  create(
    organizationSlug: string,
    glossaryId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ concept: GlossaryConcept }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts"),
      { method: "POST", body, ...options },
    );
  }

  get(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    query: { includeTerms?: boolean } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ concept: GlossaryConcept }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", conceptId),
      { query, ...options },
    );
  }

  update(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ concept: GlossaryConcept }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", conceptId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", conceptId),
      { method: "DELETE", ...options },
    );
  }

  page(
    organizationSlug: string,
    glossaryId: string,
    query: GlossaryConceptPageQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "page"),
      { query, ...options },
    );
  }

  authors(organizationSlug: string, glossaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "authors"),
      options,
    );
  }

  history(
    organizationSlug: string,
    glossaryId: string,
    query: GlossaryHistoryFilters & { cursor?: string; limit?: number } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "history"),
      { query, ...options },
    );
  }

  historyActors(organizationSlug: string, glossaryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ actors: GlossaryHistoryActor[] }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "history", "actors"),
      options,
    );
  }

  historyExport(
    organizationSlug: string,
    glossaryId: string,
    query: GlossaryHistoryFilters = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "history", "export"),
      { query, ...options },
    );
  }

  /** The concept as it was right after a history event. */
  historySnapshot(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    eventId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GlossaryConceptSnapshot>(
      orgPath(
        organizationSlug,
        "glossaries",
        glossaryId,
        "concepts",
        conceptId,
        "history",
        eventId,
        "snapshot",
      ),
      options,
    );
  }

  /** Puts back the values one history event made, after others came in their place. */
  historyRestoreVersion(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    eventId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ concept: GlossaryConcept }>(
      orgPath(
        organizationSlug,
        "glossaries",
        glossaryId,
        "concepts",
        conceptId,
        "history",
        eventId,
        "restore-version",
      ),
      { method: "POST", ...options },
    );
  }

  /** Takes one history event back: its concept or term gets the values from before it. */
  historyRestore(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    eventId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ concept: GlossaryConcept }>(
      orgPath(
        organizationSlug,
        "glossaries",
        glossaryId,
        "concepts",
        conceptId,
        "history",
        eventId,
        "restore",
      ),
      { method: "POST", ...options },
    );
  }

  import(
    organizationSlug: string,
    glossaryId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", "import"),
      { method: "POST", body, ...options },
    );
  }
}

export class GoSvcGlossaryTermsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ terms: GlossaryTerm[]; total: number }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", conceptId, "terms"),
      options,
    );
  }

  page(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    query: GlossaryTermPageQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", conceptId, "terms", "page"),
      { query, ...options },
    );
  }

  create(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ term: GlossaryTerm }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", conceptId, "terms"),
      { method: "POST", body, ...options },
    );
  }

  update(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    termId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ term: GlossaryTerm }>(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", conceptId, "terms", termId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    glossaryId: string,
    conceptId: string,
    termId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "glossaries", glossaryId, "concepts", conceptId, "terms", termId),
      { method: "DELETE", ...options },
    );
  }
}
