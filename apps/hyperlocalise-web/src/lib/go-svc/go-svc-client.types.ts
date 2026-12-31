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
import type { CustomFieldValues } from "@/packages/custom-fields/defining-fields/custom-field";
import type { AiDisabledBy } from "@/lib/ai/ai-policy";
import type { MemoryInterchangeFormat } from "@/lib/memory/interchange-formats";
import type { RepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import type { QaCheckPolicy, QaCustomCheck } from "@/packages/qa/setting-checks/qa-policy";
import type { QaScoringPolicy } from "@/packages/qa/setting-checks/qa-scoring";

import type { AccountAvailabilityPeriod } from "./go-svc-account-api";

export type GoSvcQueryValue = string | number | boolean | null | undefined;
export type GoSvcQuery = Record<string, GoSvcQueryValue | readonly GoSvcQueryValue[]>;
export type GoSvcRecord = Record<string, unknown>;

export type GoSvcRequestOptions = {
  signal?: AbortSignal;
  query?: GoSvcQuery;
};

export type GoSvcPageQuery = {
  limit?: number;
  offset?: number;
};

export type GoSvcDownload = {
  blob: Blob;
  contentType: string | null;
  filename: string | null;
  extension: string | null;
  warningCount: number;
};

export type GlossaryInterchangeRun = {
  id: string;
  operation: "import" | "export";
  status: string;
  format: "csv" | "tbx" | "xlsx";
  mode: string;
  sourceFilename: string | null;
  resultFilename?: string | null;
  resultReady?: boolean;
  counts: GoSvcRecord;
  errorCode?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  processingStartedAt?: string | null;
  completedAt?: string | null;
  backupReady?: boolean;
  /** The import a preview was committed as, unless it failed. Only a single report has it. */
  committedRunId?: string | null;
  /** What the import would change, once a preview run has completed. */
  preview?: GlossaryImportPreview;
};

export type GlossaryImportMode = "create" | "update" | "merge" | "replace";

/** What a column of a file with one column per language holds. */
export type GlossaryImportColumnTarget =
  | { kind: "locale" | "field"; value: string }
  | { kind: "ignore"; value?: undefined };

export type GlossaryImportInspection = {
  /** `long` has one row per term, `wide` one row per concept and one column per language. */
  layout: "long" | "wide" | "tbx";
  columns: Array<{
    header: string;
    sample: string[];
    suggestion: GlossaryImportColumnTarget | null;
    exact: boolean;
  }>;
  /** The languages found in the file. */
  locales: string[];
  sourceLocale: string;
  /** The glossary's languages, then the others the workspace's projects use. */
  availableLocales: string[];
};

export type GlossaryImportPreviewRow = {
  conceptId: string | null;
  primaryTerm: string;
  kind: "new" | "updated" | "removed";
  changes: Array<{
    /** Null for a field of the concept itself. */
    locale: string | null;
    field: string;
    before: string | null;
    after: string | null;
  }>;
};

export type GlossaryImportPreview = {
  rows: GlossaryImportPreviewRow[];
  skipped: Array<{ sourceRow: number | null; term: string; code: string; message: string }>;
  /** Pictures the import leaves out. Their concepts are imported without them. */
  pictures?: Array<{ sourceRow: number | null; term: string; code: string; message: string }>;
  /** The import has more changes or skipped rows than are listed. */
  truncated: boolean;
  /** Replace all refuses this file because some of its rows have errors. */
  replaceBlocked: boolean;
};

export type TmsGlossariesResponse = {
  connection: { credentialId: string; providerKind: string; displayName: string } | null;
  glossaries: Array<{
    externalId: string;
    name: string;
    sourceLocale: string | null;
    targetLocales: string[];
    termCount?: number;
  }>;
};

export type GlossaryInterchangeRunsResponse = {
  runs: GlossaryInterchangeRun[];
  nextCursor?: string | null;
};

export type GlossaryInterchangeReport = {
  report: GlossaryInterchangeRun;
  entries: Array<{
    id: string;
    severity: string;
    code: string;
    message: string;
    sourceRow?: number | null;
    conceptId?: string | null;
    termId?: string | null;
    field?: string | null;
  }>;
};

export type GlossaryUploadSession = {
  reportId: string;
  status: "upload_pending";
  upload: {
    url: string;
    method: "PUT";
    headers: Record<string, string[]>;
    expiresAt: string;
  };
};

export type GoSvcErrorBody = {
  error?: string;
  message?: string;
  details?: unknown;
  createdCount?: number;
  jobs?: unknown[];
};

export type WorkspaceSettingsRecord = {
  id: string;
  workosOrganizationId: string;
  name: string;
  slug: string | null;
  lifecycleStatus: "active" | "archived" | "deprecated";
  archivedAt: string | null;
  identityProvider: string;
  /** AI is off for the whole workspace. */
  aiDisabled: boolean;
};

export type UpdateWorkspaceBody = {
  name?: string;
  slug?: string;
  aiDisabled?: boolean;
};

export type UpdateWorkspaceResponse = {
  workspace: WorkspaceSettingsRecord;
  redirectTo: string;
};

export type WorkspaceResourceUsage = {
  seats: number;
  projects: number;
  automations: number;
  integrations: number;
};

/** What the workspace's plan counts, and what an admin can be asked for more of. */
export type PlanLimitFeature =
  | "seats"
  | "projects"
  | "automations"
  | "integrations"
  | "guideline_checks";
/** What a plan has or doesn't have. */
export type PlanGatedFeature =
  | "ai_features"
  | "guidelines"
  | "queries-board"
  | "automations"
  | "automation_workflow"
  | "activity_log_export";
export type PlanRequestFeature =
  | PlanLimitFeature
  | PlanGatedFeature
  | "ai_tokens"
  | "activity_log_history_days";

export type PlanRequest = {
  featureId: string;
  askedAt: string;
  byReader: boolean;
  askedByName: string | null;
};

/** In whole US dollars. */
export type AutoTopupSettings = {
  enabled: boolean;
  thresholdUsd: number;
  amountUsd: number;
  /** Null when there is no limit. */
  monthlyLimitUsd: number | null;
};

export type WorkspaceAutoTopup = {
  /** False on a plan that can't top up AI credit by itself. */
  available: boolean;
  hasPaymentMethod: boolean;
  /** Payments failed several times in a row, so no more are tried. */
  paused: boolean;
  /** Null until someone sets it up. */
  settings: AutoTopupSettings | null;
  /** Known only while there is a monthly limit. */
  chargedThisMonthUsd: number | null;
};

export type WorkspacePlanLimits = {
  plan: { id: string; name: string };
  canChangePlan: boolean;
  /** The people who can change the plan. Someone without a name is left out. */
  adminNames: string[];
  limits: {
    featureId: string;
    used: number;
    /** Null when there is none. 0 when the plan doesn't have the feature. */
    limit: number | null;
    resetsAt: number | null;
    nextPlan: { id: string; name: string; limit: number | null } | null;
  }[];
  /** The smallest plan with each feature. Empty when the plans can't be read. */
  featurePlans: Partial<Record<string, { id: string; name: string }>>;
  /** Asked in the last days. Nobody can ask for the same again until then. */
  requests: PlanRequest[];
};

export type DictionaryRecord = {
  id: string;
  organizationId: string;
  createdByUserId: string | null;
  name: string;
  description: string;
  status: "active" | "draft" | "archived";
  wordsVersion: number;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
  /** Words per locale, most first. Returned by the single-dictionary read. */
  localeCounts?: { locale: string; count: number }[];
  /** Locales with words, most words first. Returned by the list. */
  locales?: string[];
  /** Attached projects the caller can see, by name. Returned by the list. */
  projects?: { projectId: string; projectName: string }[];
  /** Locales whose words also apply to their regional variants; at most one per written language. */
  sharedLocales?: string[];
};

export type DictionaryWord = {
  id: string;
  locale: string;
  word: string;
  createdAt: string;
  /** Who added the word; null once that user is gone. */
  createdBy?: { userId: string; name: string } | null;
  /** "import" for words from an imported file; typed or pasted words are "manual". */
  source?: "manual" | "import";
  /** Only this casing is accepted. */
  matchCase?: boolean;
};

export type DictionaryProject = {
  projectId: string;
  projectName: string;
  priority: number;
  /** The project's stored icon; null shows the one picked from its ID. */
  projectIcon?: unknown;
  /** 1-based place of this dictionary in the project's dictionary order. */
  rank?: number;
  /** How many dictionaries the project uses. */
  dictionaryCount?: number;
};

export type DictionaryImportSkippedLine = {
  line: number;
  word: string;
  reason:
    | "already_in_dictionary"
    | "duplicate_in_file"
    | "invalid_characters"
    | "too_long"
    | "limit_reached";
};

export type DictionaryImportResult = {
  imported: number;
  /** Valid words not added: already in the dictionary or over the word limit. */
  skipped: number;
  /** Lines already in the dictionary or repeated in the content. */
  duplicates: number;
  invalid: number;
  /** The first 200 skipped lines, in line order. */
  skippedLines: DictionaryImportSkippedLine[];
};

export type DictionaryWordSort = "az" | "za" | "newest" | "oldest";

export type DictionaryBulkWordsResult = {
  deleted?: number;
  moved?: number;
  skipped?: number;
};

export type GlossaryRecord = {
  id: string;
  organizationId: string;
  createdByUserId: string | null;
  name: string;
  description: string;
  sourceLocale: string;
  targetLocale: string | null;
  languages: { locale: string; name: string; isSource: boolean }[];
  status: string;
  source: string;
  controlLevel: string;
  teamId: string | null;
  teamName?: string | null;
  localeCoverage: string[];
  termCount: number | null;
  projectCount: number;
  /** What a new term starts with when nobody picks its matching. */
  defaultIncludeWordForms?: boolean;
  defaultCaseSensitive?: boolean;
  /** Languages every concept should have; concepts without one are counted, not refused. */
  requiredLocales?: string[];
  allowProposals?: boolean;
  /** Null while the glossary keeps the automatic icon of its id. */
  icon?: ProjectIcon | null;
  updatedByUserId?: string | null;
  updatedByName?: string | null;
  createdAt: string;
  updatedAt: string;
} & GoSvcRecord;

export type GlossaryDetailResponse = {
  glossary: GlossaryRecord;
  canContribute: boolean;
  /** Whether the reader may propose terms, or approve and reject them. */
  canPropose?: boolean;
  canReview?: boolean;
  missingRequiredLocaleCount?: number;
  proposalCount?: number;
};

export type GlossarySort =
  | "created_desc"
  | "updated_desc"
  | "updated_asc"
  | "name_asc"
  | "name_desc";

export type GlossaryUpdateBody = {
  name?: string;
  description?: string;
  sourceLocale?: string;
  defaultIncludeWordForms?: boolean;
  defaultCaseSensitive?: boolean;
  requiredLocales?: string[];
  allowProposals?: boolean;
  /** Null goes back to the automatic icon. */
  icon?: ProjectIcon | null;
};

export type GlossaryProposalSource = "contributor" | "content_editor" | "qa_check" | "import";
export type GlossaryRejectReason = "already_in_glossary" | "wrong_meaning" | "style_guide_conflict";

export type GlossaryProposal = {
  termId: string;
  conceptId: string;
  primaryTerm: string;
  /** Whether the term joins a concept already in the glossary or starts a new one. */
  kind: "add_term" | "new_concept";
  term: string;
  locale: string;
  status: string;
  forbidden: boolean;
  source: GlossaryProposalSource;
  reason: string | null;
  proposedBy: { userId: string; displayName: string; avatarUrl: string | null } | null;
  createdAt: string;
};

export type CreateGlossaryProposalBody = {
  sourceTerm: string;
  locale: string;
  translation: string;
  status?: string;
  reason?: string;
  source?: Exclude<GlossaryProposalSource, "import">;
  conceptId?: string;
};

export type ReviewGlossaryProposalsBody = {
  termIds: string[];
  decision: "approve" | "reject";
  reasonCode?: GlossaryRejectReason;
  note?: string;
};

export type GlossaryTermCandidateExample = {
  /** The source text around the term, cut to a readable length. */
  before: string;
  match: string;
  after: string;
  projectName: string;
  sourcePath: string | null;
  key: string;
};

/** A word or phrase that comes back often in the source text and is not in the glossary yet. */
export type GlossaryTermCandidate = {
  term: string;
  occurrences: number;
  strings: number;
  examples: GlossaryTermCandidateExample[];
};

export type GlossaryTermCandidatesQuery = {
  projectId?: string;
  /** Needs `projectId`. */
  sourcePath?: string;
  minOccurrences?: number;
  maxWords?: number;
};

export type GlossaryTermCandidatesResponse = {
  candidates: GlossaryTermCandidate[];
  total: number;
  ignoredCount: number;
  scannedStrings: number;
  /** The projects hold more text than one search reads. */
  truncated: boolean;
};

export type GlossaryIgnoredTerm = { term: string; ignoredAt: string; ignoredBy: string | null };

export type GlossaryHistoryCategory =
  | "review"
  | "proposal"
  | "import"
  | "projects"
  | "settings"
  | "delete"
  | "concept"
  | "status"
  | "term";

export type GlossaryHistoryFilters = {
  conceptId?: string;
  termId?: string;
  actorUserId?: string;
  eventType?: string;
  /** Categories separated by commas. */
  category?: string;
  locale?: string;
  from?: string;
  to?: string;
  /** Hides the per-term events of a concept that was created or deleted. */
  topLevel?: boolean;
  search?: string;
};

export type GlossaryHistoryActor = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
};

export type GlossaryConceptSnapshot = {
  eventId: string;
  occurredAt: string;
  /** Null when the concept did not exist, as right after it was deleted. */
  concept: Omit<GlossaryConcept, "terms"> | null;
  terms: GlossaryTerm[];
};

export type GlossarySaveProjectsBody = {
  attach?: string[];
  detach?: string[];
  orders?: { projectId: string; glossaryIds: string[] }[];
};

export type GlossaryConcept = {
  id: string;
  glossaryId: string;
  primaryTerm: string;
  subject: string;
  definition: string;
  translatable: boolean;
  note: string;
  url: string | null;
  figure?: string | null;
  createdAt: string;
  updatedAt: string;
  terms: GlossaryTerm[];
};

export type GlossaryTerm = {
  id: string;
  glossaryId: string;
  conceptId: string;
  locale: string;
  term: string;
  isPrimary: boolean;
  description: string;
  note: string;
  partOfSpeech: string;
  gender: string | null;
  termType: string | null;
  url?: string | null;
  lemma?: string | null;
  pronunciation?: string | null;
  status: string;
  caseSensitive: boolean;
  includeWordForms?: boolean;
  forbidden: boolean;
  provenance: string;
  reviewStatus: string;
  createdAt: string;
  updatedAt: string;
};

export type GlossaryProject = {
  projectId: string;
  projectName: string;
  priority: number;
  sourceLocale: string | null;
  targetLocales: string[];
  externalUrl: string | null;
  /** Every glossary the project uses, highest priority first. */
  glossaries?: {
    glossaryId: string;
    name: string;
    priority: number;
    localeCoverage: string[];
    icon?: ProjectIcon | null;
  }[];
};

/**
 * go-svc exports the whole glossary; the filtered/scoped export still lives on
 * the Hono route, so only `format` is accepted here.
 */
export type GlossaryExportQuery = {
  format?: "csv" | "tbx" | "xlsx";
  scope?: "complete" | "filtered";
  search?: string;
  locales?: readonly string[];
  reviewStatus?: string;
  termReviewStatus?: string;
  linguisticStatus?: string;
  partOfSpeech?: string;
  termType?: string;
  gender?: string;
  provenance?: string;
  forbidden?: boolean;
  createdByUserId?: string;
  modifiedFrom?: string;
};

export type GlossaryConceptPageQuery = {
  limit?: number;
  cursor?: string;
  search?: string;
  locale?: string;
  reviewStatus?: "proposed" | "approved" | "rejected" | "superseded";
  termReviewStatus?: string;
  linguisticStatus?: string;
  usageStatus?: "preferred" | "admitted" | "deprecated" | "forbidden";
  provenance?: "manual" | "sync";
  caseSensitive?: boolean;
  forbidden?: boolean;
  createdByUserId?: string;
  reviewedByUserId?: string;
  importBatchId?: string;
  partOfSpeech?: string;
  termType?: string;
  gender?: string;
  modifiedFrom?: string;
  modifiedTo?: string;
  includeArchived?: boolean;
  sort?: "created_at" | "updated_at" | "primary_term" | "term" | "review_status";
  /** The language to sort by. Only for the sort `term`, which needs it. */
  sortLocale?: string;
  sortDir?: "asc" | "desc";
};

export type GlossaryTermPageQuery = {
  limit?: number;
  cursor?: string;
  locale?: string;
  search?: string;
  termReviewStatus?: string;
  linguisticStatus?: string;
  provenance?: "manual" | "sync";
  caseSensitive?: boolean;
  forbidden?: boolean;
  partOfSpeech?: string;
  termType?: string;
  createdByUserId?: string;
  reviewedByUserId?: string;
  importBatchId?: string;
  modifiedFrom?: string;
  modifiedTo?: string;
  includeArchived?: boolean;
  sort?: "created_at" | "updated_at" | "term" | "locale";
  sortDir?: "asc" | "desc";
};

export type MemoryRecord = {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  status: string;
  source: string;
  createdAt: string;
  updatedAt: string;
} & GoSvcRecord;

export type MemorySource = "native" | "external_tms";

export type MemorySourceTotals = Record<MemorySource, number>;

export type MemoryListQuery = GoSvcPageQuery & {
  search?: string;
  /** `all` also looks in the languages and projects of a memory. It is `name` when left out. */
  searchIn?: "name" | "all";
  /** With `searchIn: "all"`, the languages whose name was typed, at most 50. */
  searchLocale?: readonly string[];
  source?: MemorySource;
  projectId?: string;
  /** With `projectId`, also the memories synced from the TMS project it is linked to. */
  linkedProject?: boolean;
  provider?: string;
  syncState?: string;
  access?: "edit" | "view";
  hasDrafts?: boolean;
};

export type MemoryLibraryTotals = {
  memories: MemorySourceTotals;
  /** Leaves out the memories whose TMS reports no count, which `uncountedMemories` counts. */
  units: number;
  uncountedMemories: number;
  /** The projects that use at least one of the memories, each once. */
  projects: number;
};

export type MemoryEntryListQuery = GoSvcPageQuery & {
  cursor?: string;
  search?: string;
  sourceLocale?: string;
  targetLocale?: string;
  reviewStatus?: "approved" | "pending" | "rejected" | "archived";
  sameAsSource?: "true";
  origin?: string;
  provider?: string;
  createdByUserId?: string;
  modifiedFrom?: string;
  modifiedTo?: string;
  importBatchId?: string;
  sort?:
    | "created_at"
    | "updated_at"
    | "source_text"
    | "target_text"
    | "review_status"
    | "suggested_count";
  sortDir?: "asc" | "desc";
};

export type MemoryEntry = {
  id: string;
  memoryId: string;
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
  matchScore: number;
  provenance: string;
  reviewStatus: string;
  version: number;
  externalKey: string | null;
  createdByUserId?: string | null;
  modifiedByUserId?: string | null;
  reviewedByUserId?: string | null;
  importBatchId?: string | null;
  metadata: GoSvcRecord;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
} & GoSvcRecord;

export type MemoryEntryActor = {
  userId: string | null;
  displayName: string | null;
  at: string | null;
  source: "created" | "modified" | "reviewed" | "imported" | "provider";
};

export type MemoryEntryDetail = {
  memoryEntry: MemoryEntry;
  provenance: {
    origin: string;
    provider: string | null;
    importBatchId: string | null;
    context: string | null;
    created: MemoryEntryActor;
    modified: MemoryEntryActor;
    reviewed: MemoryEntryActor;
    imported: MemoryEntryActor;
    providerSupplied: MemoryEntryActor;
  };
  variants: Array<{
    id: string;
    sourceLocale: string;
    targetLocale: string;
    sourceText: string;
    targetText: string;
    context: string | null;
    reviewStatus: string;
  }>;
  auditEvents: Array<{
    id: string;
    eventType: "created" | "updated" | "reviewed" | "imported" | "synced";
    actorKind: "user" | "import" | "provider" | "system";
    actorUserId: string | null;
    actorDisplayName: string | null;
    version: number;
    changedFields: string[];
    attributes: GoSvcRecord;
    occurredAt: string;
  }>;
  capabilities: {
    canEdit: boolean;
    readOnlyReason: "external_tms" | "reference_only" | null;
  };
};

export type MemoryEntryPage = {
  memoryEntries: MemoryEntry[];
  total: number;
  nextCursor: string | null;
  pagination: { limit: number; returned: number; hasMore: boolean };
};

/** A find and replace in the entries of a memory that match the filters. */
export type MemoryEntryReplaceRequest = {
  find: string;
  replace: string;
  /** The text to change. */
  field: "target" | "source" | "both";
  matchCase: boolean;
  wholeWord: boolean;
  filters: Record<string, string>;
};

export type MemoryEntryReplacePreview = {
  /** How many entries the replace would change. */
  matching: number;
  /** How many have the text but stay as they are: they would be empty, too long, or lose markup. */
  skipped: number;
  /** How many of those stay because a placeholder or tag would change. */
  skippedMarkup?: number;
  /** More entries have the text than one preview reads. A replace still reaches all of them. */
  truncated: boolean;
  /** To send back with the replace, which leaves entries changed after it alone. */
  asOf: string;
  samples: {
    id: string;
    sourceLocale: string;
    targetLocale: string;
    sourceText: string;
    targetText: string;
    /** The new text of the field. For both, see replacedSource and replacedTarget. */
    replacedText: string;
    /** The new texts, null for one that stays the same. */
    replacedSource?: string | null;
    replacedTarget?: string | null;
  }[];
};

/** One translation of a text, and the entry that stands for every entry with it. */
export type MemoryDifferingTranslation = {
  entry: MemoryEntry;
  entryCount: number;
  suggestedCount: number;
  createdByName: string | null;
};

/** A text with more than one translation in a language. */
export type MemoryDifferingText = {
  /** An entry with the text. It names the text in the other requests. */
  id: string;
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  /** Send it with a decision, which is refused when an entry changed since. */
  revision: string;
  translations: MemoryDifferingTranslation[];
};

export type MemoryDifferingTextsPage = {
  texts: MemoryDifferingText[];
  nextCursor: string | null;
  /** The first page has it. */
  summary?: {
    texts: number;
    draftTexts: number;
    drafts: number;
    languages: { targetLocale: string; texts: number }[];
  };
};

/** Why no project has the source text of an entry any more. */
export type MemoryOrphanReason = "projectDeleted" | "textRemoved" | "textChanged";

export type MemoryOrphanCount = {
  reason: MemoryOrphanReason;
  targetLocale: string;
  entries: number;
};

export type MemoryOrphan = {
  entry: MemoryEntry;
  /** Null for a deleted project, and for one that the reader can't open. */
  projectName: string | null;
  /** The new text of the string, where it has one that the reader may see. */
  currentSourceText: string | null;
  lastSuggestedAt: string | null;
};

/** `archivedAt` is what an undo sends back, or null when nothing was archived. */
export type MemoryArchiveResult = {
  archived: number;
  archivedAt: string | null;
  hasMore?: boolean;
};

export type MemoryEntryReviewSummary = {
  pending: number;
  rejected: number;
  sameAsSource: number;
};

/**
 * How a project uses an attached memory. `working` receives drafts and approvals as they happen,
 * `master` receives approved translations only when they are promoted, `reference` is searched
 * only.
 */
export type MemoryAttachmentRole = "working" | "master" | "reference";

/** How projects made from a template use one of its memories. */
export type ProjectTemplateMemoryRole = { role: MemoryAttachmentRole; autoPromote: boolean };

export type MemoryProject = {
  projectId: string;
  projectName: string;
  priority: number;
  /** Whether the project writes its approved translations and job drafts into the memory. */
  writable: boolean;
  role: MemoryAttachmentRole;
  /** A Master TM promotes approved translations when a task chain finishes. */
  autoPromote: boolean;
  /** Points taken off the memory's match scores in this project, 0 to 50. */
  matchPenalty: number;
  sourceLocale: string | null;
  targetLocales: string[];
  /** Every memory the project uses, first the one that wins. */
  memories?: MemoryProjectMemory[];
};

/** One of the memories a project uses. */
export type MemoryProjectMemory = { memoryId: string; name: string; priority: number };

/** Lets the editor suggest matches in `fallbackLocale` where `locales` have none. */
export type MemoryLocaleFallback = {
  locales: string[];
  fallbackLocale: string;
  enabled: boolean;
};

/** How a memory makes suggestions in the editor and what projects add to it. */
export type MemorySettings = {
  suggestionMinScore: number;
  draftPenalty: number;
  autoAddFromProjects: boolean;
  /** Who sees the people and projects behind the entries. `workspace` leaves vendors out. */
  provenanceVisibility: "everyone" | "workspace" | "managers";
  localeFallbacks: MemoryLocaleFallback[];
};

/** A project that does not use the memory yet. */
export type AssignableMemoryProject = {
  projectId: string;
  projectName: string;
  sourceLocale: string | null;
  targetLocales: string[];
  /** The memories it uses now, first the one that wins. */
  memories: { memoryId: string; name: string }[];
};

/** How a project uses a memory. Fields left out keep an existing attachment's value. */
export type MemoryAttachmentChange = {
  projectId: string;
  role?: MemoryAttachmentRole;
  autoPromote?: boolean;
  /** Points taken off the memory's match scores in this project, 0 to 50. */
  matchPenalty?: number;
};

export type MemorySaveProjectsBody = {
  attach?: MemoryAttachmentChange[];
  update?: MemoryAttachmentChange[];
  detach?: string[];
  /** The whole memory order of a project. It must hold exactly the memories the project uses. */
  orders?: { projectId: string; memoryIds: string[] }[];
};

/** One memory attached to a project, as the project's settings list it. */
export type ProjectMemoryAttachment = {
  memoryId: string;
  memoryName: string;
  source: "native" | "external_tms";
  status: string;
  priority: number;
  writable: boolean;
  role: MemoryAttachmentRole;
  autoPromote: boolean;
  /** Points taken off the memory's match scores in this project, 0 to 50. */
  matchPenalty: number;
  /** On a Master TM, the approved translations it does not hold yet; null otherwise. */
  pendingPromotionCount: number | null;
};

export type MemoryPromoteResult = {
  promoted: number;
  skipped: number;
  reason: string | null;
};

export type MemoryInterchangeAttemptStatus =
  | "upload_pending"
  | "queued"
  | "running"
  | "preview_completed"
  | "completed"
  | "partially_successful"
  | "failed";

export type MemoryInterchangeAttempt = {
  id: string;
  organizationId: string;
  memoryId: string;
  createdByUserId: string | null;
  actorDisplayName: string | null;
  operation: "import" | "export";
  status: MemoryInterchangeAttemptStatus;
  importBatchId: string;
  mode: string;
  format: MemoryInterchangeFormat;
  options: GoSvcRecord;
  sourceFilename: string | null;
  sourceByteSize: number | null;
  sourceSha256: string | null;
  counts: GoSvcRecord | null;
  headerSrclang: string | null;
  diagnosticsTruncated: boolean;
  diagnosticsAvailability: "available" | "expired";
  diagnosticsExpiresAt: string | null;
  retentionPolicy: "indefinite";
  failureCode: string | null;
  failureMessage?: string | null;
  processingStartedAt?: string | null;
  resultFilename: string | null;
  resultReady: boolean;
  createdAt: string;
  completedAt: string | null;
};

export type MemoryInterchangeDiagnostic = {
  id?: string;
  severity: string;
  code: string;
  message: string;
  unitIndex?: number | null;
  tuid?: string | null;
  createdAt?: string;
};

export type MemoryInterchangeAttemptResponse = {
  memoryImportAttempt: MemoryInterchangeAttempt;
  diagnostics: MemoryInterchangeDiagnostic[];
};

export type MemoryExportJob = {
  attemptId: string;
  operation: "export";
  status: "queued";
};

export type MemoryImportUploadSession = {
  attemptId: string;
  operation: "import";
  status: "upload_pending";
  upload: {
    url: string;
    method: "PUT";
    headers: Record<string, string[]>;
    expiresAt: string;
  };
};

/** Status imported entries get. Imports default to `pending` (needs review). */
export type MemoryImportReviewStatus = "pending" | "approved";

/** What an import does when an entry with the same source exists. Defaults to `add`. */
export type MemoryImportConflictMode = "add" | "overwrite";

/** Review status an export includes. Exports default to `approved` entries only. */
export type MemoryExportReviewStatus = "approved" | "pending" | "rejected" | "all";

export type MemoryImportQueueRequest = {
  attemptId: string;
  mode: "preview" | "apply" | "cancel";
  maxUnits?: number;
  /** Applying a preview keeps the preview's value unless this is set. */
  reviewStatus?: MemoryImportReviewStatus;
  /** Applying a preview keeps the preview's value unless this is set. */
  conflictMode?: MemoryImportConflictMode;
  /** Where each language of the file is saved, or null to skip it. Only with a preview. */
  localeMapping?: Record<string, string | null>;
  /** The preview's `completedAt`. Refused with 409 when the preview has run again since. */
  previewedAt?: string;
};

export type MemoryExportQuery = {
  format?: MemoryInterchangeFormat;
  sourceLocale?: string;
  targetLocale?: string;
  reviewStatus?: MemoryExportReviewStatus;
  /** Optional fields to include, from memoryExportMetadataParam. Asynchronous exports only. */
  metadata?: string;
};

export type MemoryImportQueueResponse = {
  attemptId: string;
  operation: "import";
  mode: string;
  status: "queued";
  format: string;
  previousMode: string;
};

export type MemoryImportCancelResponse = {
  attemptId: string;
  operation: "import";
  mode: "cancel";
  status: "failed";
  /** The memory was made for this import and was still empty, so it is gone too. */
  memoryDeleted?: boolean;
};

export type MemoryInterchangeDownloadUrl = {
  url: string;
  method: "GET";
  expiresAt: string;
  filename: string | null;
};

export type TeamRecord = {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  /** An outside vendor's team: its people reach only the tasks they own. */
  isVendor: boolean;
  /** AI is off for every project the team owns. */
  aiDisabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TeamMember = {
  workosUserId: string;
  email: string;
  role: "manager" | "member";
};

export type TeamSummary = Omit<TeamRecord, "organizationId"> & {
  memberCount: number;
  currentUserRole: TeamMember["role"] | null;
  /** Languages its people have worked in in the last year, the most words first. */
  languages?: string[];
};

export type MemberRole =
  | "admin"
  | "localization_manager"
  | "developer"
  | "reviewer"
  | "translator"
  | "member";

export type MemberRecord = {
  userId: string;
  workosUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
  avatarUrl: string | null;
  role: MemberRole;
  isCurrentUser: boolean;
  createdAt: string;
  status: "active" | "invited";
  canUpdateRole?: boolean;
  canRemove?: boolean;
  /** When they are away or have time, now or within two weeks. */
  availability?: AccountAvailabilityPeriod[];
  /** Languages they have translated or reviewed into in the last year, the most words first. */
  languages?: string[];
  /** Only for people who can give out jobs. */
  workload?: PersonWorkload;
};

/** A person's open jobs. Those due within 24 hours are not overdue yet. */
export type PersonWorkload = { openJobs: number; dueSoonJobs: number; overdueJobs: number };

export type MemberManagement = {
  canInvite: boolean;
  assignableRoles: MemberRole[];
};

export type MembersResponse = {
  members: MemberRecord[];
  memberManagement?: MemberManagement;
};

export type LeaveWorkspacePreview = {
  /** `last_admin` when the caller is the only admin who has accepted their invitation. */
  blockedReason: "last_admin" | null;
  apiKeys: Array<{ name: string; keyPrefix: string }>;
  automations: Array<{ id: string; name: string }>;
  /** The lists are cut at 50; the totals count every match. */
  apiKeyTotal: number;
  automationTotal: number;
};

export type ApiKeyPermission =
  | "jobs:read"
  | "jobs:write"
  | "files:read"
  | "files:write"
  | "memories:read"
  | "memories:write"
  | "reports:read"
  | "evals:read"
  | "evals:write";

export type ApiKeyOwner = {
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
};

export type ApiKeySummary = {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  owner: ApiKeyOwner | null;
};

export type CreatedApiKey = {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: string[];
  createdAt: string;
  key: string;
  owner: ApiKeyOwner | null;
};

export type CreateApiKeyBody = {
  name: string;
  permissions?: ApiKeyPermission[];
};

export type GoSvcIssueSheetColumn = {
  id: string;
  key: string;
  label: string;
  layer: string;
  type: string;
  config: { options?: { id: string; label: string; color?: string }[] };
  sortOrder: number;
  hidden: boolean;
  icon: string | null;
};

export type GoSvcIssueSheetIssue = {
  id: string;
  identifier: string;
  number?: number;
  projectId?: string;
  projectName?: string;
  title: string;
  description: string;
  issueType: string;
  status: string;
  targetLocale: string | null;
  sourcePath: string | null;
  segmentId: string | null;
  translationKeyId: string | null;
  linkedCommentId: string | null;
  linkedAgentRunId: string | null;
  linkKind: string | null;
  linkLabel: string | null;
  linkUrl: string | null;
  templateKey: string | null;
  assigneeUserId: string | null;
  reporter: string | null;
  assignee: string | null;
  key: string | null;
  sourceText: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  values: Record<string, unknown>;
  isWatching: boolean;
  /** False when the person may read the query but not change it. */
  canEdit?: boolean;
  /** The issue this query, or the QA finding it was made from, was sent to Linear as. */
  linearIssue?: { identifier: string; url: string } | null;
  /** The same in Jira. */
  jiraIssue?: { identifier: string; url: string } | null;
  /** The person may send the project's queries to Linear and Jira. Only on a single query. */
  canSendToIssueTracker?: boolean;
  priority?: string | null;
};

export type GoSvcOrganizationIssue = GoSvcIssueSheetIssue & {
  projectId: string;
  projectName: string;
};

export type GoSvcIssueListSummary = {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  wontFix: number;
};

export type GoSvcIssueSearchResult = {
  issueId: string;
  projectId: string;
  title: string;
  status: string;
};

export type GoSvcAssignableIssueMember = {
  userId: string;
  workosUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
  avatarUrl: string | null;
  isCurrentUser: boolean;
};

export type GoSvcIssueSheetTemplateConfig = {
  defaultTemplateKey: string | null;
  assigneeByTemplate: {
    templateKey: string;
    userId: string;
    assignable: boolean;
  }[];
};

export type IssueSheetListQuery = GoSvcPageQuery & {
  view?: "my_work" | "qa_triage" | "source_context" | "all_open";
  status?: "open" | "in_progress" | "resolved" | "wont_fix" | "all";
  issueType?:
    | "general_question"
    | "translation_mistake"
    | "context_request"
    | "source_mistake"
    | "glossary_violation"
    | "qa_failure"
    | "all";
  priority?: "P0" | "P1" | "P2";
  /** Queries in any of these languages, and the ones about a string in every language. */
  locale?: string | string[];
  assignee?: string;
  translationKeyId?: string;
  qaCheckType?: string;
  search?: string;
  sort?: "updated_at" | "created_at" | "priority" | "status";
  sortDir?: "asc" | "desc";
};

export type OrganizationIssuesListQuery = Omit<IssueSheetListQuery, "locale"> & {
  locale?: string;
  projectId?: string;
};

export type OrganizationIssueSearchQuery = {
  q?: string;
  excludeIssueId?: string;
  limit?: number;
};

export type IssueBulkActionTarget = {
  issueId: string;
  projectId: string;
};

export type IssueBulkActionBody =
  | { action: "assign"; assigneeUserId: string; issues: IssueBulkActionTarget[] }
  | { action: "unassign"; issues: IssueBulkActionTarget[] }
  | { action: "set_status"; status: string; issues: IssueBulkActionTarget[] }
  | { action: "set_priority"; priority: string; issues: IssueBulkActionTarget[] }
  | { action: "set_issue_type"; issueType: string; issues: IssueBulkActionTarget[] };

export type IssueBulkActionResult = {
  issueId: string;
  projectId: string;
  outcome: "updated" | "unchanged" | "failed";
  issue?: GoSvcRecord;
  error?: { code: string; message: string };
};

export type IssueBulkActionResponse = {
  bulkAction: {
    action: string;
    requested: number;
    succeeded: number;
    failed: number;
    unchanged: number;
    results: IssueBulkActionResult[];
  };
};

export type ActivityLogQuery = {
  actor?: string;
  cursor?: string;
  eventTypes?: readonly string[];
  limit?: number;
  range?: "24h" | "7d" | "30d" | "all";
  /** With targetId: events about one resource, e.g. targetKind "dictionary". */
  targetKind?: string;
  targetId?: string;
};

export type ActivityLogItem = {
  id: string;
  eventType: string;
  actor: GoSvcRecord;
  target: GoSvcRecord;
  payload: GoSvcRecord;
  createdAt: string;
};

export type ValidateSegmentBody = {
  sourceText: string;
  targetText: string;
  sourcePath: string;
  maxLength?: number;
  /** auto | icu | i18next; omitted means auto. */
  messageFormat?: string;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: readonly string[];
  /** The project's own QA rules. */
  customChecks?: readonly QaCustomCheck[];
  modes?: readonly string[];
  targetLocale?: string;
  acceptedWords?: readonly string[];
  /** Accepted only as written. May repeat entries of `acceptedWords`; this list wins. */
  caseSensitiveWords?: readonly string[];
  /** The glossary's target terms, which the stray text check leaves alone. */
  allowedTerms?: readonly string[];
  /** The project's instructions. The stray text check allows the writing systems in them. */
  instructions?: string;
};

export type ValidateSegmentResult = {
  checks: GoSvcRecord[];
  skippedModes?: string[];
};

/** The "request" part of a render; the source file's bytes go in their own part. */
export type RenderTranslationFileRequest = {
  sourcePath: string;
  sourceLocale: string;
  targetLocale: string;
  /** Translated text by key. Untranslated keys are left out. */
  values: Record<string, string>;
  /** Source text of every SRX span key the file has. */
  sourceSpans: Record<string, string>;
  /**
   * Leave keys without a value out of the file instead of keeping their source text. go-svc
   * answers `422 skip_untranslated_unsupported` for formats it cannot do this for.
   */
  skipUntranslated?: boolean;
  /** The approved keys of `values`. Trados and memoQ files record it on the segment. */
  approvedKeys?: string[];
};

/** A segment of a Trados or memoQ file that is translated or locked. */
export type BilingualDocumentSegment = {
  key: string;
  /** Empty for a locked segment without a translation. */
  target: string;
  /** A translator or reviewer confirmed the translation in their tool. */
  confirmed: boolean;
  locked: boolean;
};

export type ReadTranslationFileResponse = {
  entries: unknown;
  /** Only for Trados and memoQ files. */
  bilingual?: {
    sourceLocale: string;
    targetLocale: string;
    segments: BilingualDocumentSegment[];
  };
};

/** The "request" part of an extract; the file's bytes go in their own part. */
export type ExtractTranslationFileRequest = {
  sourcePath: string;
  sourceLocale?: string;
  locale?: string;
  /** A built-in segmentation template (`default`, `html`, `markdown`). */
  srx?: string;
  /** A custom SRX 2.0 file; wins over `srx`. */
  srxXml?: string;
  /** Import settings, as `hl entries --import-settings` reads them. */
  importSettings?: RepositorySourceFileImportSettings;
};

export type EditorExportBody = {
  format: "csv" | "docx" | "tmx" | "xlf" | "xliff" | "xlsx";
  rows: GoSvcRecord[];
  [key: string]: unknown;
};

export type ProjectRecord = {
  id: string;
  organizationId: string;
  teamId: string | null;
  createdByUserId: string | null;
  name: string;
  identifier: string;
  description: string;
  translationContext: string;
  source: "native" | "external_tms";
  externalProviderKind: "crowdin" | "smartling" | "phrase" | "lokalise" | null;
  externalProjectId: string | null;
  sourceLocale: string | null;
  targetLocales: string[];
  externalProjectUrl: string | null;
  isActive: boolean;
  lastSyncedAt: string | null;
  lastSyncErrorAt: string | null;
  lastSyncErrorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  openJobCount: number;
  /** The job template the create-job dialog preselects. Null for none. */
  defaultJobTemplateId?: string | null;
  /** The icon people picked. Null shows one picked from the project ID. */
  icon?: ProjectIcon | null;
  /** When the whole project is due. Null for no date. */
  dueAt?: string | null;
  /** True once the project has strings, translations or source files; the source locale is fixed. */
  sourceLocaleLocked?: boolean;
  /** By field ID. Left out by older go-svc builds. */
  customFieldValues?: CustomFieldValues;
  /** The person keeps it at the top of their own list. Only in lists. */
  isPinned?: boolean;
} & GoSvcRecord;

export type CreateProjectBody = {
  name: string;
  description?: string;
  translationContext?: string;
  teamId?: string;
  sourceLocale?: string;
  targetLocales?: string[];
  /** Starts the project from a template. Fields left out come from the template. */
  templateId?: string;
  /** Starts the project with another project's settings. Fields left out come from it. */
  copyFromProjectId?: string;
  /** Also shares the copy with the teams and people that project is shared with. */
  copyAccess?: boolean;
  /** When the whole project is due. */
  dueAt?: string;
  /** Values of the workspace's own fields, by field ID. */
  customFields?: CustomFieldValues;
};

/** A saved starting point for native projects. */
export type ProjectTemplateRecord = {
  id: string;
  name: string;
  description: string;
  sourceLocale: string;
  targetLocales: string[];
  projectDescription: string;
  translationContext: string;
  teamId: string | null;
  automaticallyGroupIdenticalStrings: boolean;
  sourceTextEditable: boolean;
  /** Older go-svc builds leave it out; treat that as off. */
  sourceReviewRequired?: boolean;
  approvedTranslationsOnSourceChange: ApprovedTranslationsOnSourceChange;
  /** Older go-svc builds leave it out; treat that as `any`. */
  deliveryRequirement?: ProjectDeliveryRequirement;
  /** How new projects' translation jobs fill strings before the model runs. */
  pretranslation: PretranslationPolicy;
  /** Highest priority first. */
  memoryIds: string[];
  /**
   * Each memory's role in new projects, by memory ID. Empty on templates saved before roles:
   * the first active native memory is then working and the rest are reference.
   */
  memoryRoles: Record<string, ProjectTemplateMemoryRole>;
  /** Highest priority first. */
  glossaryIds: string[];
  /** Copied to new projects; the create-job dialog preselects it. Null for none. */
  defaultJobTemplateId: string | null;
  /** QA checks copied to new projects. Null keeps the project default. */
  qaCheckPolicy: QaCheckPolicy | null;
  /** QA scoring copied to new projects. Null keeps the project default. */
  qaScoringPolicy: QaScoringPolicy | null;
  /** Custom placeholder regular expressions copied to new projects. */
  placeholderPatterns: string[];
  createdAt: string;
  updatedAt: string;
};

/**
 * Template fields to create or patch. `teamId: null` clears the team and
 * `defaultJobTemplateId: null` clears the default job template.
 */
export type ProjectTemplateBody = Partial<
  Omit<ProjectTemplateRecord, "id" | "createdAt" | "updatedAt">
>;

export type UpdateProjectBody = {
  name?: string;
  description?: string;
  translationContext?: string;
  teamId?: string;
  sourceLocale?: string;
  targetLocales?: string[];
  identifier?: string;
  /** False archives the project; true restores it. */
  active?: boolean;
  /** An active job template of the workspace, or null to clear it. */
  defaultJobTemplateId?: string | null;
  /** The project icon, or null to go back to the one picked from the project ID. */
  icon?: ProjectIcon | null;
  /** When the whole project is due, or null for no date. Open jobs due with it move along. */
  dueAt?: string | null;
};

export type ProjectLocaleProgressCounts = {
  total: number;
  translated: number;
  approved: number;
};

export type ProjectLocaleProgressRow = {
  locale: string;
  translationProgress: number;
  approvalProgress: number;
  words: ProjectLocaleProgressCounts;
  phrases: ProjectLocaleProgressCounts;
  lastActivityAt: string | null;
};

export type ApprovedTranslationsOnSourceChange = "stay_approved" | "needs_review";

/** The strings of a project whose source text waits for approval, on one branch. */
export type ProjectSourceReview = {
  required: boolean;
  waitingCount: number;
  /** Every string left to translate waits, so there is no translation to start. */
  blocksTranslation: boolean;
  /** Whether this person may approve source text. */
  canReview: boolean;
};

/**
 * What a translation needs before it leaves the project. `any` leaves it to each way out; the
 * review values also ask for an approval, and for finished review tasks by different people.
 */
export type ProjectDeliveryRequirement = "any" | "approved" | "one_review" | "two_reviews";

export type ProjectContentEditorBehavior = {
  automaticallyGroupIdenticalStrings: boolean;
  groupingRevision: number;
  approvedTranslationsOnSourceChange: ApprovedTranslationsOnSourceChange;
  /** Older go-svc builds leave it out; treat that as `any`. */
  deliveryRequirement?: ProjectDeliveryRequirement;
  /** Whether source text may be edited in the platform, not only in the files. */
  sourceTextEditable: boolean;
  /**
   * Whether source text waits for approval before it is translated. Older go-svc builds leave it
   * out; treat that as off.
   */
  sourceReviewRequired?: boolean;
  /** Whether this person may approve source text. */
  canReviewSource?: boolean;
  canManage: boolean;
  /** Whether this person may edit source text in the content editor now. */
  canEditSourceText: boolean;
  /** Whether this person may edit strings' tags and design links in the content editor. */
  canEditKeyDetails: boolean;
  /**
   * Whether this person may find and replace across strings. Translators may not. Older
   * go-svc builds leave it out; treat that as allowed, as they were.
   */
  canFindReplace?: boolean;
  /** How translation jobs fill strings before the model runs. */
  pretranslation: PretranslationPolicy;
  /** The project's own AI switch. Older go-svc builds leave it out; treat that as AI on. */
  aiDisabled?: boolean;
  /** The widest switch that has AI off for the project: its workspace, its team or itself. */
  aiDisabledBy?: AiDisabledBy | null;
  /** The staging pages that may show the project's drafts. Older go-svc builds leave it out. */
  livePreviewUrls?: string[];
};

/** Lets one staging page show the project's drafts for a few minutes. */
export type LivePreviewSession = {
  token: string;
  origin: string;
  expiresInSeconds: number;
};

export type ProjectContentEditorBehaviorPreview = {
  affectedOccurrences: number;
  groups: number;
};

export type ProjectFilesQuery = {
  limit?: number;
  offset?: number;
  search?: string;
  origin?: "all" | "repository" | "provider";
  resourceType?: "all" | "file" | "key";
  providerKind?: "all" | "crowdin" | "smartling" | "phrase" | "lokalise";
  locale?: string;
  syncState?: string;
  branch?: string;
};

export type WorkspaceFilesQuery = ProjectFilesQuery & {
  projectId?: string;
};

export type ProjectFileRecord = {
  origin: "repository" | "provider" | "combined";
  sourcePath: string;
  sourceHash: string | null;
  commitSha: string | null;
  workflowRunId: string | null;
  uploadedAt: string;
  storedFileId: string | null;
  metadata: GoSvcRecord;
  filename: string;
  byteSize: number | null;
  provider: GoSvcRecord | null;
  latestJob: GoSvcRecord | null;
} & GoSvcRecord;

export type WorkspaceFileRecord = ProjectFileRecord & {
  projectId: string;
  projectName: string;
};
