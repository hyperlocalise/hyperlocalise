import type { ProjectString } from "../page/match-strings";

/** Baked in at build time (see `vite.config.ts`). */
declare const HYPERLOCALISE_PUBLIC_API_URL: string;

const PAGE_SIZE = 100;
const STRINGS_PAGE_SIZE = 1_000;
/** Enough for large products; past it, choose a file or label. */
export const MAX_STRINGS = 50_000;
/** Keys one request for translations takes. */
const MAX_KEYS = 100;
const MAX_KEYS_LENGTH = 6_000;
const SOURCE_INSTANCE = "browser-extension";

export type Project = {
  id: string;
  name: string;
  source: "native" | "external_tms";
  sourceLocale: string | null;
  targetLocales: string[];
};
export type Branch = { name: string; isDefault: boolean; status: string };
export type StringScope = { filePath: string; tag: string };
export type Translation = {
  stringId: string;
  text: string;
  status: "draft" | "needs_review" | "approved" | "rejected";
  updatedAt: string;
};
export type BundleProblem = { code: string; path?: string; message: string };
export type MarkerBox = { left: number; top: number; width: number; height: number };
export type ScreenshotMarker = { key: string; filePath?: string; marker: MarkerBox };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly problems: BundleProblem[] = [],
  ) {
    super(message);
  }
}

type Page<Name extends string, Item> = Record<Name, Item[]> & { pagination: { total: number } };

export class HyperlocaliseClient {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string = HYPERLOCALISE_PUBLIC_API_URL,
  ) {}

  private async request<Body>(path: string, init: ApiRequest = {}): Promise<Body> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        credentials: "omit",
        headers: { "x-api-key": this.apiKey, ...init.headers },
      });
    } catch {
      throw new ApiError(0, "offline", "Hyperlocalise can't be reached. Check your connection.");
    }
    const body = (await response.json().catch(() => null)) as
      | (Body & {
          error?: string;
          message?: string;
          details?: { problems?: BundleProblem[] };
        })
      | null;
    if (!response.ok || body === null) {
      throw new ApiError(
        response.status,
        body?.error ?? "unknown",
        messageFor(response.status, body?.message),
        body?.details?.problems ?? [],
      );
    }
    return body;
  }

  private json(method: string, body: unknown): ApiRequest {
    return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  }

  private async pages<Name extends string, Item>(path: string, name: Name): Promise<Item[]> {
    const items: Item[] = [];
    const separator = path.includes("?") ? "&" : "?";
    for (;;) {
      const page = await this.request<Page<Name, Item>>(
        `${path}${separator}limit=${PAGE_SIZE}&offset=${items.length}`,
      );
      items.push(...page[name]);
      if (page[name].length === 0 || items.length >= page.pagination.total) return items;
    }
  }

  private project(projectId: string) {
    return `/v1/projects/${encodeURIComponent(projectId)}`;
  }

  /** Projects of an external TMS take no previews or screenshots. */
  async projects(): Promise<Project[]> {
    const projects = await this.pages<"projects", Project>("/v1/projects", "projects");
    return projects.filter(({ source }) => source === "native");
  }

  async branches(projectId: string): Promise<Branch[]> {
    const branches = await this.pages<"branches", Branch>(
      `${this.project(projectId)}/branches`,
      "branches",
    );
    return branches.filter(({ status }) => status === "active");
  }

  /** Each branch has its own copy of a string, so `branch` is what makes the IDs right to save to. */
  async strings(
    projectId: string,
    branch: string | null,
    scope: StringScope,
  ): Promise<{ strings: ProjectString[]; total: number }> {
    const strings: ProjectString[] = [];
    for (;;) {
      const page = await this.request<
        Page<"strings", { id: string; key: string; sourceText: string; filePath: string | null }>
      >(
        `${this.project(projectId)}/strings/search`,
        this.json("POST", {
          limit: STRINGS_PAGE_SIZE,
          offset: strings.length,
          ...(branch ? { branch } : {}),
          ...(scope.filePath ? { filePath: scope.filePath } : {}),
          ...(scope.tag ? { tags: [scope.tag] } : {}),
        }),
      );
      for (const { id, key, sourceText, filePath } of page.strings) {
        strings.push({ id, key, text: sourceText, filePath });
      }
      const { total } = page.pagination;
      if (page.strings.length === 0 || strings.length >= Math.min(total, MAX_STRINGS)) {
        return { strings, total };
      }
    }
  }

  /** The translations of these strings by string ID. Strings without one are not in it. */
  async translations(
    projectId: string,
    locale: string,
    strings: readonly ProjectString[],
  ): Promise<Map<string, Translation>> {
    const wanted = new Set(strings.map(({ id }) => id));
    const found = new Map<string, Translation>();
    for (const keys of keyBatches(strings)) {
      const query = new URLSearchParams([["locale", locale], ...keys.map((key) => ["key", key])]);
      const translations = await this.pages<"translations", Translation>(
        `${this.project(projectId)}/translations?${query.toString()}`,
        "translations",
      );
      for (const translation of translations) {
        if (wanted.has(translation.stringId)) found.set(translation.stringId, translation);
      }
    }
    return found;
  }

  private translationPath(projectId: string, stringId: string, locale: string) {
    return `${this.project(projectId)}/strings/${stringId}/translations/${encodeURIComponent(locale)}`;
  }

  async translation(
    projectId: string,
    stringId: string,
    locale: string,
  ): Promise<Translation | null> {
    try {
      const { translation } = await this.request<{ translation: Translation }>(
        this.translationPath(projectId, stringId, locale),
      );
      return translation;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) return null;
      throw cause;
    }
  }

  async saveTranslation(
    projectId: string,
    stringId: string,
    locale: string,
    change: { text: string; status: "needs_review" | "approved" },
  ): Promise<Translation> {
    try {
      const { translation } = await this.request<{ translation: Translation }>(
        this.translationPath(projectId, stringId, locale),
        this.json("PUT", change),
      );
      return translation;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) {
        throw new ApiError(
          403,
          cause.code,
          "This API key may not save this. Approving, and changing an approved translation, needs an admin, localization manager or reviewer.",
        );
      }
      throw cause;
    }
  }

  /** Sends a bundle. One with the same screen, locale, size and variant is updated. */
  async sendPreview(
    projectId: string,
    branch: string,
    zip: Uint8Array<ArrayBuffer>,
  ): Promise<{ captureId: string; unresolved: { key: string }[]; warnings: BundleProblem[] }> {
    const query = new URLSearchParams({ sourceInstance: SOURCE_INSTANCE });
    if (branch) query.set("branch", branch);
    const { preview } = await this.request<{
      preview: { captureId: string; unresolved?: { key: string }[]; warnings?: BundleProblem[] };
    }>(`${this.project(projectId)}/previews?${query.toString()}`, {
      method: "POST",
      headers: { "Content-Type": "application/zip" },
      body: new Blob([zip], { type: "application/zip" }),
    });
    return {
      captureId: preview.captureId,
      unresolved: preview.unresolved ?? [],
      warnings: preview.warnings ?? [],
    };
  }

  /** Sends a screenshot with its strings marked, in place of the one with its name if asked. */
  async sendScreenshot(input: {
    projectId: string;
    branch: string;
    name: string;
    fileName: string;
    image: { blob: Blob; width: number; height: number };
    markers: ScreenshotMarker[];
    updateExisting: boolean;
  }): Promise<{ screenshotId: string; updated: boolean }> {
    const { image, name } = input;
    const screenshots = `${this.project(input.projectId)}/screenshots`;
    const file = {
      filename: input.fileName,
      contentType: image.blob.type,
      byteSize: image.blob.size,
    };
    const existing = input.updateExisting ? await this.screenshotNamed(input) : null;
    if (existing) {
      const started = await this.request<{
        replacement: { id: string; filename: string };
        upload: SignedUpload;
      }>(`${screenshots}/${existing}/replacement`, this.json("POST", file));
      await putFile(started.upload, image.blob);
      await this.request(
        `${screenshots}/${existing}/replacement/${started.replacement.id}/finalize`,
        // The markers below are exact, so nothing has to look for them in the picture.
        this.json("POST", {
          filename: started.replacement.filename,
          relocate: input.markers.length === 0,
        }),
      );
      if (input.markers.length > 0) {
        await this.request(
          `${screenshots}/${existing}/markers`,
          this.json("POST", { markers: input.markers }),
        );
      }
      return { screenshotId: existing, updated: true };
    }
    const created = await this.request<{ screenshot: { id: string }; upload: SignedUpload }>(
      screenshots,
      this.json("POST", {
        ...file,
        name,
        width: image.width,
        height: image.height,
        markers: input.markers,
        ...(input.branch ? { branch: input.branch } : {}),
      }),
    );
    await putFile(created.upload, image.blob);
    await this.request(`${screenshots}/${created.screenshot.id}/finalize`, this.json("POST", {}));
    return { screenshotId: created.screenshot.id, updated: false };
  }

  private async screenshotNamed(input: { projectId: string; branch: string; name: string }) {
    const query = new URLSearchParams({ name: input.name, status: "ready", limit: "10" });
    if (input.branch) query.set("branch", input.branch);
    const { screenshots } = await this.request<{
      screenshots: { id: string; branch: string | null }[];
    }>(`${this.project(input.projectId)}/screenshots?${query.toString()}`);
    // A branch lists the main branch's screenshots too. Those stay as they are.
    return screenshots.find(({ branch }) => (branch ?? "") === input.branch)?.id ?? null;
  }
}

/** Distinct keys, few and short enough for one address each time. */
function keyBatches(strings: readonly ProjectString[]): string[][] {
  const batches: string[][] = [];
  let length = 0;
  for (const key of new Set(strings.map(({ key }) => key))) {
    const size = encodeURIComponent(key).length + 5;
    const last = batches.at(-1);
    if (last && last.length < MAX_KEYS && length + size <= MAX_KEYS_LENGTH) {
      last.push(key);
      length += size;
    } else {
      batches.push([key]);
      length = size;
    }
  }
  return batches;
}

type ApiRequest = Omit<RequestInit, "headers"> & { headers?: Record<string, string> };
type SignedUpload = { url: string; method: string; headers: Record<string, string[]> };

async function putFile(upload: SignedUpload, blob: Blob) {
  const headers = new Headers();
  for (const [name, values] of Object.entries(upload.headers)) {
    // The browser sets these itself.
    if (!/^(content-length|host)$/i.test(name)) headers.set(name, values.join(","));
  }
  const response = await fetch(upload.url, {
    method: upload.method,
    headers,
    body: blob,
    credentials: "omit",
  }).catch(() => null);
  if (!response?.ok) {
    throw new ApiError(
      response?.status ?? 0,
      "upload_failed",
      "The picture could not be uploaded. Try again.",
    );
  }
}

function messageFor(status: number, message: string | undefined): string {
  if (status === 401) return "This API key does not work. It may have been revoked.";
  if (status === 403) {
    return "This API key may not do this. It needs to read projects, and read and write strings.";
  }
  if (status === 429) return "Too many requests. Wait a minute and try again.";
  return message ?? "Something went wrong. Try again.";
}
