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
import { createLogger } from "@/lib/log";
import { loadPipesAccessToken } from "@/lib/pipes/accounts";
import { isErr } from "@/lib/primitives/result/results";
import { readResponseBodyPrefix } from "@/lib/security/public-http-fetch";

import { NOTION_PIPES_SLUG } from "./constants";
import { normalizeNotionId } from "./page-id";
import type { NotionContentEdit, NotionMediaKind } from "./page-markdown";

const logger = createLogger("notion-client");

const API_BASE = "https://api.notion.com/v1";
/** Fixes the shape of every answer. The same as `apiVersion` in `internal/notion/client.go`. */
const API_VERSION = "2026-12-01";
const MAX_ATTEMPTS = 5;
const MAX_DOWNLOAD_ATTEMPTS = 3;
const MAX_WAIT_MS = 60_000;
const REQUEST_TIMEOUT_MS = 60_000;
const PAGE_SIZE = 100;
/** Blocks that Notion left out of a long page, which are read one by one. */
const MAX_UNKNOWN_BLOCKS = 100;
const MAX_CONTENT_EDITS = 100;
/** Notion takes larger files in parts only. */
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export type NotionErrorCode =
  | "notion_needs_reauthorization"
  /** The page doesn't exist, or it isn't shared with the connection. */
  | "notion_not_found"
  | "notion_refused"
  | "notion_unavailable";

export class NotionError extends Error {
  constructor(
    readonly code: NotionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "NotionError";
  }
}

type RichText = { plain_text?: string; mention?: unknown };

/** The value of a property as Notion sends it. Only what is read here is typed. */
export type NotionPropertyValue = {
  id: string;
  type: string;
  title?: RichText[];
  rich_text?: RichText[];
  select?: { name: string } | null;
  multi_select?: Array<{ name: string }>;
  status?: { name: string } | null;
  number?: number | null;
  checkbox?: boolean;
  date?: unknown;
  url?: string | null;
  email?: string | null;
  phone_number?: string | null;
  people?: Array<{ id: string }>;
  relation?: Array<{ id: string }>;
};

export type NotionPage = {
  id: string;
  url: string;
  title: string;
  lastEditedAt: string;
  trashed: boolean;
  icon: unknown;
  /** The data source of a row in a database. */
  dataSourceId: string | null;
  properties: Record<string, NotionPropertyValue>;
};

export type NotionDataSource = {
  id: string;
  title: string;
  properties: Record<string, NotionPropertySchema>;
};

export type NotionPropertySchema = {
  id: string;
  type: string;
  select?: { options?: Array<{ name: string }> };
  multi_select?: { options?: Array<{ name: string }> };
};

type ApiPage = {
  object?: string;
  id: string;
  url?: string;
  last_edited_time?: string;
  in_trash?: boolean;
  is_archived?: boolean;
  icon?: unknown;
  parent?: { type?: string; data_source_id?: string };
  properties?: Record<string, NotionPropertyValue>;
};

export function notionPlainText(parts: readonly RichText[] | undefined): string {
  return (parts ?? []).map((part) => part.plain_text ?? "").join("");
}

function readPage(raw: ApiPage): NotionPage {
  const properties = raw.properties ?? {};
  const title = Object.values(properties).find((property) => property.type === "title");
  return {
    id: normalizeNotionId(raw.id) ?? raw.id,
    url: raw.url ?? "",
    title: notionPlainText(title?.title).replaceAll(/\s+/g, " ").trim(),
    lastEditedAt: raw.last_edited_time ?? "",
    trashed: raw.in_trash === true || raw.is_archived === true,
    icon: raw.icon ?? null,
    dataSourceId: normalizeNotionId(raw.parent?.data_source_id ?? ""),
    properties,
  };
}

/** Text as Notion takes it: at most 2,000 characters in one part. */
export function notionRichText(text: string) {
  const characters = Array.from(text);
  const parts: Array<{ type: "text"; text: { content: string } }> = [];
  for (let start = 0; start < characters.length; start += 1000) {
    const content = characters.slice(start, start + 1000).join("");
    parts.push({ type: "text", text: { content } });
  }
  return parts;
}

/** Without this, Notion sends only the title of a page. It takes up to 100. */
function propertyQuery(ids: readonly string[]): string {
  if (ids.length === 0) return "";
  // Notion's ids come with their own percent signs, which belong to them.
  const list = ids.slice(0, 100).map((id) => `filter_properties=${encodeURIComponent(id)}`);
  return `?${list.join("&")}`;
}

function fileNameOf(address: string): string {
  const name = new URL(address).pathname.split("/").at(-1) || "file";
  try {
    return decodeURIComponent(name);
  } catch {
    // A percent sign that is part of the name.
    return name;
  }
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

function waitMs(response: Response, attempt: number): number {
  const seconds = Number.parseFloat(response.headers.get("retry-after") ?? "");
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 1000 * 2 ** (attempt - 1);
}

type RequestInput = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  form?: () => FormData;
  /** Only reads: safe to send again when it isn't known whether Notion got it. */
  reads?: boolean;
};

export class NotionClient {
  constructor(
    private readonly input: {
      accessToken: string;
      signal?: AbortSignal;
      fetchImpl?: typeof fetch;
      sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
    },
  ) {}

  private async request<Answer>(request: RequestInput): Promise<Answer> {
    const { method = "GET", path, body, form } = request;
    const { fetchImpl = fetch, sleep = wait, signal } = this.input;
    const reads = request.reads ?? method === "GET";
    for (let attempt = 1; ; attempt += 1) {
      let response: Response;
      let text: string;
      try {
        const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
        response = await fetchImpl(`${API_BASE}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${this.input.accessToken}`,
            "Notion-Version": API_VERSION,
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          },
          body: form ? form() : body === undefined ? undefined : JSON.stringify(body),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        text = await response.text();
      } catch (error) {
        signal?.throwIfAborted();
        if (reads && attempt < MAX_ATTEMPTS) {
          await sleep(1000 * attempt, signal);
          continue;
        }
        logger.warn({ path, error: String(error) }, "notion_request_failed");
        throw new NotionError("notion_unavailable", "Couldn't reach Notion.");
      }

      if (response.ok) {
        try {
          return JSON.parse(text) as Answer;
        } catch {
          throw new NotionError("notion_unavailable", "Notion sent an answer that can't be read.");
        }
      }
      // Notion did nothing with a request that it turned away for coming too soon.
      const tooSoon = response.status === 429 || response.status === 529;
      if (attempt < MAX_ATTEMPTS && (tooSoon || (reads && response.status >= 500))) {
        const ms = waitMs(response, attempt);
        if (ms <= MAX_WAIT_MS) {
          await sleep(ms, signal);
          continue;
        }
      }
      throw this.failure(response.status, text);
    }
  }

  private failure(status: number, text: string): NotionError {
    let message = "";
    try {
      message = (JSON.parse(text) as { message?: string }).message ?? "";
    } catch {
      // Not JSON: a proxy or an outage page.
    }
    if (status === 401) {
      return new NotionError(
        "notion_needs_reauthorization",
        "Reconnect Notion in Integrations, then try again.",
      );
    }
    if (status === 404) {
      return new NotionError(
        "notion_not_found",
        "The page was deleted, or it is no longer shared with Hyperlocalise.",
      );
    }
    if (status >= 400 && status < 500 && status !== 429) {
      return new NotionError("notion_refused", message || "Notion refused the request.");
    }
    return new NotionError("notion_unavailable", "Couldn't reach Notion.");
  }

  /** For a row of a database, `propertyIds` names the properties to read beside its title. */
  async getPage(id: string, propertyIds: readonly string[] = []): Promise<NotionPage> {
    return readPage(
      await this.request<ApiPage>({
        path: `/pages/${encodeURIComponent(id)}${propertyQuery(propertyIds)}`,
      }),
    );
  }

  private readMarkdown(id: string) {
    return this.request<{ markdown: string; truncated?: boolean; unknown_block_ids?: string[] }>({
      path: `/pages/${encodeURIComponent(id)}/markdown?markdown_version=v2`,
    });
  }

  /** The content of a page. `complete` is false when Notion left out a part of a long one. */
  async getMarkdown(id: string): Promise<{ markdown: string; complete: boolean }> {
    const answer = await this.readMarkdown(id);
    const parts = [answer.markdown];
    const pending = [...(answer.unknown_block_ids ?? [])];
    const seen = new Set<string>();
    let complete = !(answer.truncated && pending.length === 0);
    // Blocks Notion can't show are named here too, and answer "not found".
    while (pending.length > 0) {
      const blockId = pending.shift()!;
      if (seen.has(blockId)) continue;
      if (seen.size >= MAX_UNKNOWN_BLOCKS) return { markdown: parts.join("\n\n"), complete: false };
      seen.add(blockId);
      try {
        const part = await this.readMarkdown(blockId);
        parts.push(part.markdown);
        pending.push(...(part.unknown_block_ids ?? []));
        if (part.truncated && !part.unknown_block_ids?.length) complete = false;
      } catch (error) {
        if (!(error instanceof NotionError) || error.code === "notion_unavailable") throw error;
        complete = false;
      }
    }
    return { markdown: parts.join("\n\n"), complete };
  }

  async getDataSource(id: string): Promise<NotionDataSource> {
    const raw = await this.request<{
      id: string;
      title?: RichText[];
      name?: string;
      properties?: NotionDataSource["properties"];
    }>({ path: `/data_sources/${encodeURIComponent(id)}` });
    return {
      id: normalizeNotionId(raw.id) ?? raw.id,
      title: notionPlainText(raw.title) || raw.name || "",
      properties: raw.properties ?? {},
    };
  }

  /** The rows of a database in parts, each with the cursor that the part after it starts at. */
  async *listRows(
    dataSource: NotionDataSource,
    startAt?: string,
  ): AsyncGenerator<{ rows: NotionPage[]; next: string | null }> {
    const query = propertyQuery(Object.values(dataSource.properties).map(({ id }) => id));
    let cursor: string | null | undefined = startAt;
    do {
      const answer: { results: ApiPage[]; next_cursor?: string | null } = await this.request({
        method: "POST",
        path: `/data_sources/${encodeURIComponent(dataSource.id)}/query${query}`,
        body: { page_size: PAGE_SIZE, ...(cursor ? { start_cursor: cursor } : {}) },
        reads: true,
      });
      cursor = answer.next_cursor;
      yield {
        rows: answer.results.filter(({ object }) => object !== "data_source").map(readPage),
        next: cursor ?? null,
      };
    } while (cursor);
  }

  async createPage(input: {
    parent: { page_id: string } | { data_source_id: string };
    properties: Record<string, unknown>;
    icon?: unknown;
  }): Promise<NotionPage> {
    return readPage(await this.request<ApiPage>({ method: "POST", path: "/pages", body: input }));
  }

  async updateProperties(id: string, properties: Record<string, unknown>): Promise<void> {
    await this.request({
      method: "PATCH",
      path: `/pages/${encodeURIComponent(id)}`,
      body: { properties },
    });
  }

  private patchMarkdown(id: string, body: Record<string, unknown>) {
    return this.request({
      method: "PATCH",
      path: `/pages/${encodeURIComponent(id)}/markdown?markdown_version=v2`,
      body,
    });
  }

  /** Replaces the content. Notion refuses when a page inside this one would be deleted by it. */
  async replaceMarkdown(id: string, markdown: string): Promise<void> {
    await this.patchMarkdown(id, {
      type: "replace_content",
      replace_content: { new_str: markdown, allow_deleting_content: false },
    });
  }

  async editMarkdown(id: string, edits: readonly NotionContentEdit[]): Promise<void> {
    for (let start = 0; start < edits.length; start += MAX_CONTENT_EDITS) {
      await this.patchMarkdown(id, {
        type: "update_content",
        update_content: {
          content_updates: edits.slice(start, start + MAX_CONTENT_EDITS),
          allow_deleting_content: false,
        },
      });
    }
  }

  /** The paragraphs of a page by their text, also those inside other blocks. */
  async findParagraphs(pageId: string, texts: ReadonlySet<string>) {
    const found = new Map<string, { id: string; parentId: string }>();
    const parents = [pageId];
    while (parents.length > 0 && found.size < texts.size) {
      const parentId = parents.shift()!;
      let cursor: string | null | undefined;
      do {
        const query = `page_size=${PAGE_SIZE}${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ""}`;
        const answer = await this.request<{
          results: Array<{
            id: string;
            type: string;
            has_children?: boolean;
            paragraph?: { rich_text?: RichText[] };
          }>;
          next_cursor?: string | null;
        }>({ path: `/blocks/${encodeURIComponent(parentId)}/children?${query}` });
        for (const block of answer.results) {
          const text = notionPlainText(block.paragraph?.rich_text).trim();
          if (texts.has(text)) found.set(text, { id: block.id, parentId });
          if (block.has_children && block.type !== "child_page") parents.push(block.id);
        }
        cursor = answer.next_cursor;
      } while (cursor);
    }
    return found;
  }

  /** Puts a file after a paragraph. */
  async addFileAfter(input: {
    paragraph: { id: string; parentId: string };
    kind: NotionMediaKind;
    fileUploadId: string;
    caption: string;
  }): Promise<void> {
    const { paragraph, kind } = input;
    await this.request({
      method: "PATCH",
      path: `/blocks/${encodeURIComponent(paragraph.parentId)}/children`,
      body: {
        position: { type: "after_block", after_block: { id: paragraph.id } },
        children: [
          {
            type: kind,
            [kind]: {
              type: "file_upload",
              file_upload: { id: input.fileUploadId },
              caption: notionRichText(input.caption),
            },
          },
        ],
      },
    });
  }

  async deleteBlock(id: string): Promise<void> {
    await this.request({ method: "DELETE", path: `/blocks/${encodeURIComponent(id)}` });
  }

  /** Null when the file is gone or too large to copy. */
  private async download(address: string): Promise<Blob | null> {
    const { fetchImpl = fetch, sleep = wait, signal } = this.input;
    for (let attempt = 1; ; attempt += 1) {
      let problem: string;
      try {
        const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
        // The address holds its own signature. The access token must not go there.
        const response = await fetchImpl(address, {
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        const size = Number(response.headers.get("content-length") ?? 0);
        if (response.ok && size <= MAX_FILE_BYTES) {
          // The size is not always given, so reading stops at the limit too.
          const { body, truncated } = await readResponseBodyPrefix(response, MAX_FILE_BYTES);
          const type = response.headers.get("content-type") ?? "";
          return truncated ? null : new Blob([Buffer.from(body)], { type });
        }
        await response.body?.cancel();
        if (response.status < 500 && response.status !== 429) return null;
        problem = `status ${response.status}`;
      } catch (error) {
        signal?.throwIfAborted();
        problem = String(error);
      }
      if (attempt >= MAX_DOWNLOAD_ATTEMPTS) {
        // The address is left out of the log, because it opens the file.
        logger.warn({ error: problem }, "notion_file_download_failed");
        throw new NotionError("notion_unavailable", "Couldn't download a file from Notion.");
      }
      await sleep(1000 * attempt, signal);
    }
  }

  /** Copies a file that Notion stores. Null when it is gone or too large to copy. */
  async copyFile(address: string): Promise<string | null> {
    const content = await this.download(address);
    if (!content) return null;
    const name = fileNameOf(address);
    const upload = await this.request<{ id: string }>({
      method: "POST",
      path: "/file_uploads",
      body: { mode: "single_part", filename: name, content_type: content.type || undefined },
    });
    await this.request({
      method: "POST",
      path: `/file_uploads/${encodeURIComponent(upload.id)}/send`,
      form: () => {
        const form = new FormData();
        form.set("file", content, name);
        return form;
      },
    });
    return upload.id;
  }
}

/** A client for the Notion account of the person who saved the automation. */
export async function loadNotionClient(input: {
  organizationId: string;
  workosUserId: string | undefined;
  signal?: AbortSignal;
}): Promise<NotionClient> {
  if (!input.workosUserId) {
    throw new Error("notion_not_connected");
  }
  const token = await loadPipesAccessToken({
    provider: NOTION_PIPES_SLUG,
    localOrganizationId: input.organizationId,
    workosUserId: input.workosUserId,
  });
  if (isErr(token)) {
    throw new Error(
      token.error.code === "pipes_needs_reauthorization"
        ? "notion_needs_reauthorization"
        : token.error.code === "pipes_not_connected"
          ? "notion_not_connected"
          : "notion_unavailable",
    );
  }
  return new NotionClient({ accessToken: token.value, signal: input.signal });
}
