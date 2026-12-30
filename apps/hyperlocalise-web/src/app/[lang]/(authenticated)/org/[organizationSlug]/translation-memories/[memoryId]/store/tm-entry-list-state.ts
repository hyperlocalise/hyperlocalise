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
import { canonicalizeLocale } from "@/lib/i18n/locales";
import type { MemoryOrphanReason } from "@/lib/go-svc/go-svc-client.types";
import { firstDayOf, isDatePeriod } from "@/lib/time-zone/date-periods";
import {
  DEFAULT_MEMORY_ENTRY_SORT,
  MEMORY_ENTRY_SORTS,
  type MemoryEntryFilters,
} from "@/packages/memories/browsing-entries/memory-entry-filters";
import {
  MEMORY_ENTRY_SHOWN_STATUSES,
  type MemoryEntryShownStatus,
} from "@/packages/memories/describing-entries/memory-entry";

export const TM_ENTRY_PAGE_SIZE = 50;
export const TM_ENTRY_SEARCH_DEBOUNCE_MS = 250;
export const TM_ENTRY_SEARCH_MAX_LENGTH = 200;

const TM_ENTRY_SORT_DIRS = ["asc", "desc"] as const;

/** The filters of the list, with the entry that is open. */
export type TmEntryListUrlState = MemoryEntryFilters & { entry?: string };

export type TmEntryListApiQuery = {
  limit: string;
  cursor?: string;
  search?: string;
  sourceLocale?: string;
  targetLocale?: string;
  reviewStatus?: MemoryEntryShownStatus;
  sameAsSource?: "true";
  origin?: string;
  provider?: string;
  createdByUserId?: string;
  modifiedFrom?: string;
  modifiedTo?: string;
  importBatchId?: string;
  neverSuggested?: "true";
  /** Why the text of the entries is in no project any more. Only the clean up sets it. */
  orphan?: MemoryOrphanReason;
  sort?: MemoryEntryFilters["sort"];
  sortDir?: MemoryEntryFilters["sortDir"];
};

const DEFAULT_STATE: TmEntryListUrlState = {
  search: "",
  ...DEFAULT_MEMORY_ENTRY_SORT,
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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
  const sort = readAllowedValue(searchParams, "sort", MEMORY_ENTRY_SORTS) ?? DEFAULT_STATE.sort;
  const sortDir =
    readAllowedValue(searchParams, "sortDir", TM_ENTRY_SORT_DIRS) ?? DEFAULT_STATE.sortDir;
  const search = (searchParams.get("search") ?? "").trim().slice(0, TM_ENTRY_SEARCH_MAX_LENGTH);
  const origin = readTrimmedParam(searchParams, "origin");
  const provider = readTrimmedParam(searchParams, "provider");

  return {
    search,
    sourceLocale: parseCanonicalLocaleParam(searchParams.get("sourceLocale")),
    targetLocale: parseCanonicalLocaleParam(searchParams.get("targetLocale")),
    reviewStatus: readAllowedValue(searchParams, "reviewStatus", MEMORY_ENTRY_SHOWN_STATUSES),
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
  if (state.entry) {
    params.set("entry", state.entry);
  }
  return params;
}

export function buildTmEntryListHref(pathname: string, state: TmEntryListUrlState): string {
  const query = buildTmEntryListSearchParams(state).toString();
  return query ? `${pathname}?${query}` : pathname;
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
  if (options?.cursor) {
    query.cursor = options.cursor;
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
  } = tmEntryListStateToApiQuery(state);
  return filters;
}

/** Whether a search, a review view or a filter narrows the list. */
export function hasTmEntryListFilters(state: TmEntryListUrlState): boolean {
  return Object.keys(tmEntryListStateToBulkFilters(state)).length > 0;
}

/** A stable key for the list's filters, ignoring sort and open entry. */
export function tmEntryListFilterKey(state: TmEntryListUrlState): string {
  return JSON.stringify(tmEntryListStateToBulkFilters(state));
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

export function readTmEntryScrollOffset(key: string): number | null {
  const parsed = readSessionJson(key);
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

export function writeTmEntryScrollOffset(key: string, offset: number): void {
  writeSessionJson(key, offset);
}
