import type { DesignFrameExport, DesignKeyMatch, FigmaDesignKey } from "./design-context";
import type { FigmaPageJob, FigmaSegment } from "./plugin-messages";
import { normalizeAppUrl } from "./settings";

const ACCESS_TOKEN_HEADER = "X-Hyperlocalise-Access-Token";
const CONNECTION_TOKEN_HEADER = "X-Hyperlocalise-Connection-Token";
export const FIGMA_JOB_POLL_INTERVAL_MS = 1_500;

export type FigmaResourceAuth = {
  accessToken?: string;
  connectionToken?: string;
};

export type FigmaSessionProject = {
  id: string;
  name: string;
  sourceLocale: string;
  targetLocales: string[];
};

export type FigmaSession = {
  organization: { id: string; name: string; slug: string | null };
  projects: FigmaSessionProject[];
  connection: {
    id: string;
    displayName: string;
  };
};

export type FigmaJobStatus = FigmaPageJob;

export class HyperlocaliseClientError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "HyperlocaliseClientError";
  }
}

type ErrorPayload = { error?: string; message?: string };

function apiUrl(appUrl: string, path: string) {
  return `${normalizeAppUrl(appUrl)}${path}`;
}

function normalizeResourceAuth(auth: string | FigmaResourceAuth): FigmaResourceAuth {
  return typeof auth === "string" ? { connectionToken: auth } : auth;
}

function buildRequestHeaders(appUrl: string, auth: string | FigmaResourceAuth) {
  const resourceAuth = normalizeResourceAuth(auth);
  return {
    "Content-Type": "application/json",
    ...(resourceAuth.accessToken ? { [ACCESS_TOKEN_HEADER]: resourceAuth.accessToken } : {}),
    ...(resourceAuth.connectionToken
      ? { [CONNECTION_TOKEN_HEADER]: resourceAuth.connectionToken }
      : {}),
  };
}

async function readError(response: Response): Promise<ErrorPayload> {
  return ((await response.json().catch(() => null)) as ErrorPayload | null) ?? {};
}

function throwIfFailed(
  response: Response,
  payload: ErrorPayload | null,
  fallbackCode: string,
  fallbackMessage: string,
) {
  if (response.ok) {
    return;
  }
  throw new HyperlocaliseClientError(
    payload?.error ?? fallbackCode,
    payload?.message ?? fallbackMessage,
  );
}

export function resourceAuthFromSettings(input: {
  accessToken?: string | null;
  refreshToken?: string | null;
  connectionToken?: string | null;
}): FigmaResourceAuth | null {
  const accessToken = input.accessToken?.trim();
  const connectionToken = input.connectionToken?.trim();
  if (accessToken) {
    return { accessToken };
  }
  if (connectionToken) {
    return { connectionToken };
  }
  return null;
}

export async function fetchFigmaSession(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
}): Promise<FigmaSession> {
  const response = await fetch(apiUrl(input.appUrl, "/api/integrations/figma/session"), {
    headers: buildRequestHeaders(input.appUrl, input.auth),
  });
  const payload = (await response.json().catch(() => null)) as
    | ({ session?: FigmaSession } & ErrorPayload)
    | null;
  throwIfFailed(
    response,
    payload,
    "figma_session_failed",
    "Unable to load your Hyperlocalise session.",
  );
  if (!payload?.session) {
    throw new HyperlocaliseClientError(
      "figma_session_failed",
      "Unable to load your Hyperlocalise session.",
    );
  }
  return payload.session;
}

export async function collectFigmaPage(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  fileKey: string;
  pageId: string;
  fileName?: string;
  pageName?: string;
  segments: FigmaSegment[];
  /** Labels added to every string in the upload. */
  labels?: string[];
  /** Keep approved translations approved when a string's text changes. */
  keepApprovedTranslations?: boolean;
}): Promise<{
  projectId: string;
  sourceFileId: string;
  sourcePath: string;
  segmentCount: number;
}> {
  const response = await fetch(apiUrl(input.appUrl, "/api/integrations/figma/collect"), {
    method: "POST",
    headers: buildRequestHeaders(input.appUrl, input.auth),
    body: JSON.stringify({
      projectId: input.projectId,
      fileKey: input.fileKey,
      pageId: input.pageId,
      fileName: input.fileName,
      pageName: input.pageName,
      segments: input.segments.map((segment) => ({
        key: segment.key,
        nodeId: segment.nodeId,
        regionIndex: segment.regionIndex,
        text: segment.text,
        ...(segment.context ? { context: segment.context } : {}),
        ...(segment.maxLength ? { maxLength: segment.maxLength } : {}),
      })),
      ...(input.labels && input.labels.length > 0 ? { tags: input.labels } : {}),
      ...(input.keepApprovedTranslations ? { keepApprovedTranslations: true } : {}),
    }),
  });
  const payload = (await response.json().catch(() => null)) as
    | ({
        projectId?: string;
        sourceFileId?: string;
        sourcePath?: string;
        segmentCount?: number;
      } & ErrorPayload)
    | null;
  throwIfFailed(response, payload, "figma_collect_failed", "Unable to upload page text.");
  if (!payload?.projectId || !payload.sourceFileId || !payload.sourcePath) {
    throw new HyperlocaliseClientError("figma_collect_failed", "Unable to upload page text.");
  }
  return {
    projectId: payload.projectId,
    sourceFileId: payload.sourceFileId,
    sourcePath: payload.sourcePath,
    segmentCount: payload.segmentCount ?? 0,
  };
}

export async function createFigmaJob(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  fileKey: string;
  pageId: string;
  fileName?: string;
  pageName?: string;
  sourceLocale: string;
  targetLocales: string[];
  segments?: FigmaSegment[];
  generate: boolean;
}): Promise<{ jobId: string; generated: boolean; projectId: string; sourcePath: string }> {
  const response = await fetch(apiUrl(input.appUrl, "/api/integrations/figma/jobs"), {
    method: "POST",
    headers: buildRequestHeaders(input.appUrl, input.auth),
    body: JSON.stringify({
      projectId: input.projectId,
      fileKey: input.fileKey,
      pageId: input.pageId,
      fileName: input.fileName,
      pageName: input.pageName,
      sourceLocale: input.sourceLocale,
      targetLocales: input.targetLocales,
      segments: input.segments?.map((segment) => ({
        key: segment.key,
        nodeId: segment.nodeId,
        regionIndex: segment.regionIndex,
        text: segment.text,
      })),
      generate: input.generate,
    }),
  });
  const payload = (await response.json().catch(() => null)) as
    | ({
        job?: { jobId: string; generated: boolean; projectId: string; sourcePath: string };
      } & ErrorPayload)
    | null;
  throwIfFailed(response, payload, "figma_job_create_failed", "Unable to start translation.");
  if (!payload?.job) {
    throw new HyperlocaliseClientError("figma_job_create_failed", "Unable to start translation.");
  }
  return payload.job;
}

export type FigmaLocalePageStatusResponse = {
  pageId: string;
  status: FigmaPageJob["status"] | "missing" | "idle";
  stringCount?: number;
  translatedCount?: number;
};

export type FigmaLocaleStatusResponse = {
  locale: string;
  isSource: boolean;
  pages: FigmaLocalePageStatusResponse[];
};

export async function fetchFigmaLocaleStatusesFromApi(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  fileKey: string;
  pageIds: string[];
}): Promise<{ locales: FigmaLocaleStatusResponse[]; pages: unknown[] }> {
  const params = new URLSearchParams({
    fileKey: input.fileKey,
    pageIds: input.pageIds.join(","),
    projectId: input.projectId,
  });
  const response = await fetch(
    apiUrl(input.appUrl, `/api/integrations/figma/locales?${params.toString()}`),
    { headers: buildRequestHeaders(input.appUrl, input.auth) },
  );
  const payload = (await response.json().catch(() => null)) as
    | ({ locales?: FigmaLocaleStatusResponse[]; pages?: unknown[] } & ErrorPayload)
    | null;
  throwIfFailed(response, payload, "figma_locales_failed", "Unable to load locale status.");
  if (!payload?.locales) {
    throw new HyperlocaliseClientError("figma_locales_failed", "Unable to load locale status.");
  }
  return { locales: payload.locales, pages: payload.pages ?? [] };
}

export async function fetchCurrentFigmaJob(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  fileKey: string;
  pageId: string;
  projectId: string;
}): Promise<{ job: FigmaPageJob | null }> {
  const params = new URLSearchParams({
    fileKey: input.fileKey,
    pageId: input.pageId,
  });
  const projectId = input.projectId.trim();
  if (projectId) {
    params.set("projectId", projectId);
  }
  const response = await fetch(
    apiUrl(input.appUrl, `/api/integrations/figma/jobs/current?${params.toString()}`),
    { headers: buildRequestHeaders(input.appUrl, input.auth) },
  );
  const payload = (await response.json().catch(() => null)) as
    | ({ job?: FigmaPageJob | null } & ErrorPayload)
    | null;
  throwIfFailed(response, payload, "figma_job_fetch_failed", "Unable to load the current job.");
  return { job: payload?.job ?? null };
}

export async function getFigmaJob(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  jobId: string;
}): Promise<FigmaPageJob> {
  const response = await fetch(
    apiUrl(input.appUrl, `/api/integrations/figma/jobs/${encodeURIComponent(input.jobId)}`),
    { headers: buildRequestHeaders(input.appUrl, input.auth) },
  );
  const payload = (await response.json().catch(() => null)) as
    | ({ job?: FigmaPageJob } & ErrorPayload)
    | null;
  throwIfFailed(response, payload, "figma_job_fetch_failed", "Unable to load the job.");
  if (!payload?.job) {
    throw new HyperlocaliseClientError("figma_job_fetch_failed", "Unable to load the job.");
  }
  return payload.job;
}

export async function generateFigmaLocaleJob(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  fileKey: string;
  pageId: string;
  sourceLocale: string;
  targetLocales: string[];
}): Promise<{ jobId: string; generated: boolean; projectId: string; sourcePath: string }> {
  return createFigmaJob({
    ...input,
    generate: true,
  });
}

export async function generateFigmaJob(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  jobId: string;
}): Promise<void> {
  const response = await fetch(
    apiUrl(
      input.appUrl,
      `/api/integrations/figma/jobs/${encodeURIComponent(input.jobId)}/generate`,
    ),
    { method: "POST", headers: buildRequestHeaders(input.appUrl, input.auth) },
  );
  const payload = await readError(response);
  throwIfFailed(response, payload, "figma_job_generate_failed", "Unable to generate translations.");
}

export type FigmaPullTranslationsPayload = FigmaPageJob | Record<string, Record<string, string>>;

export function isFigmaPageJobPayload(value: unknown): value is FigmaPageJob {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as FigmaPageJob;
  return (
    typeof candidate.jobId === "string" &&
    typeof candidate.projectId === "string" &&
    candidate.translationsByLocale !== undefined &&
    typeof candidate.translationsByLocale === "object"
  );
}

function isLocaleTranslationMap(value: unknown): value is Record<string, Record<string, string>> {
  if (!value || typeof value !== "object" || isFigmaPageJobPayload(value)) {
    return false;
  }
  if ("jobId" in value && (value as { jobId: unknown }).jobId === null) {
    return false;
  }
  return Object.values(value).every(
    (entry) => entry !== null && typeof entry === "object" && !Array.isArray(entry),
  );
}

export type FigmaSourcePullPagePayload = {
  locale: string;
  sourcePath: string;
  needsReupload: boolean;
  entries: Array<{ key: string; source: string; knownTexts: string[] }>;
};

export async function pullFigmaSourcePage(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  fileKey: string;
  pageId: string;
  locale: string;
}): Promise<FigmaSourcePullPagePayload> {
  const params = new URLSearchParams({
    projectId: input.projectId,
    fileKey: input.fileKey,
    pageId: input.pageId,
    locale: input.locale,
  });
  const response = await fetch(
    apiUrl(input.appUrl, `/api/integrations/figma/translations?${params.toString()}`),
    { headers: buildRequestHeaders(input.appUrl, input.auth) },
  );
  const payload = (await response.json().catch(() => null)) as
    | ({ sourcePage?: FigmaSourcePullPagePayload } & ErrorPayload)
    | null;
  throwIfFailed(response, payload, "figma_source_pull_failed", "Unable to load source text.");
  if (!payload?.sourcePage) {
    throw new Error("Unable to load source text.");
  }
  return payload.sourcePage;
}

export async function pullFigmaTranslations(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  fileKey: string;
  pageId: string;
  locale?: string;
}): Promise<FigmaPullTranslationsPayload> {
  const params = new URLSearchParams({
    projectId: input.projectId,
    fileKey: input.fileKey,
    pageId: input.pageId,
  });
  const locale = input.locale?.trim();
  if (locale) {
    params.set("locale", locale);
  }
  const response = await fetch(
    apiUrl(input.appUrl, `/api/integrations/figma/translations?${params.toString()}`),
    { headers: buildRequestHeaders(input.appUrl, input.auth) },
  );
  const payload = (await response.json().catch(() => null)) as
    | ({ translations?: FigmaPullTranslationsPayload } & ErrorPayload)
    | null;
  throwIfFailed(response, payload, "figma_translations_failed", "Unable to load translations.");
  const translations = payload?.translations;
  if (
    translations &&
    typeof translations === "object" &&
    "jobId" in translations &&
    translations.jobId === null
  ) {
    throw new Error("No translations found for this page.");
  }
  if (isFigmaPageJobPayload(translations)) {
    return translations;
  }
  if (isLocaleTranslationMap(translations)) {
    return translations;
  }
  throw new Error("Unable to load translations.");
}

/** Keys per match request; the server accepts up to 2,000 texts. */
export const FIGMA_KEY_MATCH_BATCH = 500;

export async function matchFigmaKeys(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  texts: Array<{ nodeId: string; text: string; layerName?: string }>;
}): Promise<DesignKeyMatch[]> {
  const matches: DesignKeyMatch[] = [];
  for (let start = 0; start < input.texts.length; start += FIGMA_KEY_MATCH_BATCH) {
    const response = await fetch(apiUrl(input.appUrl, "/api/integrations/figma/keys/match"), {
      method: "POST",
      headers: buildRequestHeaders(input.appUrl, input.auth),
      body: JSON.stringify({
        projectId: input.projectId,
        texts: input.texts.slice(start, start + FIGMA_KEY_MATCH_BATCH),
      }),
    });
    const payload = (await response.json().catch(() => null)) as
      | ({ matches?: DesignKeyMatch[] } & ErrorPayload)
      | null;
    throwIfFailed(response, payload, "figma_key_match_failed", "Unable to match keys.");
    matches.push(...(payload?.matches ?? []));
  }
  return matches;
}

export async function searchFigmaKeys(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  query: string;
}): Promise<FigmaDesignKey[]> {
  const params = new URLSearchParams({ projectId: input.projectId, q: input.query });
  const response = await fetch(
    apiUrl(input.appUrl, `/api/integrations/figma/keys/search?${params.toString()}`),
    { headers: buildRequestHeaders(input.appUrl, input.auth) },
  );
  const payload = (await response.json().catch(() => null)) as
    | ({ keys?: FigmaDesignKey[] } & ErrorPayload)
    | null;
  throwIfFailed(response, payload, "figma_key_search_failed", "Unable to search keys.");
  return payload?.keys ?? [];
}

export type FigmaKeyTranslation = {
  keyId: string;
  text: string | null;
  status: string | null;
  maxLength: number | null;
  sourceText: string;
};

export async function fetchFigmaKeyTranslations(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  locale: string;
  keyIds: string[];
}): Promise<FigmaKeyTranslation[]> {
  const translations: FigmaKeyTranslation[] = [];
  for (let start = 0; start < input.keyIds.length; start += FIGMA_KEY_MATCH_BATCH) {
    const response = await fetch(
      apiUrl(input.appUrl, "/api/integrations/figma/keys/translations"),
      {
        method: "POST",
        headers: buildRequestHeaders(input.appUrl, input.auth),
        body: JSON.stringify({
          projectId: input.projectId,
          locale: input.locale,
          keyIds: input.keyIds.slice(start, start + FIGMA_KEY_MATCH_BATCH),
        }),
      },
    );
    const payload = (await response.json().catch(() => null)) as
      | ({ translations?: FigmaKeyTranslation[] } & ErrorPayload)
      | null;
    throwIfFailed(
      response,
      payload,
      "figma_key_translations_failed",
      "Unable to load translations for linked keys.",
    );
    translations.push(...(payload?.translations ?? []));
  }
  return translations;
}

export type FigmaFrameSyncResult = {
  screenshotId: string;
  boundCount: number;
  /** Linked keys that are no longer in the project and were left out. */
  skippedCount?: number;
  replacedFrame: boolean;
};

export async function syncFigmaFrameVisualContext(input: {
  appUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  fileKey: string;
  figmaUrl: string;
  frame: DesignFrameExport;
}): Promise<FigmaFrameSyncResult> {
  const response = await fetch(apiUrl(input.appUrl, "/api/integrations/figma/visual-context"), {
    method: "POST",
    headers: buildRequestHeaders(input.appUrl, input.auth),
    body: JSON.stringify({
      projectId: input.projectId,
      fileKey: input.fileKey,
      nodeId: input.frame.nodeId,
      name: input.frame.name.slice(0, 256) || undefined,
      figmaUrl: input.figmaUrl,
      contentType: input.frame.contentType,
      imageBase64: input.frame.imageBase64,
      bindings: input.frame.bindings,
    }),
  });
  const payload = (await response.json().catch(() => null)) as
    | ({
        visualContext?: FigmaFrameSyncResult;
      } & ErrorPayload)
    | null;
  throwIfFailed(
    response,
    payload,
    "figma_visual_context_failed",
    "Unable to sync this frame to Hyperlocalise.",
  );
  if (!payload?.visualContext) {
    throw new HyperlocaliseClientError(
      "figma_visual_context_failed",
      "Unable to sync this frame to Hyperlocalise.",
    );
  }
  return payload.visualContext;
}

export type PreviewUnresolvedKey = {
  key: string;
  sourcePath: string | null;
  reason: "not_found" | "ambiguous";
};

export type PreviewBundleProblem = {
  code: string;
  path?: string;
  message: string;
};

export type FigmaPreviewUploadResult =
  | {
      status: "sent";
      captureId: string;
      revisionId: string;
      unresolved: PreviewUnresolvedKey[];
      warnings: PreviewBundleProblem[];
    }
  /** The bundle breaks the preview rules. The frame's last working preview stays. */
  | { status: "refused"; problems: PreviewBundleProblem[] }
  /** The project or the size rules out an upload, so the file has to be saved instead. */
  | { status: "unsupported"; reason: "too_large" | "not_native" };

/** Sends one frame's `.hlpreview.zip` to go-svc, which stores it as the frame's preview. */
export async function uploadFigmaPreview(input: {
  apiUrl: string;
  auth: string | FigmaResourceAuth;
  projectId: string;
  bytes: Uint8Array;
}): Promise<FigmaPreviewUploadResult> {
  const response = await fetch(
    apiUrl(
      input.apiUrl,
      `/v1/figma/projects/${encodeURIComponent(input.projectId)}/visual-context/previews`,
    ),
    {
      method: "POST",
      headers: {
        ...buildRequestHeaders(input.apiUrl, input.auth),
        "Content-Type": "application/zip",
      },
      body: new Blob([new Uint8Array(input.bytes)], { type: "application/zip" }),
    },
  );
  const payload = (await response.json().catch(() => null)) as
    | ({
        preview?: {
          captureId: string;
          revisionId: string;
          unresolved?: PreviewUnresolvedKey[];
          warnings?: PreviewBundleProblem[];
        };
        details?: { problems?: PreviewBundleProblem[] };
      } & ErrorPayload)
    | null;
  if (payload?.error === "visual_context_bundle_invalid") {
    return { status: "refused", problems: payload.details?.problems ?? [] };
  }
  if (payload?.error === "provider_cat_deferred") {
    return { status: "unsupported", reason: "not_native" };
  }
  if (response.status === 413) {
    return { status: "unsupported", reason: "too_large" };
  }
  throwIfFailed(response, payload, "figma_preview_failed", "Unable to send the HTML preview.");
  if (!payload?.preview) {
    throw new HyperlocaliseClientError("figma_preview_failed", "Unable to send the HTML preview.");
  }
  return {
    status: "sent",
    captureId: payload.preview.captureId,
    revisionId: payload.preview.revisionId,
    unresolved: payload.preview.unresolved ?? [],
    warnings: payload.preview.warnings ?? [],
  };
}
