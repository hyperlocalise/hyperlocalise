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
 * Phrase TMS (Memsource) API client for job and resource sync.
 */

import { normalizeProviderBaseUrl } from "@/lib/providers/shared/provider-url-safety";

export const PHRASE_TMS_DEFAULT_BASE_URL = "https://cloud.memsource.com/web";

const PHRASE_TMS_PAGE_SIZE = 50;
/** The most jobs Phrase counts segments for in one request. */
const PHRASE_TMS_COUNT_BATCH_SIZE = 100;

export function resolvePhraseTmsBaseUrl(input: { baseUrl?: string | null }): string {
  const explicitBaseUrl = input.baseUrl?.trim();
  if (!explicitBaseUrl) {
    return PHRASE_TMS_DEFAULT_BASE_URL;
  }

  const normalized = normalizeProviderBaseUrl(explicitBaseUrl, PHRASE_TMS_DEFAULT_BASE_URL);
  if (!normalized) return PHRASE_TMS_DEFAULT_BASE_URL;

  try {
    const parsed = new URL(normalized);
    const hostname = parsed.hostname.toLowerCase();
    const isMemsourceHost = hostname === "memsource.com" || hostname.endsWith(".memsource.com");

    if (isMemsourceHost) {
      return normalized;
    }
  } catch {
    // Invalid URL: fall back to default base URL.
  }

  return PHRASE_TMS_DEFAULT_BASE_URL;
}

export interface PhraseTmsApiClientOptions {
  token: string;
  baseUrl?: string | null;
  fetchFn?: typeof fetch;
}

export interface PhraseTmsAuthenticatedUser {
  uid: string;
  username: string;
  email: string | null;
  fullName: string | null;
}

export interface PhraseTmsProject {
  uid: string;
  name: string;
  sourceLang: string | null;
  targetLangs: string[];
}

/** One file in one language, in one step of the project's workflow. */
export interface PhraseTmsJob {
  uid: string;
  status: string;
  targetLang: string;
  filename: string;
  dateDue: string | null;
  /** 1 for the first step of the project's workflow. */
  workflowLevel: number;
  /** RUNNING, OK or ERROR: whether Phrase has read the file. */
  importStatus: string | null;
}

export interface PhraseTmsJobCounts {
  jobUid: string;
  segments: number;
  translatedSegments: number;
  confirmedSegments: number;
}

export class PhraseTmsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly responseBody: unknown,
  ) {
    super(message);
    this.name = "PhraseTmsApiError";
  }
}

export class PhraseTmsApiClient {
  private readonly token: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: PhraseTmsApiClientOptions) {
    this.token = options.token;
    this.baseUrl = resolvePhraseTmsBaseUrl({ baseUrl: options.baseUrl });
    this.fetchFn = options.fetchFn ?? fetch;
  }

  get resolvedBaseUrl() {
    return this.baseUrl;
  }

  async getAuthenticatedUser(): Promise<PhraseTmsAuthenticatedUser> {
    const response = await this.get<PhraseTmsWhoAmIApiRecord>("/api2/v1/auth/whoAmI");
    const user = response.user;
    const uid = user?.uid ?? user?.id;
    if (!uid) {
      throw new PhraseTmsApiError("Phrase TMS whoAmI response did not include a user uid", 500, {
        user,
      });
    }

    const firstName = user?.firstName?.trim() ?? "";
    const lastName = user?.lastName?.trim() ?? "";
    const fullName = [firstName, lastName].filter(Boolean).join(" ") || null;

    return {
      uid,
      username: user?.userName ?? user?.email ?? uid,
      email: user?.email ?? null,
      fullName,
    };
  }

  async getProject(projectUid: string): Promise<PhraseTmsProject> {
    const project = await this.get<PhraseTmsProjectApiRecord>(
      `/api2/v1/projects/${encodeURIComponent(projectUid)}`,
    );
    return {
      uid: project.uid ?? projectUid,
      name: project.name ?? "",
      sourceLang: project.sourceLang ?? null,
      targetLangs: project.targetLangs ?? [],
    };
  }

  /** Uploads a file and creates a job for it in each language. Phrase reads the file afterwards. */
  async createJobs(
    projectUid: string,
    input: { filename: string; content: Uint8Array; targetLangs: string[]; due?: string },
  ): Promise<{ jobs: PhraseTmsJob[]; unsupportedFiles: string[] }> {
    const response = await this.request<{
      jobs?: PhraseTmsJobApiRecord[];
      unsupportedFiles?: string[];
    }>(`/api2/v1/projects/${encodeURIComponent(projectUid)}/jobs`, {
      method: "POST",
      headers: {
        ...this.authHeaders(),
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(input.filename)}`,
        Memsource: JSON.stringify({
          targetLangs: input.targetLangs,
          ...(input.due ? { due: input.due } : {}),
        }),
      },
      body: new Blob([new Uint8Array(input.content)]),
    });
    return {
      jobs: (response.jobs ?? []).map(normalizePhraseTmsJob),
      unsupportedFiles: response.unsupportedFiles ?? [],
    };
  }

  async getJob(projectUid: string, jobUid: string): Promise<PhraseTmsJob> {
    return normalizePhraseTmsJob(
      await this.get<PhraseTmsJobApiRecord>(
        `/api2/v1/projects/${encodeURIComponent(projectUid)}/jobs/${encodeURIComponent(jobUid)}`,
      ),
    );
  }

  /** Jobs in the project's first workflow step with one of the statuses. */
  async listJobs(
    projectUid: string,
    options: { statuses: readonly string[]; maxPages: number },
  ): Promise<PhraseTmsJob[]> {
    const jobs: PhraseTmsJob[] = [];
    for (let pageNumber = 0; pageNumber < options.maxPages; pageNumber += 1) {
      const params = new URLSearchParams({
        pageNumber: String(pageNumber),
        pageSize: String(PHRASE_TMS_PAGE_SIZE),
      });
      for (const status of options.statuses) params.append("status", status);
      const page = await this.get<{ content?: PhraseTmsJobApiRecord[]; totalPages?: number }>(
        `/api2/v2/projects/${encodeURIComponent(projectUid)}/jobs?${params.toString()}`,
      );
      jobs.push(...(page.content ?? []).map(normalizePhraseTmsJob));
      if (pageNumber + 1 >= (page.totalPages ?? 1)) break;
    }
    return jobs;
  }

  async getSegmentCounts(
    projectUid: string,
    jobUids: readonly string[],
  ): Promise<PhraseTmsJobCounts[]> {
    const counts: PhraseTmsJobCounts[] = [];
    for (let start = 0; start < jobUids.length; start += PHRASE_TMS_COUNT_BATCH_SIZE) {
      const response = await this.request<{
        segmentsCountsResults?: Array<{
          jobPartUid: string;
          counts?: {
            segmentsCount?: number;
            translatedSegmentsCount?: number;
            completedSegmentsCount?: number;
          };
        }>;
      }>(`/api2/v1/projects/${encodeURIComponent(projectUid)}/jobs/segmentsCount`, {
        method: "POST",
        headers: { ...this.authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          jobs: jobUids.slice(start, start + PHRASE_TMS_COUNT_BATCH_SIZE).map((uid) => ({ uid })),
        }),
      });
      counts.push(
        ...(response.segmentsCountsResults ?? []).map((item) => ({
          jobUid: item.jobPartUid,
          segments: item.counts?.segmentsCount ?? 0,
          translatedSegments: item.counts?.translatedSegmentsCount ?? 0,
          confirmedSegments: item.counts?.completedSegmentsCount ?? 0,
        })),
      );
    }
    return counts;
  }

  /** Asks Phrase to write the translated file, and returns the id to download it with. */
  async requestTargetFile(projectUid: string, jobUid: string): Promise<string> {
    const response = await this.request<{ asyncRequest?: { id?: string | number } }>(
      `/api2/v2/projects/${encodeURIComponent(projectUid)}/jobs/${encodeURIComponent(jobUid)}/targetFile`,
      { method: "PUT", headers: this.authHeaders() },
    );
    const id = response.asyncRequest?.id;
    if (!id) {
      throw new PhraseTmsApiError("Phrase TMS did not start writing the file", 502, response);
    }
    return String(id);
  }

  /** Whether work Phrase does in the background is over, and why it failed when it did. */
  async getAsyncRequest(
    asyncRequestId: string,
  ): Promise<{ finished: boolean; error: string | null }> {
    const request = await this.get<{
      asyncResponse?: { errorCode?: string | null; errorDesc?: string | null } | null;
    }>(`/api2/v1/async/${encodeURIComponent(asyncRequestId)}`);
    const response = request.asyncResponse;
    return {
      finished: Boolean(response),
      error: response?.errorDesc?.trim() || response?.errorCode?.trim() || null,
    };
  }

  /** Each request id gives its file once. */
  async downloadTargetFile(
    projectUid: string,
    jobUid: string,
    asyncRequestId: string,
  ): Promise<Uint8Array> {
    const response = await this.send(
      `/api2/v2/projects/${encodeURIComponent(projectUid)}/jobs/${encodeURIComponent(jobUid)}/downloadTargetFile/${encodeURIComponent(asyncRequestId)}`,
      { method: "GET", headers: { ...this.authHeaders(), Accept: "*/*" } },
    );
    return new Uint8Array(await response.arrayBuffer());
  }

  private authHeaders(): Record<string, string> {
    return {
      Authorization: phraseTmsAuthorizationHeader(this.token),
      Accept: "application/json",
      "User-Agent": "Hyperlocalise TMS connector",
    };
  }

  private async get<T>(path: string): Promise<T> {
    return this.request<T>(path, {
      method: "GET",
      headers: this.authHeaders(),
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.send(path, init);
    return response.json() as Promise<T>;
  }

  private async send(path: string, init: RequestInit): Promise<Response> {
    const url = `${this.baseUrl}${path}`;
    const response = await this.fetchFn(url, { ...init, redirect: "error" });

    if (!response.ok) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = await response.text().catch(() => null);
      }

      throw new PhraseTmsApiError(
        `Phrase TMS API returned HTTP ${response.status} for ${path}`,
        response.status,
        body,
      );
    }

    return response;
  }
}

export function phraseTmsAuthorizationHeader(token: string): string {
  const trimmed = token.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("apitoken ") || lower.startsWith("bearer ")) {
    return trimmed;
  }
  return `ApiToken ${trimmed}`;
}

type PhraseTmsWhoAmIApiRecord = {
  user?: {
    id?: string | null;
    uid?: string | null;
    userName?: string | null;
    email?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  } | null;
};

type PhraseTmsProjectApiRecord = {
  uid?: string | null;
  name?: string | null;
  sourceLang?: string | null;
  targetLangs?: string[] | null;
};

type PhraseTmsJobApiRecord = {
  uid: string;
  status?: string | null;
  targetLang?: string | null;
  filename?: string | null;
  dateDue?: string | null;
  workflowLevel?: number | null;
  workflowStep?: { workflowLevel?: number | null } | null;
  importStatus?: { status?: string | null } | null;
};

function normalizePhraseTmsJob(record: PhraseTmsJobApiRecord): PhraseTmsJob {
  return {
    uid: record.uid,
    status: record.status ?? "NEW",
    targetLang: record.targetLang ?? "",
    filename: record.filename ?? "",
    dateDue: record.dateDue ?? null,
    workflowLevel: record.workflowLevel ?? record.workflowStep?.workflowLevel ?? 1,
    importStatus: record.importStatus?.status ?? null,
  };
}
