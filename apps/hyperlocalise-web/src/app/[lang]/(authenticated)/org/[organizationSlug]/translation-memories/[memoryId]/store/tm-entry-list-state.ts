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
import { externalTmsProviderKinds } from "@/lib/providers/contracts/external-tms-provider-kind";
import { canonicalizeLocale, COMMON_LOCALES } from "@/lib/i18n/locales";
import { firstDayOf, isDatePeriod } from "@/lib/time-zone/date-periods";

export const TM_ENTRY_PAGE_SIZE = 50;
export const TM_ENTRY_SEARCH_DEBOUNCE_MS = 250;
export const TM_ENTRY_SEARCH_MAX_LENGTH = 200;

export const TM_ENTRY_REVIEW_STATUSES = ["approved", "pending", "rejected"] as const;
export const TM_ENTRY_ORIGINS = ["manual", "import", "sync", "file_job", "approved_job"] as const;
export const TM_ENTRY_SORTS = ["created_at", "updated_at"] as const;
export const TM_ENTRY_SORT_DIRS = ["asc", "desc"] as const;
export const TM_ENTRY_PROVIDERS = externalTmsProviderKinds;

export type TmEntryReviewStatus = (typeof TM_ENTRY_REVIEW_STATUSES)[number];
export type TmEntryOrigin = (typeof TM_ENTRY_ORIGINS)[number];
export type TmEntrySort = (typeof TM_ENTRY_SORTS)[number];
export type TmEntrySortDir = (typeof TM_ENTRY_SORT_DIRS)[number];
export type TmEntryProvider = (typeof TM_ENTRY_PROVIDERS)[number];

export type TmEntryListUrlState = {
  search: string;
  sourceLocale?: string;
  targetLocale?: string;
  reviewStatus?: TmEntryReviewStatus;
  sameAsSource?: boolean;
  origin?: string;
  provider?: string;
  createdByUserId?: string;
  /** A day, or a period such as `last_7_days` that keeps up with today. */
  modifiedFrom?: string;
  modifiedTo?: string;
  importBatchId?: string;
  neverSuggested?: boolean;
  sort: TmEntrySort;
  sortDir: TmEntrySortDir;
  cursor?: string;
  entry?: string;
};

export type TmEntryListApiQuery = {
  limit: string;
  cursor?: string;
  search?: string;
  sourceLocale?: string;
  targetLocale?: string;
  reviewStatus?: TmEntryReviewStatus;
  sameAsSource?: "true";
  origin?: string;
  provider?: string;
  createdByUserId?: string;
  modifiedFrom?: string;
  modifiedTo?: string;
  importBatchId?: string;
  neverSuggested?: "true";
  sort?: TmEntrySort;
  sortDir?: TmEntrySortDir;
};

const DEFAULT_STATE: TmEntryListUrlState = {
  search: "",
  sort: "created_at",
  sortDir: "desc",
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const FILTER_KEYS = [
  "search",
  "sourceLocale",
  "targetLocale",
  "reviewStatus",
  "sameAsSource",
  "origin",
  "provider",
  "createdByUserId",
  "modifiedFrom",
  "modifiedTo",
  "importBatchId",
  "neverSuggested",
  "sort",
  "sortDir",
] as const satisfies readonly (keyof TmEntryListUrlState)[];

function readAllowedValue<T extends string>(
  searchParams: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = searchParams.get(key);
  if (value && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  return undefined;
}

function readTrimmedParam(searchParams: URLSearchParams, key: string): string | undefined {
  const value = searchParams.get(key)?.trim();
  return value ? value : undefined;
}

function readUuidParam(searchParams: URLSearchParams, key: string): string | undefined {
  const value = readTrimmedParam(searchParams, key);
  if (!value || !UUID_PATTERN.test(value)) {
    return undefined;
  }
  return value.toLowerCase();
}

export function parseModifiedDateParam(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  if (DATE_ONLY_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    return undefined;
  }
  return new Date(parsed).toISOString().slice(0, 10);
}

function parseModifiedFromParam(value: string | null): string | undefined {
  return isDatePeriod(value) ? value : parseModifiedDateParam(value);
}

/** The moment a day starts or ends for the person, as the menu's days are theirs. */
export function modifiedDateToApiDateTime(date: string, bound: "start" | "end"): string {
  if (date.includes("T")) {
    return date;
  }
  // Without a zone, a date with a time is read in the person's own.
  return new Date(`${date}T${bound === "start" ? "00:00:00.000" : "23:59:59.999"}`).toISOString();
}

export function parseCanonicalLocaleParam(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  return canonicalizeLocale(trimmed) ?? trimmed;
}

export function parseTmEntryListSearchParams(searchParams: URLSearchParams): TmEntryListUrlState {
  const sort = readAllowedValue(searchParams, "sort", TM_ENTRY_SORTS) ?? DEFAULT_STATE.sort;
  const sortDir =
    readAllowedValue(searchParams, "sortDir", TM_ENTRY_SORT_DIRS) ?? DEFAULT_STATE.sortDir;
  const search = (searchParams.get("search") ?? "").trim().slice(0, TM_ENTRY_SEARCH_MAX_LENGTH);
  const origin = readTrimmedParam(searchParams, "origin");
  const provider = readTrimmedParam(searchParams, "provider");

  return {
    search,
    sourceLocale: parseCanonicalLocaleParam(searchParams.get("sourceLocale")),
    targetLocale: parseCanonicalLocaleParam(searchParams.get("targetLocale")),
    reviewStatus: readAllowedValue(searchParams, "reviewStatus", TM_ENTRY_REVIEW_STATUSES),
    sameAsSource: searchParams.get("sameAsSource") === "true" ? true : undefined,
    origin,
    provider,
    createdByUserId: readUuidParam(searchParams, "createdByUserId"),
    modifiedFrom: parseModifiedFromParam(searchParams.get("modifiedFrom")),
    modifiedTo: parseModifiedDateParam(searchParams.get("modifiedTo")),
    importBatchId: readUuidParam(searchParams, "importBatchId"),
    neverSuggested: searchParams.get("neverSuggested") === "true" ? true : undefined,
    sort,
    sortDir,
    cursor: readTrimmedParam(searchParams, "cursor"),
    entry: readUuidParam(searchParams, "entry"),
  };
}

export function buildTmEntryListSearchParams(state: TmEntryListUrlState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.search.trim()) {
    params.set("search", state.search.trim().slice(0, TM_ENTRY_SEARCH_MAX_LENGTH));
  }
  if (state.sourceLocale) {
    params.set("sourceLocale", state.sourceLocale);
  }
  if (state.targetLocale) {
    params.set("targetLocale", state.targetLocale);
  }
  if (state.reviewStatus) {
    params.set("reviewStatus", state.reviewStatus);
  }
  if (state.sameAsSource) {
    params.set("sameAsSource", "true");
  }
  if (state.origin) {
    params.set("origin", state.origin);
  }
  if (state.provider) {
    params.set("provider", state.provider);
  }
  if (state.createdByUserId) {
    params.set("createdByUserId", state.createdByUserId);
  }
  if (state.modifiedFrom) {
    params.set("modifiedFrom", state.modifiedFrom);
  }
  if (state.modifiedTo) {
    params.set("modifiedTo", state.modifiedTo);
  }
  if (state.importBatchId) {
    params.set("importBatchId", state.importBatchId);
  }
  if (state.neverSuggested) {
    params.set("neverSuggested", "true");
  }
  if (state.sort !== DEFAULT_STATE.sort) {
    params.set("sort", state.sort);
  }
  if (state.sortDir !== DEFAULT_STATE.sortDir) {
    params.set("sortDir", state.sortDir);
  }
  if (state.cursor) {
    params.set("cursor", state.cursor);
  }
  if (state.entry) {
    params.set("entry", state.entry);
  }
  return params;
}

export function buildTmEntryListHref(pathname: string, state: TmEntryListUrlState): string {
  const query = buildTmEntryListSearchParams(state).toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function tmEntryListFiltersEqual(
  left: TmEntryListUrlState,
  right: TmEntryListUrlState,
): boolean {
  return FILTER_KEYS.every((key) => (left[key] ?? "") === (right[key] ?? ""));
}

export function applyTmEntryListStatePatch(
  current: TmEntryListUrlState,
  patch: Partial<TmEntryListUrlState>,
): TmEntryListUrlState {
  const next = { ...current, ...patch };
  if (patch.cursor === undefined && !tmEntryListFiltersEqual(current, next)) {
    next.cursor = undefined;
  }
  return next;
}

export function clearTmEntryListFilters(state: TmEntryListUrlState): TmEntryListUrlState {
  return {
    search: "",
    sort: state.sort,
    sortDir: state.sortDir,
    entry: state.entry,
  };
}

export function tmEntryListStateToApiQuery(
  state: TmEntryListUrlState,
  options?: { limit?: number; cursor?: string | null },
): TmEntryListApiQuery {
  const query: TmEntryListApiQuery = {
    limit: String(options?.limit ?? TM_ENTRY_PAGE_SIZE),
  };
  const cursor = options?.cursor === undefined ? state.cursor : (options.cursor ?? undefined);
  if (cursor) {
    query.cursor = cursor;
  }
  if (state.search.trim()) {
    query.search = state.search.trim().slice(0, TM_ENTRY_SEARCH_MAX_LENGTH);
  }
  if (state.sourceLocale) {
    query.sourceLocale = state.sourceLocale;
  }
  if (state.targetLocale) {
    query.targetLocale = state.targetLocale;
  }
  if (state.reviewStatus) {
    query.reviewStatus = state.reviewStatus;
  }
  if (state.sameAsSource) {
    query.sameAsSource = "true";
  }
  if (state.origin) {
    query.origin = state.origin;
  }
  if (state.provider) {
    query.provider = state.provider;
  }
  if (state.createdByUserId) {
    query.createdByUserId = state.createdByUserId;
  }
  if (state.modifiedFrom) {
    query.modifiedFrom = modifiedDateToApiDateTime(firstDayOf(state.modifiedFrom), "start");
  }
  if (state.modifiedTo) {
    query.modifiedTo = modifiedDateToApiDateTime(state.modifiedTo, "end");
  }
  if (state.importBatchId) {
    query.importBatchId = state.importBatchId;
  }
  if (state.neverSuggested) {
    query.neverSuggested = "true";
  }
  if (state.sort !== DEFAULT_STATE.sort) {
    query.sort = state.sort;
  }
  if (state.sortDir !== DEFAULT_STATE.sortDir) {
    query.sortDir = state.sortDir;
  }
  return query;
}

/** The filters a bulk review or delete sends to act on every matching entry. */
export type TmEntryBulkFilters = Omit<TmEntryListApiQuery, "limit" | "cursor" | "sort" | "sortDir">;

/**
 * Builds the filters for "select all matching" from the list state, with the same
 * rules as the list query, so the bulk action covers exactly the entries counted.
 */
export function tmEntryListStateToBulkFilters(state: TmEntryListUrlState): TmEntryBulkFilters {
  const {
    limit: _limit,
    cursor: _cursor,
    sort: _sort,
    sortDir: _sortDir,
    ...filters
  } = tmEntryListStateToApiQuery(state, { cursor: null });
  return filters;
}

/** Whether a search, a review view or a filter narrows the list. */
export function hasTmEntryListFilters(state: TmEntryListUrlState): boolean {
  return Object.keys(tmEntryListStateToBulkFilters(state)).length > 0;
}

/** A stable key for the list's filters, ignoring sort, page and open entry. */
export function tmEntryListFilterKey(state: TmEntryListUrlState): string {
  return JSON.stringify(tmEntryListStateToBulkFilters(state));
}

export function buildTmEntryLocaleOptions(input: {
  localeCoverage?: string[];
  selected?: string;
}): string[] {
  const merged = new Set<string>(COMMON_LOCALES);
  for (const locale of input.localeCoverage ?? []) {
    const canonical = parseCanonicalLocaleParam(locale);
    if (canonical) {
      merged.add(canonical);
    }
  }
  const selected = parseCanonicalLocaleParam(input.selected);
  if (selected) {
    merged.add(selected);
  }
  return [...merged].toSorted((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base" }),
  );
}

export function tmEntryCursorStackStorageKey(memoryId: string, state: TmEntryListUrlState): string {
  const filters = FILTER_KEYS.map((key) => `${key}=${state[key] ?? ""}`).join("&");
  return `tm-entry-explorer-cursors:${memoryId}:${filters}`;
}

export function tmEntryScrollStorageKey(memoryId: string): string {
  return `tm-entry-explorer-scroll:${memoryId}`;
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function readSessionJson(key: string): unknown {
  if (typeof sessionStorage === "undefined") {
    return null;
  }
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSessionJson(key: string, value: unknown): void {
  if (typeof sessionStorage === "undefined") {
    return;
  }
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota and private-mode failures.
  }
}

export function readTmEntryCursorStack(key: string): string[] {
  const parsed = readSessionJson(key);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter((item): item is string => typeof item === "string");
}

export function writeTmEntryCursorStack(key: string, stack: string[]): void {
  writeSessionJson(key, stack);
}

export function canGoToPreviousTmEntryPage(input: {
  cursor?: string;
  cursorStack: readonly string[];
}): boolean {
  return Boolean(input.cursor) && input.cursorStack.length > 0;
}

export function readTmEntryScrollOffset(key: string): number | null {
  const parsed = readSessionJson(key);
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

export function writeTmEntryScrollOffset(key: string, offset: number): void {
  writeSessionJson(key, offset);
}
