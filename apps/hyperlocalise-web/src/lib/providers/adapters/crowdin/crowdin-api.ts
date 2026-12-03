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
/**
 * Crowdin API v2 client for project discovery and metadata extraction.
 *
 * This module is intentionally thin: it only implements the endpoints
 * required for the TMS connector project-scan flow.  It does not
 * attempt to wrap the full Crowdin API surface.
 */

import type { ProjectFileContentEditorQueueFilter } from "@/api/routes/project/project.schema";
import {
  croqlDateRangePredicate,
  croqlLabelPredicates,
  crowdinQaCroqlByQualifier,
  type ContentEditorAdvancedQueueFilter,
  type CrowdinQaIssueQualifier,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  normalizeProviderBaseUrl,
  normalizeProviderDownloadUrl,
  requireProviderBaseUrl,
} from "@/lib/providers/shared/provider-url-safety";

const logger = createLogger("crowdin-api");

export const CROWDIN_DEFAULT_API_BASE_URL = "https://api.crowdin.com/api/v2";

export function resolveCrowdinApiBaseUrl(baseUrl?: string | null): string {
  return requireProviderBaseUrl(baseUrl, CROWDIN_DEFAULT_API_BASE_URL, "Crowdin");
}

export function normalizeCrowdinApiBaseUrl(baseUrl?: string | null): string | null {
  return normalizeProviderBaseUrl(baseUrl, CROWDIN_DEFAULT_API_BASE_URL);
}

export function crowdinAuthenticatedUserUrl(baseUrl?: string | null): string | null {
  const normalized = normalizeCrowdinApiBaseUrl(baseUrl);
  if (!normalized) {
    return null;
  }

  return `${normalized}/user`;
}

export function isCrowdinEnterpriseApiBaseUrl(baseUrl?: string | null): boolean {
  const normalized = normalizeCrowdinApiBaseUrl(baseUrl);
  if (!normalized) {
    return false;
  }

  return new URL(normalized).hostname !== "api.crowdin.com";
}

export function escapeCrowdinCroqlString(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * Soft cap for an encoded Crowdin `croql` query param.
 * Proxies and gateways often reject URLs near 8KB; keep headroom for path + other params.
 */
export const CROWDIN_CROQL_MAX_ENCODED_LENGTH = 4000;

export function getCrowdinCroqlEncodedLength(croql: string): number {
  return encodeURIComponent(croql).length;
}

export function isCrowdinCroqlWithinLimit(croql: string): boolean {
  return getCrowdinCroqlEncodedLength(croql) <= CROWDIN_CROQL_MAX_ENCODED_LENGTH;
}

export type CrowdinQueueStatusBand = "untranslated" | "needs_review" | "reviewed";

function crowdinLanguageSummaryPredicate(locale: string) {
  return `language = @language:"${locale}"`;
}

function crowdinQaPredicate(languageSummary: string, qualifier?: string) {
  const qaClause =
    qualifier && qualifier in crowdinQaCroqlByQualifier
      ? crowdinQaCroqlByQualifier[qualifier as CrowdinQaIssueQualifier]
      : "has qa issues";
  return `count of languages summary where (${languageSummary} and ${qaClause}) > 0`;
}

function crowdinMachineTranslationPredicate(languageSummary: string, qualifier?: string) {
  if (qualifier === "tm") {
    return `count of languages summary where (${languageSummary} and is translated by tm) > 0`;
  }
  if (qualifier === "mt") {
    return `count of languages summary where (${languageSummary} and is translated by mt) > 0`;
  }
  if (qualifier === "ai") {
    return `count of languages summary where (${languageSummary} and is translated by ai) > 0`;
  }
  return `count of languages summary where (${languageSummary} and is auto translated) > 0`;
}

function crowdinUnresolvedIssuePredicate(qualifier?: string) {
  if (!qualifier) {
    return "count of comments where (has unresolved issue) > 0";
  }

  return `count of comments where (has unresolved issue and issueType = "${escapeCrowdinCroqlString(qualifier)}") > 0`;
}

function crowdinQueueFilterPredicates(
  queueFilter: ProjectFileContentEditorQueueFilter | undefined,
  languageSummary: string,
  _locale: string,
  qualifier?: string,
) {
  switch (queueFilter) {
    case "untranslated":
      // Hidden strings are withheld from translators; do not list them as
      // untranslated work (Crowdin's editor keeps Hidden as its own filter).
      return [
        `count of languages summary where (${languageSummary} and is translated) = 0`,
        "not is hidden",
      ];
    case "needs_review":
      return [
        `count of languages summary where (${languageSummary} and is translated and not is approved) > 0`,
        "count of comments where (has unresolved issue) = 0",
      ];
    case "reviewed":
      return [`count of languages summary where (${languageSummary} and is approved) > 0`];
    case "has_issues":
      return [crowdinUnresolvedIssuePredicate(qualifier)];
    case "hidden":
      return ["is hidden"];
    case "not_hidden":
      return ["not is hidden"];
    case "qa_issues":
      return [crowdinQaPredicate(languageSummary, qualifier)];
    case "machine_translated":
      return [crowdinMachineTranslationPredicate(languageSummary, qualifier)];
    case "with_comments":
      return ["count of comments > 0"];
    case "all":
    default:
      return [];
  }
}

function crowdinAdvancedFilterPredicates(
  filter: ContentEditorAdvancedQueueFilter | undefined,
  languageSummary: string,
) {
  if (!filter) {
    return [];
  }

  const parts: string[] = [];
  const added = croqlDateRangePredicate("added", filter.addedFrom, filter.addedTo);
  if (added) parts.push(added);
  const updated = croqlDateRangePredicate("updated", filter.updatedFrom, filter.updatedTo);
  if (updated) parts.push(updated);
  parts.push(
    ...croqlLabelPredicates({
      includeLabelMode: filter.includeLabelMode,
      includeLabelIds: filter.includeLabelIds,
      excludeLabelMode: filter.excludeLabelMode,
      excludeLabelIds: filter.excludeLabelIds,
    }),
  );

  if (filter.stringType === "plain") parts.push("type is plain");
  if (filter.stringType === "plural") parts.push("type is plural");
  if (filter.stringType === "icu") parts.push("type is icu");
  if (filter.stringType === "asset") parts.push("type is asset");

  if (filter.translationStatus === "translated") {
    parts.push(`count of languages summary where (${languageSummary} and is translated) > 0`);
  }
  if (filter.translationStatus === "untranslated") {
    parts.push(`count of languages summary where (${languageSummary} and is translated) = 0`);
  }
  if (filter.translationStatus === "partially_translated") {
    parts.push(
      `count of languages summary where (${languageSummary} and is partially translated) > 0`,
    );
  }

  if (filter.approvalStatus === "approved") {
    parts.push(`count of languages summary where (${languageSummary} and is approved) > 0`);
  }
  if (filter.approvalStatus === "not_approved") {
    parts.push(`count of languages summary where (${languageSummary} and not is approved) > 0`);
  }
  if (filter.approvalStatus === "partially_approved") {
    parts.push(
      `count of languages summary where (${languageSummary} and is partially approved) > 0`,
    );
  }

  if (filter.qaIssues === "with") {
    parts.push(crowdinQaPredicate(languageSummary, filter.qaIssueType));
  }
  if (filter.qaIssues === "without") {
    parts.push(`count of languages summary where (${languageSummary} and has qa issues) = 0`);
  }

  if (filter.comments === "with") parts.push("count of comments > 0");
  if (filter.comments === "without") parts.push("count of comments = 0");
  if (filter.screenshots === "with") parts.push("count of screenshots > 0");
  if (filter.screenshots === "without") parts.push("count of screenshots = 0");
  if (filter.visibility === "hidden") parts.push("is hidden");
  if (filter.visibility === "visible") parts.push("not is hidden");

  return parts;
}

function crowdinStatusBandPredicate(band: CrowdinQueueStatusBand, languageSummary: string) {
  switch (band) {
    case "untranslated":
      // Sort bands keep hidden strings inside All + untranslated-first.
      return `count of languages summary where (${languageSummary} and is translated) = 0`;
    case "needs_review":
      return `count of languages summary where (${languageSummary} and is translated and not is approved) > 0`;
    case "reviewed":
      return `count of languages summary where (${languageSummary} and is approved) > 0`;
  }
}

export function buildCrowdinFileQueueCroql(input: {
  fileId?: number;
  fileIds?: readonly number[];
  targetLocale: string;
  queueFilter?: ProjectFileContentEditorQueueFilter;
  queueFilterQualifier?: string;
  advancedFilter?: ContentEditorAdvancedQueueFilter;
  search?: string;
  statusBand?: CrowdinQueueStatusBand;
}) {
  const parts: string[] = [];

  const fileIds =
    input.fileIds && input.fileIds.length > 0
      ? input.fileIds
      : input.fileId !== undefined
        ? [input.fileId]
        : [];

  if (fileIds.length === 1) {
    parts.push(`id of file = ${fileIds[0]}`);
  } else if (fileIds.length > 1) {
    parts.push(`(${fileIds.map((fileId) => `id of file = ${fileId}`).join(" or ")})`);
  }

  if (input.search?.trim()) {
    const escaped = escapeCrowdinCroqlString(input.search.trim());
    parts.push(`(identifier contains "${escaped}" or text contains "${escaped}")`);
  }

  const locale = escapeCrowdinCroqlString(input.targetLocale);
  const languageSummary = crowdinLanguageSummaryPredicate(locale);
  parts.push(
    ...crowdinQueueFilterPredicates(
      input.queueFilter,
      languageSummary,
      locale,
      input.queueFilterQualifier,
    ),
  );
  parts.push(...crowdinAdvancedFilterPredicates(input.advancedFilter, languageSummary));

  if (input.statusBand && input.statusBand !== input.queueFilter) {
    parts.push(crowdinStatusBandPredicate(input.statusBand, languageSummary));
  }

  return parts.length > 0 ? parts.join(" and ") : undefined;
}

export function buildCrowdinFileSearchCroql(fileId: number, search: string) {
  const escaped = escapeCrowdinCroqlString(search.trim());
  return `id of file = ${fileId} and (identifier contains "${escaped}" or text contains "${escaped}")`;
}

export const CROWDIN_SOURCE_STRING_BATCH_PATCH_LIMIT = 500;

export const CROWDIN_LIVE_TASK_LIST_LIMIT = 50;
export const CROWDIN_LIVE_TASK_LIST_ORDER_BY = "createdAt desc";
export const CROWDIN_RECENT_TASK_LIST_ORDER_BY = "updatedAt desc";
export const CROWDIN_PROJECT_LIST_ORDER_BY = "lastActivity desc";
export const CROWDIN_GLOSSARY_LIST_LIMIT = 25;
export const CROWDIN_GLOSSARY_LIST_ORDER_BY = "createdAt desc,name";
export const CROWDIN_SYNC_TASK_PAGE_LIMIT = 500;

export type ListCrowdinTasksOptions = {
  limit?: number;
  offset?: number;
  orderBy?: string;
  fetchAll?: boolean;
  /** Only tasks in these statuses, such as "todo" and "in_progress". */
  statuses?: readonly string[];
};

export type ListCrowdinGlossariesOptions = {
  limit?: number;
  offset?: number;
  orderBy?: string;
  filter?: string;
  userId?: number;
};

function defaultCrowdinFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return globalThis.fetch(input, init);
}

export interface CrowdinApiClientOptions {
  token: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
}

export interface CrowdinProject {
  id: number;
  name: string;
  identifier: string;
  description?: string;
  sourceLanguageId: string;
  targetLanguageIds: string[];
  webUrl: string;
  isSuspended: boolean;
  logo?: string;
  lastActivity?: string;
}

export interface CrowdinBranch {
  id: number;
  name: string;
  title: string | null;
}

export interface CrowdinProjectWithDetails extends CrowdinProject {
  branches: CrowdinBranch[];
}

export interface CrowdinDirectory {
  id: number;
  branchId: number | null;
  directoryId: number | null;
  name: string;
  title: string | null;
  exportPattern: string | null;
  path: string;
}

export interface CrowdinFile {
  id: number;
  branchId: number | null;
  directoryId: number | null;
  name: string;
  title: string | null;
  type: string;
  path: string;
  status: string;
  revisionId: number;
}

export interface CrowdinSourceFileUploadResult {
  file: CrowdinFile;
  storageId: number;
}

export interface CrowdinFileRevision {
  id: number;
  fileId: number;
  projectId: number;
  info: {
    sourceLanguageId: string;
    addedStrings: number;
    removedStrings: number;
    updatedStrings: number;
  };
}

export interface CrowdinSourceString {
  id: number;
  projectId: number;
  fileId: number | null;
  branchId: number | null;
  directoryId: number | null;
  /** Null or empty for HTML/document strings that have no key. */
  identifier: string | null;
  text: string | Record<string, string>;
  type: string;
  context: string | null;
  isHidden: boolean;
  labelIds: number[] | null;
}

export function crowdinSourceStringKey(
  sourceString: Pick<CrowdinSourceString, "id" | "identifier">,
): string {
  const identifier = sourceString.identifier?.trim();
  return identifier ? identifier : String(sourceString.id);
}

export interface CrowdinLabel {
  id: number;
  projectId: number;
  title: string;
  isSystem?: boolean;
}

export interface CrowdinScreenshotTagPosition {
  x?: number | null;
  y?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface CrowdinScreenshotTag {
  id: number;
  screenshotId: number;
  stringId: number;
  position?: CrowdinScreenshotTagPosition | null;
}

export interface CrowdinScreenshot {
  id: number;
  webUrl: string;
  name: string;
  size?: {
    width: number;
    height: number;
  } | null;
  tags?: CrowdinScreenshotTag[] | null;
}

export interface CrowdinLanguageRef {
  id: string;
  name?: string;
}

export interface CrowdinTask {
  id: number;
  projectId: number;
  type: number;
  status: string;
  title: string;
  description: string | null;
  languageId: string | null;
  sourceLanguageId?: string | null;
  targetLanguageId?: string | null;
  targetLanguages?: CrowdinLanguageRef[] | null;
  fileIds: number[] | null;
  assignees: Array<{ id: number; username: string }> | null;
  deadline: string | null;
  webUrl: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  startedAt?: string | null;
  resolvedAt?: string | null;
}

export interface CrowdinLanguageProgress {
  languageId: string;
  words: {
    total: number;
    translated: number;
    approved: number;
  };
  phrases: {
    total: number;
    translated: number;
    approved: number;
  };
  translationProgress: number;
  approvalProgress: number;
}

export interface CrowdinFileProgress extends Omit<CrowdinLanguageProgress, "languageId"> {
  fileId: number;
}

export interface CrowdinTaskDetails extends CrowdinTask {
  stringIds?: number[] | null;
}

export interface CrowdinCreateTaskAssignee {
  id: number;
  wordsCount?: number;
}

export interface CrowdinCreateTaskRequest {
  title: string;
  languageId: string;
  type: 0 | 1;
  fileIds?: number[];
  stringIds?: number[];
  branchIds?: number[];
  labelIds?: number[];
  excludeLabelIds?: number[];
  status?: "todo" | "in_progress";
  description?: string;
  splitContent?: boolean;
  skipAssignedStrings?: boolean;
  includePreTranslatedStringsOnly?: boolean;
  assignees?: CrowdinCreateTaskAssignee[];
  deadline?: string;
  startedAt?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface CrowdinPreTranslationRequest {
  languageIds: string[];
  fileIds: number[];
  method: "tm" | "mt" | "ai";
  engineId?: number;
  aiPromptId?: number;
  autoApproveOption?: "all" | "exceptAutoSubstituted" | "perfectMatchOnly" | "none";
  translateUntranslatedOnly?: boolean;
}

export interface CrowdinPreTranslation {
  identifier: string;
  status: "created" | "inProgress" | "canceled" | "failed" | "finished" | (string & {});
  progress: number;
}

export interface CrowdinProjectMember {
  id: number;
  username: string;
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
  role?: string | null;
}

export interface CrowdinLanguageTranslation {
  stringId: number;
  contentType: string;
  translationId: number | null;
  text: string | null;
  createdAt: string | null;
}

export interface CrowdinStringTranslation {
  id: number;
  text: string;
  createdAt: string;
  stringId?: number;
  languageId?: string;
}

export interface CrowdinTranslationApproval {
  id: number;
  translationId: number;
  stringId: number;
  languageId: string;
}

export interface CrowdinShortUser {
  id: number;
  username: string;
  fullName?: string | null;
}

export interface CrowdinAuthenticatedUser {
  id: number;
  username: string;
  email: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
}

export interface CrowdinStringComment {
  id: number;
  text: string;
  userId: number;
  stringId: number;
  languageId: string;
  type: string;
  issueType?: string | null;
  issueStatus?: string | null;
  resolverId?: number | null;
  resolver?: CrowdinShortUser | null;
  user?: CrowdinShortUser | null;
  resolvedAt?: string | null;
  createdAt: string;
  projectId: number;
}

export interface CrowdinTaskComment {
  id: number;
  userId: number;
  taskId: number;
  text: string;
  timeSpent?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrowdinStorage {
  id: number;
  fileName: string;
}

export interface CrowdinUploadTranslationsResult {
  projectId: number;
  storageId: number;
  languageId: string;
  fileId: number;
}

export interface CrowdinTranslationBuild {
  id: number;
  projectId: number;
  status: string;
  progress: number;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface CrowdinDownloadLink {
  url: string;
  expireIn?: string;
}

export interface CrowdinGlossary {
  id: number;
  name: string;
  description: string | null;
  createdAt?: string | null;
  languageId: string;
  languageIds: string[];
  terms: number;
  projectIds: number[];
  defaultProjectIds: number[];
  webUrl: string;
}

export interface CrowdinGlossaryTerm {
  id: number;
  userId: number;
  glossaryId: number;
  languageId: string;
  text: string;
  description: string;
  partOfSpeech: string;
  status: string;
  type: string;
  gender: string;
  note: string;
  url: string;
  conceptId: number;
  lemma: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrowdinGlossaryConceptLanguageDetails {
  languageId: string;
  userId: number;
  definition: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrowdinGlossaryConcept {
  id: number;
  userId: number;
  glossaryId: number;
  subject: string;
  definition: string;
  translatable: boolean;
  note: string;
  url: string;
  figure: string;
  languagesDetails: CrowdinGlossaryConceptLanguageDetails[];
  createdAt: string;
  updatedAt: string;
}

export type CrowdinGlossaryPatch = {
  op: "replace" | "add" | "remove";
  path: string;
  value?: unknown;
};

export type CrowdinGlossaryTermInput = {
  languageId: string;
  text: string;
  description?: string;
  partOfSpeech?: string;
  status?: string;
  type?: string;
  gender?: string;
  note?: string;
  url?: string;
  conceptId?: number;
};

export type CrowdinGlossaryConceptInput = {
  subject?: string;
  definition?: string;
  translatable?: boolean;
  note?: string;
  url?: string;
  figure?: string;
  languagesDetails?: Array<{
    languageId: string;
    definition?: string;
    note?: string;
  }>;
};

export interface CrowdinTranslationMemory {
  id: number;
  name: string;
  description: string | null;
  languageId: string;
  languageIds: string[];
  segmentsCount: number;
  projectIds: number[];
  defaultProjectIds: number[];
  webUrl: string;
}

export interface CrowdinTranslationMemorySegmentRecord {
  id: number;
  languageId: string;
  text: string;
}

export interface CrowdinTranslationMemorySegment {
  id: number;
  records: CrowdinTranslationMemorySegmentRecord[];
}

export type CrowdinWebhookEvent =
  | "file.added"
  | "file.updated"
  | "file.reverted"
  | "file.deleted"
  | "file.translated"
  | "file.approved"
  | "project.translated"
  | "project.approved"
  | "project.built"
  | "translation.updated"
  | "string.added"
  | "string.updated"
  | "string.deleted"
  | "stringComment.created"
  | "stringComment.updated"
  | "stringComment.deleted"
  | "stringComment.restored"
  | "suggestion.added"
  | "suggestion.updated"
  | "suggestion.deleted"
  | "suggestion.approved"
  | "suggestion.disapproved"
  | "task.added"
  | "task.statusChanged"
  | "task.deleted";

export interface CrowdinWebhook {
  id: number;
  projectId: number;
  name: string;
  url: string;
  events: CrowdinWebhookEvent[];
  headers: Record<string, string>;
  payload: Record<string, unknown>;
  isActive: boolean;
  requestType: "POST" | "GET";
  contentType: string;
  batchingEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CrowdinWebhookRequest {
  name: string;
  url: string;
  events: CrowdinWebhookEvent[];
  requestType: "POST";
  contentType?: "application/json";
  headers?: Record<string, string>;
  payload?: Record<string, unknown>;
  isActive?: boolean;
  batchingEnabled?: boolean;
}

export type CrowdinPatchOperation = {
  op: "replace" | "add" | "remove";
  path: string;
  value?: unknown;
};

export function crowdinTmSegmentReplaceTextOperation(
  recordId: number,
  text: string,
): CrowdinPatchOperation {
  return { op: "replace", path: `/records/${recordId}/text`, value: text };
}

export function crowdinTmSegmentRemoveRecordOperation(recordId: number): CrowdinPatchOperation {
  return { op: "remove", path: `/records/${recordId}` };
}

export interface CrowdinTmConcordanceSearchRequest {
  sourceLanguageId: string;
  targetLanguageId: string;
  autoSubstitution: boolean;
  minRelevant: number;
  expressions: string[];
}

export interface CrowdinTmConcordanceSearchResult {
  tm: {
    id: number;
    name: string;
  };
  recordId: number;
  source: string;
  target: string;
  relevant: number;
  substituted: string;
  updatedAt: string;
}

export type CrowdinAiPromptAction = "pre_translate" | "assist";

export interface CrowdinAiPromptConfig {
  mode?: string | null;
  companyDescription?: string | null;
  projectDescription?: string | null;
  audienceDescription?: string | null;
  prompt?: string | null;
}

export interface CrowdinAiPrompt {
  id: number;
  name: string;
  action: string;
  isEnabled: boolean;
  enabledProjectIds?: number[] | null;
  config?: CrowdinAiPromptConfig | null;
}

export interface CrowdinGlossaryConcordanceSearchRequest {
  sourceLanguageId: string;
  targetLanguageId: string;
  expressions: string[];
  /** Owner whose glossaries to search for org-level concordance. Defaults to the authenticated account. */
  userId?: number | null;
}

export interface CrowdinGlossaryConcordanceTerm {
  id: number;
  languageId: string;
  text: string;
  description?: string | null;
  status?: string | null;
  partOfSpeech?: string | null;
  type?: string | null;
  gender?: string | null;
  conceptId?: number | null;
}

export interface CrowdinGlossaryConcordanceSearchResult {
  glossary: {
    id: number;
    name: string;
    webUrl?: string | null;
  };
  sourceTerms: CrowdinGlossaryConcordanceTerm[];
  targetTerms: CrowdinGlossaryConcordanceTerm[];
  concept?: {
    id: number;
    subject?: string | null;
    definition?: string | null;
    url?: string | null;
    translatable?: boolean;
  } | null;
}

interface CrowdinListResponse<T> {
  data: Array<{ data: T }>;
  pagination?: {
    offset: number;
    limit: number;
  };
}

export type CrowdinSourceStringsPage = {
  strings: CrowdinSourceString[];
  offset: number;
  limit: number;
  hasMore: boolean;
  totalCount: number;
};

export type CrowdinGlossariesPage = {
  glossaries: CrowdinGlossary[];
  offset: number;
  limit: number;
  hasMore: boolean;
};

interface CrowdinGetResponse<T> {
  data: T;
}

export class CrowdinApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly responseBody: unknown,
  ) {
    super(message);
    this.name = "CrowdinApiError";
  }
}

const MAX_CROWDIN_ERROR_SUMMARY_ENTRIES = 5;
const MAX_CROWDIN_ERROR_SUMMARY_MESSAGE_LENGTH = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCrowdinErrorSummaryEntry(entry: unknown): {
  index?: number;
  code?: string;
  message?: string;
} | null {
  if (!isRecord(entry)) {
    return null;
  }

  const summary: { index?: number; code?: string; message?: string } = {};
  if (typeof entry.index === "number") {
    summary.index = entry.index;
  }

  const nestedErrors = entry.errors;
  const nestedError = Array.isArray(nestedErrors)
    ? nestedErrors.find(isRecord)?.error
    : entry.error;
  if (isRecord(nestedError) && Array.isArray(nestedError.errors)) {
    const firstDetail = nestedError.errors.find(isRecord);
    if (firstDetail && typeof firstDetail.code === "string") {
      summary.code = firstDetail.code;
    }
    if (firstDetail && typeof firstDetail.message === "string") {
      summary.message = firstDetail.message.slice(0, MAX_CROWDIN_ERROR_SUMMARY_MESSAGE_LENGTH);
    }
  }

  return Object.keys(summary).length > 0 ? summary : null;
}

/**
 * Extracts a small, provider-generated error summary from a Crowdin error
 * response body. Never includes request or translation content.
 */
export function extractCrowdinApiErrorSummary(responseBody: unknown): {
  code?: string | number;
  message?: string;
  errors?: Array<{ index?: number; code?: string; message?: string }>;
} | null {
  if (!isRecord(responseBody)) {
    return null;
  }

  const summary: {
    code?: string | number;
    message?: string;
    errors?: Array<{ index?: number; code?: string; message?: string }>;
  } = {};

  const error = responseBody.error;
  if (isRecord(error)) {
    if (typeof error.code === "string" || typeof error.code === "number") {
      summary.code = error.code;
    }
    if (typeof error.message === "string") {
      summary.message = error.message.slice(0, MAX_CROWDIN_ERROR_SUMMARY_MESSAGE_LENGTH);
    }
  }

  if (Array.isArray(responseBody.errors)) {
    const entries = responseBody.errors
      .slice(0, MAX_CROWDIN_ERROR_SUMMARY_ENTRIES)
      .map(readCrowdinErrorSummaryEntry)
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
    if (entries.length > 0) {
      summary.errors = entries;
    }
  }

  return Object.keys(summary).length > 0 ? summary : null;
}

export class CrowdinApiClient {
  private readonly token: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly signal?: AbortSignal;

  constructor(options: CrowdinApiClientOptions) {
    this.token = options.token;
    this.baseUrl = resolveCrowdinApiBaseUrl(options.baseUrl);
    this.fetchFn = options.fetchFn ?? defaultCrowdinFetch;
    this.signal = options.signal;
  }

  /**
   * List all accessible projects, following pagination automatically.
   */
  async getAuthenticatedUser(): Promise<CrowdinAuthenticatedUser> {
    const response = await this.get<CrowdinGetResponse<CrowdinAuthenticatedUser>>("/user");
    return response.data;
  }

  /**
   * List all accessible projects, following pagination automatically.
   */
  async listProjects(): Promise<CrowdinProject[]> {
    const projects: CrowdinProject[] = [];
    let offset = 0;
    const limit = 500;
    const orderBy = encodeURIComponent(CROWDIN_PROJECT_LIST_ORDER_BY);

    while (true) {
      const response = await this.get<CrowdinListResponse<CrowdinProject>>(
        `/projects?limit=${limit}&offset=${offset}&orderBy=${orderBy}`,
      );

      const page = response.data.map((item) => item.data);
      projects.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
    }

    return projects;
  }

  /**
   * Get a single project by its numeric Crowdin identifier.
   */
  async getProject(projectId: number): Promise<CrowdinProject> {
    const response = await this.get<CrowdinGetResponse<CrowdinProject>>(`/projects/${projectId}`);
    return response.data;
  }

  /**
   * List branches for a given project, following pagination automatically.
   */
  async listBranches(projectId: number): Promise<CrowdinBranch[]> {
    const branches: CrowdinBranch[] = [];
    let offset = 0;
    const limit = 500;

    while (true) {
      const response = await this.get<CrowdinListResponse<CrowdinBranch>>(
        `/projects/${projectId}/branches?limit=${limit}&offset=${offset}`,
      );
      const page = response.data.map((item) => item.data);
      branches.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
    }

    return branches;
  }

  /**
   * List directories for a given project, optionally filtered by branch.
   */
  async listDirectories(projectId: number, branchId?: number): Promise<CrowdinDirectory[]> {
    const directories: CrowdinDirectory[] = [];
    let offset = 0;
    const limit = 500;

    const branchParam = branchId !== undefined ? `&branchId=${branchId}` : "";

    while (true) {
      const response = await this.get<CrowdinListResponse<CrowdinDirectory>>(
        `/projects/${projectId}/directories?limit=${limit}&offset=${offset}${branchParam}`,
      );
      const page = response.data.map((item) => item.data);
      directories.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
    }

    return directories;
  }

  /**
   * List source files for a given project, optionally filtered by branch or directory.
   */
  async listFiles(
    projectId: number,
    branchId?: number,
    directoryId?: number,
  ): Promise<CrowdinFile[]> {
    const files: CrowdinFile[] = [];
    let offset = 0;
    const limit = 500;

    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (branchId !== undefined) params.append("branchId", String(branchId));
    if (directoryId !== undefined) params.append("directoryId", String(directoryId));

    while (true) {
      const response = await this.get<CrowdinListResponse<CrowdinFile>>(
        `/projects/${projectId}/files?${params.toString()}`,
      );
      const page = response.data.map((item) => item.data);
      files.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
      params.set("offset", String(offset));
    }

    return files;
  }

  async addDirectory(
    projectId: number,
    input: { name: string; branchId?: number | null; directoryId?: number | null },
  ): Promise<CrowdinDirectory> {
    const response = await this.post<CrowdinGetResponse<CrowdinDirectory>>(
      `/projects/${projectId}/directories`,
      {
        name: input.name,
        ...(input.directoryId ? { directoryId: input.directoryId } : {}),
        ...(!input.directoryId && input.branchId ? { branchId: input.branchId } : {}),
      },
    );

    return response.data;
  }

  async addSourceFile(
    projectId: number,
    input: {
      storageId: number;
      name: string;
      branchId?: number | null;
      directoryId?: number | null;
    },
  ): Promise<CrowdinFile> {
    const response = await this.post<CrowdinGetResponse<CrowdinFile>>(
      `/projects/${projectId}/files`,
      {
        storageId: input.storageId,
        name: input.name,
        ...(input.directoryId ? { directoryId: input.directoryId } : {}),
        ...(!input.directoryId && input.branchId ? { branchId: input.branchId } : {}),
      },
    );

    return response.data;
  }

  async updateSourceFile(
    projectId: number,
    fileId: number,
    input: { storageId: number; name: string },
  ): Promise<CrowdinFile> {
    const response = await this.put<CrowdinGetResponse<CrowdinFile>>(
      `/projects/${projectId}/files/${fileId}`,
      {
        storageId: input.storageId,
        name: input.name,
        updateOption: "keep_translations_and_approvals",
      },
    );

    return response.data;
  }

  /**
   * List revisions for a given source file.
   */
  async listFileRevisions(projectId: number, fileId: number): Promise<CrowdinFileRevision[]> {
    const revisions: CrowdinFileRevision[] = [];
    let offset = 0;
    const limit = 500;

    while (true) {
      const response = await this.get<CrowdinListResponse<CrowdinFileRevision>>(
        `/projects/${projectId}/files/${fileId}/revisions?limit=${limit}&offset=${offset}`,
      );
      const page = response.data.map((item) => item.data);
      revisions.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
    }

    return revisions;
  }

  async listLabels(projectId: number): Promise<CrowdinLabel[]> {
    return this.listPaginated<CrowdinLabel>(`/projects/${projectId}/labels`);
  }

  async listScreenshots(
    projectId: number,
    options?: {
      stringIds?: number[];
      maxItems?: number;
    },
  ): Promise<CrowdinScreenshot[]> {
    const screenshots: CrowdinScreenshot[] = [];
    let offset = 0;
    const pageLimit = 25;

    while (true) {
      const remaining =
        options?.maxItems === undefined
          ? pageLimit
          : Math.max(options.maxItems - screenshots.length, 0);
      if (options?.maxItems !== undefined && remaining === 0) {
        break;
      }

      const params = new URLSearchParams({
        limit: String(Math.min(remaining, pageLimit)),
        offset: String(offset),
      });
      if (options?.stringIds?.length) {
        params.set("stringIds", options.stringIds.join(","));
      }

      const response = await this.get<CrowdinListResponse<CrowdinScreenshot>>(
        `/projects/${projectId}/screenshots?${params.toString()}`,
      );
      const page = response.data.map((item) => item.data);
      screenshots.push(...page);

      if (
        page.length < Math.min(remaining, pageLimit) ||
        (options?.maxItems !== undefined && screenshots.length >= options.maxItems)
      ) {
        break;
      }

      offset += page.length;
    }

    if (options?.maxItems !== undefined && screenshots.length > options.maxItems) {
      return screenshots.slice(0, options.maxItems);
    }

    return screenshots;
  }

  /**
   * List source strings for a given project.
   *
   * Supported filters: `fileId`, `taskId`, or `croql` (mutually exclusive with each other).
   */
  async listSourceStrings(
    projectId: number,
    options?: {
      fileId?: number;
      taskId?: number;
      croql?: string;
      maxItems?: number;
      startOffset?: number;
    },
  ): Promise<CrowdinSourceString[]> {
    const strings: CrowdinSourceString[] = [];
    let offset = options?.startOffset ?? 0;

    while (true) {
      const remaining =
        options?.maxItems === undefined ? 500 : Math.max(options.maxItems - strings.length, 0);
      if (options?.maxItems !== undefined && remaining === 0) {
        break;
      }

      const page = await this.listSourceStringsPage(projectId, {
        fileId: options?.fileId,
        taskId: options?.taskId,
        croql: options?.croql,
        offset,
        limit: options?.maxItems === undefined ? 500 : Math.min(remaining, 500),
      });

      strings.push(...page.strings);

      if (
        !page.hasMore ||
        (options?.maxItems !== undefined && strings.length >= options.maxItems)
      ) {
        break;
      }

      offset += page.strings.length;
    }

    if (options?.maxItems !== undefined && strings.length > options.maxItems) {
      return strings.slice(0, options.maxItems);
    }

    return strings;
  }

  /**
   * Fetch a single source string by Crowdin numeric ID.
   *
   * Crowdin CROQL cannot filter by string id — use this instead of `croql: "id = …"`.
   */
  async getSourceString(projectId: number, stringId: number): Promise<CrowdinSourceString | null> {
    try {
      const response = await this.get<CrowdinGetResponse<CrowdinSourceString>>(
        `/projects/${projectId}/strings/${stringId}`,
      );
      return response.data;
    } catch (error) {
      if (error instanceof CrowdinApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Bulk-update source string fields via JSON Patch.
   *
   * Crowdin documents replace on `/{stringId}/isHidden`. Requests larger than
   * {@link CROWDIN_SOURCE_STRING_BATCH_PATCH_LIMIT} are sent in chunks.
   *
   * @see https://support.crowdin.com/developer/api/v2/#operation/api.projects.strings.batchPatch
   */
  async batchUpdateSourceStrings(
    projectId: number,
    operations: CrowdinPatchOperation[],
  ): Promise<CrowdinSourceString[]> {
    if (operations.length === 0) {
      return [];
    }

    const updated: CrowdinSourceString[] = [];
    for (
      let index = 0;
      index < operations.length;
      index += CROWDIN_SOURCE_STRING_BATCH_PATCH_LIMIT
    ) {
      const chunk = operations.slice(index, index + CROWDIN_SOURCE_STRING_BATCH_PATCH_LIMIT);
      const response = await this.patch<CrowdinListResponse<CrowdinSourceString>>(
        `/projects/${projectId}/strings`,
        chunk,
      );
      updated.push(...(response.data ?? []).map((item) => item.data));
    }

    return updated;
  }

  async batchSetSourceStringsHidden(
    projectId: number,
    stringIds: number[],
    isHidden: boolean,
  ): Promise<CrowdinSourceString[]> {
    const uniqueIds = [...new Set(stringIds)];
    if (uniqueIds.length === 0) {
      return [];
    }

    return this.batchUpdateSourceStrings(
      projectId,
      uniqueIds.map((stringId) => ({
        op: "replace" as const,
        path: `/${stringId}/isHidden`,
        value: isHidden,
      })),
    );
  }

  async getSourceStringsByIds(
    projectId: number,
    stringIds: number[],
  ): Promise<CrowdinSourceString[]> {
    const uniqueIds = [...new Set(stringIds)];
    if (uniqueIds.length === 0) {
      return [];
    }

    const results = await mapWithConcurrency(uniqueIds, 10, async (stringId) =>
      this.getSourceString(projectId, stringId),
    );

    return results.filter((string): string is CrowdinSourceString => string !== null);
  }

  async listSourceStringsPage(
    projectId: number,
    options: {
      fileId?: number;
      taskId?: number;
      croql?: string;
      offset: number;
      limit: number;
    },
  ): Promise<CrowdinSourceStringsPage> {
    const pageLimit = Math.min(Math.max(options.limit, 1), 500);
    // Crowdin rejects limit > 500. For max-sized pages, request exactly 500 and infer hasMore
    // from a full page. Smaller pages over-fetch by one to distinguish exact page fills.
    const requestLimit = pageLimit < 500 ? pageLimit + 1 : pageLimit;
    const params = new URLSearchParams({
      limit: String(requestLimit),
      offset: String(options.offset),
    });

    if (options.fileId !== undefined) {
      params.append("fileId", String(options.fileId));
    }
    if (options.taskId !== undefined) {
      params.append("taskId", String(options.taskId));
    }
    if (options.croql) {
      params.append("croql", options.croql);
    }

    const response = await this.get<CrowdinListResponse<CrowdinSourceString>>(
      `/projects/${projectId}/strings?${params.toString()}`,
    );
    const page = response.data.map((item) => item.data);
    const hasMore = page.length >= requestLimit;
    const strings = page.length > pageLimit ? page.slice(0, pageLimit) : page;
    const totalCount = hasMore
      ? options.offset + strings.length + 1
      : options.offset + strings.length;

    return {
      strings,
      offset: options.offset,
      limit: pageLimit,
      hasMore,
      totalCount,
    };
  }

  /**
   * List string comments for a set of strings, chunking requests to stay within API limits.
   */
  async listStringCommentsForStrings(
    projectId: number,
    stringIds: number[],
    filter: {
      type?: "comment" | "issue";
      issueStatus?: "resolved" | "unresolved";
      targetLanguageId?: string;
    },
  ): Promise<CrowdinStringComment[]> {
    const comments: CrowdinStringComment[] = [];

    for (let index = 0; index < stringIds.length; index += 25) {
      const chunk = stringIds.slice(index, index + 25);
      const chunkResults = await Promise.all(
        chunk.map((stringId) =>
          this.listStringComments(projectId, {
            stringId,
            type: filter.type,
            issueStatus: filter.issueStatus,
            targetLanguageId: filter.targetLanguageId,
          }),
        ),
      );

      for (const page of chunkResults) {
        comments.push(...page);
      }
    }

    return comments;
  }

  /**
   * List tasks for a given project.
   *
   * Live list views request a single page of the newest tasks. Sync passes
   * `fetchAll: true` to paginate through the full task history.
   */
  async listTasks(projectId: number, options?: ListCrowdinTasksOptions): Promise<CrowdinTask[]> {
    const fetchAll = options?.fetchAll ?? false;
    const limit =
      options?.limit ?? (fetchAll ? CROWDIN_SYNC_TASK_PAGE_LIMIT : CROWDIN_LIVE_TASK_LIST_LIMIT);
    const orderBy = options?.orderBy ?? (fetchAll ? undefined : CROWDIN_LIVE_TASK_LIST_ORDER_BY);
    const tasks: CrowdinTask[] = [];
    let offset = options?.offset ?? 0;
    const statusParam = options?.statuses?.length
      ? `&status=${encodeURIComponent(options.statuses.join(","))}`
      : "";

    while (true) {
      const orderParam = orderBy ? `&orderBy=${encodeURIComponent(orderBy)}` : "";
      const response = await this.get<CrowdinListResponse<CrowdinTask>>(
        `/projects/${projectId}/tasks?limit=${limit}&offset=${offset}${orderParam}${statusParam}`,
      );
      const page = response.data.map((item) => item.data);
      tasks.push(...page);

      if (!fetchAll || page.length < limit) {
        break;
      }

      offset += limit;
    }

    return tasks;
  }

  /**
   * List tasks assigned to the authenticated user, optionally scoped to a project.
   */
  async listUserTasks(
    options?: { projectId?: number } & ListCrowdinTasksOptions,
  ): Promise<CrowdinTask[]> {
    const fetchAll = options?.fetchAll ?? false;
    const limit =
      options?.limit ?? (fetchAll ? CROWDIN_SYNC_TASK_PAGE_LIMIT : CROWDIN_LIVE_TASK_LIST_LIMIT);
    const orderBy = options?.orderBy ?? (fetchAll ? undefined : CROWDIN_LIVE_TASK_LIST_ORDER_BY);
    const tasks: CrowdinTask[] = [];
    let offset = options?.offset ?? 0;
    const projectParam = options?.projectId !== undefined ? `&projectId=${options.projectId}` : "";

    while (true) {
      const orderParam = orderBy ? `&orderBy=${encodeURIComponent(orderBy)}` : "";
      const response = await this.get<CrowdinListResponse<CrowdinTask>>(
        `/user/tasks?limit=${limit}&offset=${offset}${projectParam}${orderParam}`,
      );
      const page = response.data.map((item) => item.data);
      tasks.push(...page);

      if (!fetchAll || page.length < limit) {
        break;
      }

      offset += limit;
    }

    return tasks;
  }

  /**
   * Get a single task by identifier.
   */
  async getTask(projectId: number, taskId: number): Promise<CrowdinTaskDetails> {
    const response = await this.get<CrowdinGetResponse<CrowdinTaskDetails>>(
      `/projects/${projectId}/tasks/${taskId}`,
    );
    return response.data;
  }

  async addTask(projectId: number, request: CrowdinCreateTaskRequest): Promise<CrowdinTaskDetails> {
    const response = await this.post<CrowdinGetResponse<CrowdinTaskDetails>>(
      `/projects/${projectId}/tasks`,
      request,
    );
    return response.data;
  }

  async deleteTask(projectId: number, taskId: number): Promise<void> {
    await this.delete(`/projects/${projectId}/tasks/${taskId}`);
  }

  async listProjectMembers(projectId: number): Promise<CrowdinProjectMember[]> {
    return this.listPaginated<CrowdinProjectMember>(`/projects/${projectId}/members`);
  }

  async editTask(
    projectId: number,
    taskId: number,
    patches: Array<{ op: "replace" | "add" | "remove"; path: string; value?: unknown }>,
  ): Promise<CrowdinTaskDetails> {
    const response = await this.patch<CrowdinGetResponse<CrowdinTaskDetails>>(
      `/projects/${projectId}/tasks/${taskId}`,
      patches,
    );
    return response.data;
  }

  async editTaskDescription(
    projectId: number,
    taskId: number,
    description: string,
  ): Promise<CrowdinTaskDetails> {
    return this.editTask(projectId, taskId, [
      { op: "replace", path: "/description", value: description },
    ]);
  }

  async editTaskFields(
    projectId: number,
    taskId: number,
    fields: {
      title?: string;
      description?: string | null;
      assigneeExternalUserIds?: string[];
    },
  ): Promise<CrowdinTaskDetails> {
    const patches: Array<{ op: "replace"; path: string; value: unknown }> = [];

    if (fields.title !== undefined) {
      patches.push({ op: "replace", path: "/title", value: fields.title });
    }
    if (fields.description !== undefined) {
      patches.push({
        op: "replace",
        path: "/description",
        value: fields.description ?? "",
      });
    }
    if (fields.assigneeExternalUserIds !== undefined) {
      const assignees: Array<{ id: number }> = [];
      for (const externalUserId of fields.assigneeExternalUserIds) {
        const trimmed = externalUserId.trim();
        if (!/^[1-9]\d*$/.test(trimmed)) {
          throw new Error("invalid_crowdin_assignee_id");
        }
        const id = Number(trimmed);
        if (!Number.isSafeInteger(id) || String(id) !== trimmed) {
          throw new Error("invalid_crowdin_assignee_id");
        }
        assignees.push({ id });
      }
      patches.push({ op: "replace", path: "/assignees", value: assignees });
    }

    if (patches.length === 0) {
      return this.getTask(projectId, taskId);
    }

    return this.editTask(projectId, taskId, patches);
  }

  async listTaskComments(projectId: number, taskId: number): Promise<CrowdinTaskComment[]> {
    return this.listPaginated<CrowdinTaskComment>(
      `/projects/${projectId}/tasks/${taskId}/comments`,
    );
  }

  async listStringComments(
    projectId: number,
    options?: {
      stringId?: number;
      type?: "comment" | "issue";
      issueStatus?: "resolved" | "unresolved";
      targetLanguageId?: string;
    },
  ): Promise<CrowdinStringComment[]> {
    const params = new URLSearchParams();
    if (options?.stringId) {
      params.set("stringId", String(options.stringId));
    }
    if (options?.type) {
      params.set("type", options.type);
    }
    if (options?.issueStatus) {
      params.set("issueStatus", options.issueStatus);
    }
    if (options?.targetLanguageId) {
      params.set("targetLanguageId", options.targetLanguageId);
    }

    const query = params.toString();
    const path = query
      ? `/projects/${projectId}/comments?${query}`
      : `/projects/${projectId}/comments`;

    return this.listPaginated<CrowdinStringComment>(path);
  }

  async addStringComment(
    projectId: number,
    request: {
      text: string;
      stringId: number;
      targetLanguageId: string;
      type: "comment" | "issue";
      issueType?: string;
    },
  ): Promise<CrowdinStringComment> {
    const response = await this.post<CrowdinGetResponse<CrowdinStringComment>>(
      `/projects/${projectId}/comments`,
      request,
    );
    return response.data;
  }

  async editStringComment(
    projectId: number,
    commentId: number,
    operations: CrowdinPatchOperation[],
  ): Promise<CrowdinStringComment> {
    const response = await this.patch<CrowdinGetResponse<CrowdinStringComment>>(
      `/projects/${projectId}/comments/${commentId}`,
      operations,
    );
    return response.data;
  }

  /**
   * Search translation memory concordance for source expressions.
   */
  async concordanceSearch(
    projectId: number,
    input: CrowdinTmConcordanceSearchRequest,
  ): Promise<CrowdinTmConcordanceSearchResult[]> {
    const response = await this.post<CrowdinListResponse<CrowdinTmConcordanceSearchResult>>(
      `/projects/${projectId}/tms/concordance`,
      {
        sourceLanguageId: input.sourceLanguageId,
        targetLanguageId: input.targetLanguageId,
        autoSubstitution: input.autoSubstitution,
        minRelevant: input.minRelevant,
        expressions: input.expressions,
      },
    );

    return response.data.map((item) => item.data);
  }

  /**
   * Search glossary concordance for source expressions within a Crowdin project.
   */
  async glossaryConcordanceSearch(
    projectId: number,
    input: CrowdinGlossaryConcordanceSearchRequest,
  ): Promise<CrowdinGlossaryConcordanceSearchResult[]> {
    const response = await this.post<CrowdinListResponse<CrowdinGlossaryConcordanceSearchResult>>(
      `/projects/${projectId}/glossaries/concordance`,
      {
        sourceLanguageId: input.sourceLanguageId,
        targetLanguageId: input.targetLanguageId,
        expressions: input.expressions,
      },
    );

    return response.data.map((item) => item.data);
  }

  /**
   * Search glossary concordance across organization glossaries (not project-scoped).
   *
   * @see https://support.crowdin.com/developer/api/v2/#operation/api.glossaries.concordance.post
   */
  async organizationGlossaryConcordanceSearch(
    input: CrowdinGlossaryConcordanceSearchRequest,
  ): Promise<CrowdinGlossaryConcordanceSearchResult[]> {
    const response = await this.post<CrowdinListResponse<CrowdinGlossaryConcordanceSearchResult>>(
      `/glossaries/concordance`,
      {
        sourceLanguageId: input.sourceLanguageId,
        targetLanguageId: input.targetLanguageId,
        expressions: input.expressions,
        ...(input.userId !== undefined ? { userId: input.userId } : {}),
      },
    );

    return response.data.map((item) => item.data);
  }

  /**
   * List language-scoped translations for a project.
   */
  async listLanguageTranslations(
    projectId: number,
    languageId: string,
    options?: { fileId?: number; stringIds?: number[] },
  ): Promise<CrowdinLanguageTranslation[]> {
    const translations: CrowdinLanguageTranslation[] = [];
    let offset = 0;
    const limit = 500;

    while (true) {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      });
      if (options?.fileId !== undefined) {
        params.append("fileId", String(options.fileId));
      }
      if (options?.stringIds?.length) {
        params.append("stringIds", options.stringIds.join(","));
      }

      const response = await this.get<CrowdinListResponse<CrowdinLanguageTranslation>>(
        `/projects/${projectId}/languages/${languageId}/translations?${params.toString()}`,
      );
      const page = response.data.map((item) => item.data);
      translations.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
    }

    return translations;
  }

  /**
   * List string translations for a specific string and language.
   */
  async listStringTranslations(
    projectId: number,
    stringId: number,
    languageId: string,
  ): Promise<CrowdinStringTranslation[]> {
    const translations: CrowdinStringTranslation[] = [];
    let offset = 0;
    const limit = 500;

    while (true) {
      const params = new URLSearchParams({
        stringId: String(stringId),
        languageId,
        limit: String(limit),
        offset: String(offset),
      });
      const response = await this.get<CrowdinListResponse<CrowdinStringTranslation>>(
        `/projects/${projectId}/translations?${params.toString()}`,
      );
      const page = response.data.map((item) => item.data);
      translations.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
    }

    return translations;
  }

  async addTranslation(
    projectId: number,
    request: {
      stringId: number;
      languageId: string;
      text: string;
    },
  ): Promise<CrowdinStringTranslation> {
    const response = await this.post<CrowdinGetResponse<CrowdinStringTranslation>>(
      `/projects/${projectId}/translations`,
      request,
    );
    return response.data;
  }

  async updateTranslation(
    projectId: number,
    translationId: number,
    text: string,
  ): Promise<CrowdinStringTranslation> {
    const response = await this.patch<CrowdinListResponse<CrowdinStringTranslation>>(
      `/projects/${projectId}/translations`,
      [{ op: "replace", path: `/${translationId}`, value: { text } }],
    );
    const updatedTranslation = response.data[0]?.data;
    if (!updatedTranslation) {
      throw new CrowdinApiError("Crowdin translation update returned no data", 502, response);
    }

    return updatedTranslation;
  }

  async removeTranslation(projectId: number, translationId: number): Promise<void> {
    await this.delete(`/projects/${projectId}/translations/${translationId}`);
  }

  async removeTranslationApproval(projectId: number, approvalId: number): Promise<void> {
    await this.delete(`/projects/${projectId}/approvals/${approvalId}`);
  }

  async replaceApprovedTranslation(
    projectId: number,
    request: {
      translationId: number;
      stringId: number;
      languageId: string;
      text: string;
    },
  ): Promise<CrowdinStringTranslation> {
    const response = await this.patch<CrowdinListResponse<CrowdinStringTranslation>>(
      `/projects/${projectId}/translations`,
      [
        { op: "remove", path: `/${request.translationId}` },
        {
          op: "add",
          path: "/-",
          value: {
            stringId: request.stringId,
            languageId: request.languageId,
            text: request.text,
          },
        },
      ],
    );
    const replacedTranslation = response.data
      .map((item) => item.data)
      .findLast((translation) => translation.text === request.text);
    if (!replacedTranslation) {
      throw new CrowdinApiError("Crowdin translation replace returned no data", 502, response);
    }

    return replacedTranslation;
  }

  async getTranslation(
    projectId: number,
    translationId: number,
  ): Promise<CrowdinStringTranslation> {
    const response = await this.get<CrowdinGetResponse<CrowdinStringTranslation>>(
      `/projects/${projectId}/translations/${translationId}`,
    );
    return response.data;
  }

  /**
   * List translation approvals.
   *
   * When `languageId` is set, Crowdin requires `fileId` or `stringId` in the same request.
   */
  async listTranslationApprovals(
    projectId: number,
    languageId?: string,
    options?: { fileId?: number; stringId?: number },
  ): Promise<CrowdinTranslationApproval[]> {
    const approvals: CrowdinTranslationApproval[] = [];
    let offset = 0;
    const limit = 500;

    while (true) {
      const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (languageId) {
        params.append("languageId", languageId);
      }
      if (options?.fileId !== undefined) {
        params.append("fileId", String(options.fileId));
      }
      if (options?.stringId !== undefined) {
        params.append("stringId", String(options.stringId));
      }

      const response = await this.get<CrowdinListResponse<CrowdinTranslationApproval>>(
        `/projects/${projectId}/approvals?${params.toString()}`,
      );
      const page = response.data.map((item) => item.data);
      approvals.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
    }

    return approvals;
  }

  /**
   * List approvals for task/file strings, scoping requests by file or string identifiers.
   */
  async listTranslationApprovalsForSourceStrings(
    projectId: number,
    languageId: string,
    sourceStrings: Array<Pick<CrowdinSourceString, "id" | "fileId">>,
  ): Promise<CrowdinTranslationApproval[]> {
    if (sourceStrings.length === 0) {
      return [];
    }

    const fileIds = [
      ...new Set(
        sourceStrings
          .map((sourceString) => sourceString.fileId)
          .filter((fileId): fileId is number => fileId != null),
      ),
    ];

    if (fileIds.length > 0) {
      const approvals: CrowdinTranslationApproval[] = [];
      for (const fileId of fileIds) {
        approvals.push(...(await this.listTranslationApprovals(projectId, languageId, { fileId })));
      }
      return approvals;
    }

    const stringIds = sourceStrings.map((sourceString) => sourceString.id);
    const approvals: CrowdinTranslationApproval[] = [];
    for (let index = 0; index < stringIds.length; index += 25) {
      const chunk = stringIds.slice(index, index + 25);
      const chunkResults = await Promise.all(
        chunk.map((stringId) => this.listTranslationApprovals(projectId, languageId, { stringId })),
      );
      for (const page of chunkResults) {
        approvals.push(...page);
      }
    }
    return approvals;
  }

  /**
   * Upload file bytes to Crowdin storage.
   */
  async addStorage(input: { fileName: string; content: Uint8Array; contentType?: string }) {
    const url = `${this.baseUrl}/storages`;
    this.logRequest("POST", url);
    const response = await this.fetchFn(
      url,
      this.fetchInit({
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": input.contentType ?? "application/octet-stream",
          "Crowdin-API-FileName": encodeURIComponent(input.fileName),
        },
        body: input.content as BodyInit,
      }),
    );

    if (!response.ok) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = await response.text().catch(() => null);
      }

      throw new CrowdinApiError(
        `Crowdin API returned HTTP ${response.status} for /storages`,
        response.status,
        body,
      );
    }

    const payload = (await response.json()) as CrowdinGetResponse<CrowdinStorage>;
    return payload.data;
  }

  /**
   * Import uploaded storage content as translations for a language.
   */
  async uploadTranslations(
    projectId: number,
    languageId: string,
    input: {
      storageId: number;
      fileId: number;
      autoApproveImported?: boolean;
    },
  ): Promise<CrowdinUploadTranslationsResult> {
    const response = await this.post<CrowdinGetResponse<CrowdinUploadTranslationsResult>>(
      `/projects/${projectId}/translations/${languageId}`,
      {
        storageId: input.storageId,
        fileId: input.fileId,
        autoApproveImported: input.autoApproveImported ?? true,
      },
    );
    return response.data;
  }

  /**
   * Start an async project translation build.
   */
  async buildProjectTranslation(
    projectId: number,
    input?: { targetLanguageIds?: string[]; exportApprovedOnly?: boolean },
  ): Promise<CrowdinTranslationBuild> {
    const response = await this.post<CrowdinGetResponse<CrowdinTranslationBuild>>(
      `/projects/${projectId}/translations/builds`,
      {
        skipUntranslatedStrings: false,
        skipUntranslatedFiles: false,
        exportApprovedOnly: input?.exportApprovedOnly ?? false,
        targetLanguageIds: input?.targetLanguageIds,
      },
    );
    return response.data;
  }

  /**
   * Start an async pre-translation of files with translation memory, a machine translation
   * engine, or an AI prompt.
   */
  async applyPreTranslation(
    projectId: number,
    request: CrowdinPreTranslationRequest,
  ): Promise<CrowdinPreTranslation> {
    const response = await this.post<CrowdinGetResponse<CrowdinPreTranslation>>(
      `/projects/${projectId}/pre-translations`,
      request,
    );
    return response.data;
  }

  async getPreTranslationStatus(
    projectId: number,
    preTranslationId: string,
  ): Promise<CrowdinPreTranslation> {
    const response = await this.get<CrowdinGetResponse<CrowdinPreTranslation>>(
      `/projects/${projectId}/pre-translations/${encodeURIComponent(preTranslationId)}`,
    );
    return response.data;
  }

  /**
   * Check status of an async translation build.
   */
  async getTranslationBuildStatus(
    projectId: number,
    buildId: number,
  ): Promise<CrowdinTranslationBuild> {
    const response = await this.get<CrowdinGetResponse<CrowdinTranslationBuild>>(
      `/projects/${projectId}/translations/builds/${buildId}`,
    );
    return response.data;
  }

  /**
   * Get a download link for a completed translation build.
   */
  async downloadTranslationBuild(projectId: number, buildId: number): Promise<CrowdinDownloadLink> {
    const response = await this.get<CrowdinGetResponse<CrowdinDownloadLink>>(
      `/projects/${projectId}/translations/builds/${buildId}/download`,
    );
    return response.data;
  }

  /**
   * Build one file in one target language and return a temporary download link.
   * Untranslated strings are left out, so the import never mistakes source text for a translation.
   */
  async buildFileTranslation(
    projectId: number,
    fileId: number,
    input: { targetLanguageId: string; exportApprovedOnly?: boolean },
  ): Promise<CrowdinDownloadLink> {
    const response = await this.post<CrowdinGetResponse<CrowdinDownloadLink>>(
      `/projects/${projectId}/translations/builds/files/${fileId}`,
      {
        targetLanguageId: input.targetLanguageId,
        exportApprovedOnly: input.exportApprovedOnly ?? false,
        skipUntranslatedStrings: true,
      },
    );
    return response.data;
  }

  /**
   * Get a temporary download link for a source file.
   */
  async downloadFile(projectId: number, fileId: number): Promise<CrowdinDownloadLink> {
    const response = await this.get<CrowdinGetResponse<CrowdinDownloadLink>>(
      `/projects/${projectId}/files/${fileId}/download`,
    );
    return response.data;
  }

  /**
   * Export strings for a task and return a download link when available.
   */
  async exportTaskStrings(projectId: number, taskId: number): Promise<CrowdinDownloadLink | null> {
    const url = `${this.baseUrl}/projects/${projectId}/tasks/${taskId}/exports`;
    this.logRequest("POST", url);
    const response = await this.fetchFn(
      url,
      this.fetchInit({
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: "",
      }),
    );

    if (response.status === 204) {
      return null;
    }

    if (!response.ok) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = await response.text().catch(() => null);
      }

      throw new CrowdinApiError(
        `Crowdin API returned HTTP ${response.status} for /projects/${projectId}/tasks/${taskId}/exports`,
        response.status,
        body,
      );
    }

    const payload = (await response.json()) as CrowdinGetResponse<CrowdinDownloadLink>;
    return payload.data;
  }

  /**
   * Download content from a Crowdin-provided URL.
   */
  async downloadUrl(url: string): Promise<Uint8Array> {
    const safeUrl = normalizeProviderDownloadUrl(url);
    if (!safeUrl) {
      throw new CrowdinApiError("Crowdin download URL is invalid or unsafe", 400, null);
    }

    this.logRequest("GET", safeUrl);
    const response = await this.fetchFn(safeUrl, this.fetchInit({ method: "GET" }));
    if (!response.ok) {
      throw new CrowdinApiError(
        `Crowdin download returned HTTP ${response.status}`,
        response.status,
        null,
      );
    }

    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
  }

  /**
   * Poll a translation build until it finishes or fails.
   */
  async waitForTranslationBuild(
    projectId: number,
    buildId: number,
    options?: { maxAttempts?: number; delayMs?: number },
  ): Promise<CrowdinTranslationBuild> {
    const maxAttempts = options?.maxAttempts ?? 90;
    const delayMs = options?.delayMs ?? 2000;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const build = await this.getTranslationBuildStatus(projectId, buildId);
      if (build.status === "finished") {
        return build;
      }
      if (build.status === "failed" || build.status === "canceled") {
        throw new CrowdinApiError(
          `Crowdin translation build ${buildId} finished with status ${build.status}`,
          500,
          build,
        );
      }

      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    throw new CrowdinApiError(`Crowdin translation build ${buildId} timed out`, 504, {
      buildId,
      projectId,
    });
  }

  /**
   * Get translation progress for each target language in a project.
   */
  async listProjectLanguageProgress(
    projectId: number,
    options?: { languageIds?: string[] },
  ): Promise<CrowdinLanguageProgress[]> {
    return this.listTranslationProgress(`/projects/${projectId}/languages/progress`, options);
  }

  /**
   * Get translation progress for each target language in a file.
   */
  async listFileLanguageProgress(
    projectId: number,
    fileId: number,
    options?: { languageIds?: string[] },
  ): Promise<CrowdinLanguageProgress[]> {
    return this.listTranslationProgress(
      `/projects/${projectId}/files/${fileId}/languages/progress`,
      options,
    );
  }

  /**
   * Get translation progress for every file in one target language.
   * Rows for branches and directories are dropped.
   */
  async listLanguageFileProgress(
    projectId: number,
    languageId: string,
  ): Promise<CrowdinFileProgress[]> {
    const rows = await this.listPaginated<
      Omit<CrowdinFileProgress, "fileId"> & { fileId?: number }
    >(`/projects/${projectId}/languages/${encodeURIComponent(languageId)}/progress`);
    return rows.flatMap((row) =>
      typeof row.fileId === "number" ? [row as CrowdinFileProgress] : [],
    );
  }

  /**
   * Get translation progress for each target language in a branch.
   */
  async listBranchLanguageProgress(
    projectId: number,
    branchId: number,
    options?: { languageIds?: string[] },
  ): Promise<CrowdinLanguageProgress[]> {
    return this.listTranslationProgress(
      `/projects/${projectId}/branches/${branchId}/languages/progress`,
      options,
    );
  }

  /**
   * Get translation progress for each target language in a directory.
   */
  async listDirectoryLanguageProgress(
    projectId: number,
    directoryId: number,
    options?: { languageIds?: string[] },
  ): Promise<CrowdinLanguageProgress[]> {
    return this.listTranslationProgress(
      `/projects/${projectId}/directories/${directoryId}/languages/progress`,
      options,
    );
  }

  private async listTranslationProgress(
    path: string,
    options?: { languageIds?: string[] },
  ): Promise<CrowdinLanguageProgress[]> {
    const progress: CrowdinLanguageProgress[] = [];
    let offset = 0;
    const limit = 500;
    const languageFilter =
      options?.languageIds?.length && options.languageIds.length > 0
        ? `&languageIds=${options.languageIds.join(",")}`
        : "";

    while (true) {
      const response = await this.get<CrowdinListResponse<CrowdinLanguageProgress>>(
        `${path}?limit=${limit}&offset=${offset}${languageFilter}`,
      );
      const page = response.data.map((item) => item.data);
      progress.push(...page);

      if (page.length < limit) {
        break;
      }

      offset += limit;
    }

    return progress;
  }

  async listGlossaries(): Promise<CrowdinGlossary[]> {
    return this.listPaginated<CrowdinGlossary>("/glossaries");
  }

  async listGlossariesPage(
    options: ListCrowdinGlossariesOptions = {},
  ): Promise<CrowdinGlossariesPage> {
    const limit = options.limit ?? CROWDIN_GLOSSARY_LIST_LIMIT;
    const offset = options.offset ?? 0;
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
      orderBy: options.orderBy ?? CROWDIN_GLOSSARY_LIST_ORDER_BY,
    });

    if (options.userId !== undefined) {
      params.set("userId", String(options.userId));
    }
    if (options.filter?.trim()) {
      params.set("filter", options.filter.trim());
    }

    const response = await this.get<CrowdinListResponse<CrowdinGlossary>>(
      `/glossaries?${params.toString()}`,
    );
    const glossaries = response.data.map((item) => item.data);

    return {
      glossaries,
      offset,
      limit,
      hasMore: glossaries.length === limit,
    };
  }

  /**
   * List Crowdin AI prompts. Enterprise uses `/ai/prompts`; Crowdin.com uses
   * `/users/{userId}/ai/prompts`.
   *
   * @see https://developer.crowdin.com/api/v2/#operation/api.ai.prompts.getMany
   */
  async listAiPrompts(options?: {
    projectId?: number;
    action?: CrowdinAiPromptAction;
  }): Promise<CrowdinAiPrompt[]> {
    const params = new URLSearchParams();
    if (options?.projectId !== undefined) {
      params.set("projectId", String(options.projectId));
    }
    if (options?.action) {
      params.set("action", options.action);
    }

    const collectionPath = await this.aiPromptsCollectionPath();
    const query = params.toString();
    return this.listPaginated<CrowdinAiPrompt>(
      query ? `${collectionPath}?${query}` : collectionPath,
    );
  }

  private async aiPromptsCollectionPath(): Promise<string> {
    if (isCrowdinEnterpriseApiBaseUrl(this.baseUrl)) {
      return "/ai/prompts";
    }

    const user = await this.getAuthenticatedUser();
    return `/users/${user.id}/ai/prompts`;
  }

  async listGlossaryTerms(glossaryId: number): Promise<CrowdinGlossaryTerm[]> {
    return this.listPaginated<CrowdinGlossaryTerm>(`/glossaries/${glossaryId}/terms`);
  }

  async listGlossaryConcepts(glossaryId: number): Promise<CrowdinGlossaryConcept[]> {
    return this.listPaginated<CrowdinGlossaryConcept>(`/glossaries/${glossaryId}/concepts`);
  }

  async getGlossaryConcept(glossaryId: number, conceptId: number): Promise<CrowdinGlossaryConcept> {
    const response = await this.get<CrowdinGetResponse<CrowdinGlossaryConcept>>(
      `/glossaries/${glossaryId}/concepts/${conceptId}`,
    );
    return response.data;
  }

  async updateGlossaryConcept(
    glossaryId: number,
    conceptId: number,
    input: CrowdinGlossaryConceptInput,
  ): Promise<CrowdinGlossaryConcept> {
    const response = await this.put<CrowdinGetResponse<CrowdinGlossaryConcept>>(
      `/glossaries/${glossaryId}/concepts/${conceptId}`,
      input,
    );
    return response.data;
  }

  async deleteGlossaryConcept(glossaryId: number, conceptId: number): Promise<void> {
    await this.delete(`/glossaries/${glossaryId}/concepts/${conceptId}`);
  }

  async getGlossary(glossaryId: number): Promise<CrowdinGlossary> {
    const response = await this.get<CrowdinGetResponse<CrowdinGlossary>>(
      `/glossaries/${glossaryId}`,
    );
    return response.data;
  }

  async updateGlossary(
    glossaryId: number,
    patches: CrowdinGlossaryPatch[],
  ): Promise<CrowdinGlossary> {
    const response = await this.patch<CrowdinGetResponse<CrowdinGlossary>>(
      `/glossaries/${glossaryId}`,
      patches,
    );
    return response.data;
  }

  async deleteGlossary(glossaryId: number): Promise<void> {
    await this.delete(`/glossaries/${glossaryId}`);
  }

  async addGlossaryTerm(
    glossaryId: number,
    input: CrowdinGlossaryTermInput,
  ): Promise<CrowdinGlossaryTerm> {
    const response = await this.post<CrowdinGetResponse<CrowdinGlossaryTerm>>(
      `/glossaries/${glossaryId}/terms`,
      input,
    );
    return response.data;
  }

  async updateGlossaryTerm(
    glossaryId: number,
    termId: number,
    patches: CrowdinGlossaryPatch[],
  ): Promise<CrowdinGlossaryTerm> {
    const response = await this.patch<CrowdinGetResponse<CrowdinGlossaryTerm>>(
      `/glossaries/${glossaryId}/terms/${termId}`,
      patches,
    );
    return response.data;
  }

  async deleteGlossaryTerm(glossaryId: number, termId: number): Promise<void> {
    await this.delete(`/glossaries/${glossaryId}/terms/${termId}`);
  }

  async listTranslationMemories(): Promise<CrowdinTranslationMemory[]> {
    return this.listPaginated<CrowdinTranslationMemory>("/tms");
  }

  async getTranslationMemory(tmId: number): Promise<CrowdinTranslationMemory> {
    const response = await this.get<CrowdinGetResponse<CrowdinTranslationMemory>>(`/tms/${tmId}`);
    return response.data;
  }

  async listTranslationMemorySegments(
    tmId: number,
    options?: {
      shouldStop?: (segments: CrowdinTranslationMemorySegment[]) => boolean;
    },
  ): Promise<CrowdinTranslationMemorySegment[]> {
    return this.listPaginated<CrowdinTranslationMemorySegment>(`/tms/${tmId}/segments`, options);
  }

  async getTranslationMemorySegment(
    tmId: number,
    segmentId: number,
  ): Promise<CrowdinTranslationMemorySegment> {
    const response = await this.get<CrowdinGetResponse<CrowdinTranslationMemorySegment>>(
      `/tms/${tmId}/segments/${segmentId}`,
    );
    return response.data;
  }

  async findTranslationMemorySegmentByRecordId(
    tmId: number,
    recordId: number,
  ): Promise<CrowdinTranslationMemorySegment | null> {
    const segments = await this.listTranslationMemorySegments(tmId, {
      shouldStop: (items) =>
        items.some((segment) => segment.records.some((record) => record.id === recordId)),
    });
    return (
      segments.find((segment) => segment.records.some((record) => record.id === recordId)) ?? null
    );
  }

  async updateTranslationMemorySegment(
    tmId: number,
    segmentId: number,
    operations: CrowdinPatchOperation[],
  ): Promise<CrowdinTranslationMemorySegment> {
    const response = await this.patch<CrowdinGetResponse<CrowdinTranslationMemorySegment>>(
      `/tms/${tmId}/segments/${segmentId}`,
      operations,
    );
    return response.data;
  }

  async deleteTranslationMemorySegment(tmId: number, segmentId: number): Promise<void> {
    await this.delete(`/tms/${tmId}/segments/${segmentId}`);
  }

  async listWebhooks(projectId: number): Promise<CrowdinWebhook[]> {
    return this.listPaginated<CrowdinWebhook>(`/projects/${projectId}/webhooks`);
  }

  async createWebhook(projectId: number, input: CrowdinWebhookRequest): Promise<CrowdinWebhook> {
    const response = await this.post<CrowdinGetResponse<CrowdinWebhook>>(
      `/projects/${projectId}/webhooks`,
      input,
    );
    return response.data;
  }

  async updateWebhook(
    projectId: number,
    webhookId: number,
    operations: CrowdinPatchOperation[],
  ): Promise<CrowdinWebhook> {
    const response = await this.patch<CrowdinGetResponse<CrowdinWebhook>>(
      `/projects/${projectId}/webhooks/${webhookId}`,
      operations,
    );
    return response.data;
  }

  async deleteWebhook(projectId: number, webhookId: number): Promise<void> {
    await this.delete(`/projects/${projectId}/webhooks/${webhookId}`);
  }

  private async listPaginated<T>(
    path: string,
    options?: { shouldStop?: (items: T[]) => boolean },
  ): Promise<T[]> {
    const items: T[] = [];
    let offset = 0;
    const limit = 500;

    while (true) {
      const separator = path.includes("?") ? "&" : "?";
      const response = await this.get<CrowdinListResponse<T>>(
        `${path}${separator}limit=${limit}&offset=${offset}`,
      );
      const page = response.data.map((item) => item.data);
      items.push(...page);

      if (options?.shouldStop?.(items) || page.length < limit) {
        break;
      }

      offset += limit;
    }

    return items;
  }

  private authHeaders(contentType = "application/json"): Record<string, string> {
    return {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": contentType,
    };
  }

  private async get<T>(path: string): Promise<T> {
    return this.request<T>(path, {
      method: "GET",
      headers: this.authHeaders(),
    });
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "POST",
      headers: this.authHeaders(),
      body: JSON.stringify(body),
    });
  }

  private async patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "PATCH",
      headers: this.authHeaders(),
      body: JSON.stringify(body),
    });
  }

  private async put<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "PUT",
      headers: this.authHeaders(),
      body: JSON.stringify(body),
    });
  }

  private async delete(path: string): Promise<void> {
    await this.request<void>(path, {
      method: "DELETE",
      headers: this.authHeaders(),
    });
  }

  private logRequest(method: string, endpoint: string): void {
    logger.info({ method, endpoint }, "Crowdin API request");
  }

  private fetchInit(init: RequestInit): RequestInit {
    return {
      ...init,
      redirect: "error",
      ...(this.signal && !init.signal ? { signal: this.signal } : {}),
    };
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    this.logRequest(String(init.method ?? "GET"), url);
    const response = await this.fetchFn(url, this.fetchInit(init));

    if (!response.ok) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = await response.text().catch(() => null);
      }

      throw new CrowdinApiError(
        `Crowdin API returned HTTP ${response.status} for ${path}`,
        response.status,
        body,
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }
}
