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
 * What a site with version 0.1.0 of our WordPress plugin sends us, in the plugin's order and with
 * its bodies. Sites update when they like, so do not follow later versions of the plugin here: add
 * a new helper for them. The original is `apps/hyperlocalise-wp/src/api-client.php` and
 * `translation-service.php`.
 */
import { createHash, randomUUID } from "node:crypto";

import { e2eUrl } from "../constants";
import { PUBLIC_API_URL } from "./public-api";

/** The text of a post by the plugin's keys, such as `title` and `content.0.0.0`. */
export type PostSegments = Record<string, string>;

/** What the plugin keeps on a post about the job it sent. */
export type SentPost = {
  jobId: string;
  sourcePath: string;
  sourceHash: string;
  targetLocales: string[];
};

/** A translation the plugin saves as a draft: what is left out stays in the source language. */
export type SavedDraft = { translations: PostSegments; untranslated: number };

/** An answer the plugin shows as an error: it looks its message up by `code`. */
export class WordPressPluginError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(`${status} ${code}`);
  }
}

type Project = { id: string; name: string; sourceLocale: string; targetLocales: string[] };

/** `wp_json_encode` with the plugin's flags: four spaces, and slashes and accents as they are. */
const encodeSegments = (segments: PostSegments) => JSON.stringify(segments, null, 4);
const hashSegments = (segments: PostSegments) =>
  createHash("sha256").update(encodeSegments(segments)).digest("hex");

/** A WordPress site whose plugin has this API key and, once chosen, this project. */
export function wordPressSite(apiKey: string, projectId = "") {
  const site = `blog-${randomUUID().slice(0, 8)}-example-com`;

  async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(url, {
      ...init,
      headers: {
        Accept: "application/json",
        "x-api-key": apiKey,
        "User-Agent": "hyperlocalise-wp/0.1.0; https://blog.example.com/",
        ...init.headers,
      },
    });
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) {
      throw new WordPressPluginError(body?.error ?? `http_${response.status}`, response.status);
    }
    return body as T;
  }

  const api = <T>(path: string) => request<T>(`${PUBLIC_API_URL}/v1${path}`);
  const app = <T>(path: string, init?: RequestInit) => request<T>(e2eUrl(`/api/v1${path}`), init);

  async function upload(sourcePath: string, segments: PostSegments, sourceLocale: string) {
    const boundary = `hyperlocalise-${randomUUID()}`;
    const fields = {
      projectId,
      sourcePath,
      sourceHash: hashSegments(segments),
      sourceLocale,
    };
    const body = [
      ...Object.entries(fields).map(
        ([name, value]) =>
          `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${sourcePath.split("/").at(-1)}"\r\n`,
      `Content-Type: application/json\r\n\r\n${encodeSegments(segments)}\r\n--${boundary}--\r\n`,
    ].join("");
    const { file } = await app<{ file: { id: string } }>("/files", {
      method: "POST",
      headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
      body,
    });
    return file.id;
  }

  return {
    site,

    /** The settings page: who the key belongs to, what it may do, and the projects to choose from. */
    async connect() {
      const { principal } = await api<{ principal: { permissions: string[] } }>("/me");
      const { projects } = await api<{ projects: Project[] }>("/projects?limit=100");
      return { permissions: principal.permissions, projects };
    },

    /**
     * "Send for translation" on a post, into every language of the project unless `targetLocales`
     * says otherwise.
     */
    async send(
      post: { id: number; segments: PostSegments; type?: string },
      targetLocales?: string[],
    ): Promise<SentPost> {
      const { project } = await api<{ project: Project }>(`/projects/${projectId}`);
      const { id, segments, type = "post" } = post;
      const sourcePath = `wordpress/${site}/${type}/${id}.json`;
      const locales = targetLocales ?? project.targetLocales;
      const sourceFileId = await upload(sourcePath, segments, project.sourceLocale);
      const { job } = await app<{ job: { id: string; status: string } }>("/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "file",
          projectId,
          fileInput: {
            sourceFileId,
            fileFormat: "json",
            sourceLocale: project.sourceLocale,
            targetLocales: locales,
            metadata: { source: "wordpress", site, postId: String(id), postType: type },
          },
        }),
      });
      return {
        jobId: job.id,
        sourcePath,
        sourceHash: hashSegments(segments),
        targetLocales: locales,
      };
    },

    /** The record of a post that was sent, as the plugin keeps it. */
    describe: (sent: Omit<SentPost, "sourceHash">, segments: PostSegments): SentPost => ({
      ...sent,
      sourceHash: hashSegments(segments),
    }),

    /** "Check status", which WP-Cron also does every five minutes while a job is not finished. */
    async checkStatus(sent: SentPost) {
      const { job } = await api<{ job: { status: string; lastError?: string | null } }>(
        `/jobs/${sent.jobId}/status`,
      );
      return { status: job.status, lastError: job.lastError ?? null };
    },

    /**
     * "Save translations": the draft of each language, or null where nothing is translated. The
     * plugin refuses a post whose text is no longer what it sent.
     */
    async save(sent: SentPost, segments: PostSegments): Promise<Record<string, SavedDraft | null>> {
      if (sent.sourceHash !== hashSegments(segments)) {
        throw new Error("source_changed");
      }
      const drafts: Record<string, SavedDraft | null> = {};
      for (const locale of sent.targetLocales) {
        const query = `sourcePath=${encodeURIComponent(sent.sourcePath)}&locale=${encodeURIComponent(locale)}`;
        const downloaded = await app<PostSegments>(
          `/projects/${projectId}/translations/download?${query}`,
        );
        const translations = Object.fromEntries(
          Object.entries(segments).flatMap(([key, source]) => {
            const text = downloaded[key];
            // A download holds the source text of a string that has no translation.
            return text?.trim() && text !== source ? [[key, text]] : [];
          }),
        );
        const untranslated = Object.keys(segments).length - Object.keys(translations).length;
        drafts[locale] =
          Object.keys(translations).length > 0 ? { translations, untranslated } : null;
      }
      return drafts;
    },
  };
}
