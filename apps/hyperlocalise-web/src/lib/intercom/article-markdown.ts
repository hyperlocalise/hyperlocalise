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
import { createHash } from "node:crypto";

import { normalizeSourcePath } from "@/lib/file-storage/records";

export type IntercomArticleFields = {
  title: string;
  description: string;
  body: string;
};

export function slugifyIntercomPathSegment(value: string, fallback: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback.trim() || "item";
}

export function buildIntercomArticleSourcePath(input: {
  helpCenterId: string;
  articleId: string;
  helpCenterName?: string | null;
  /** Used in place of a folder named after the Help Center. */
  projectFolder?: string;
  articleTitle?: string | null;
}): string {
  const helpCenterId = input.helpCenterId.trim();
  const articleId = input.articleId.trim();
  const folder =
    input.projectFolder ??
    `intercom/${slugifyIntercomPathSegment(input.helpCenterName ?? "", helpCenterId)}`;
  const articleSlug = slugifyIntercomPathSegment(input.articleTitle ?? "", articleId);
  return normalizeSourcePath(`${folder}/${articleSlug}.md`);
}

export function intercomArticleTitleFromSourcePath(sourcePath: string): string {
  const filename = sourcePath.split("/").pop() ?? sourcePath;
  return filename.replace(/\.md$/i, "") || sourcePath;
}

export function isLegacyIntercomJsonSourcePath(sourcePath: string): boolean {
  return sourcePath.toLowerCase().endsWith(".json");
}

export type IntercomArticlePathAssignment = {
  id: string;
  title?: string | null;
};

export type IntercomPersistedArticlePath = {
  articleId: string;
  sourcePath: string;
  status?: string | null;
  helpCenterId?: string | null;
};

function nextUnusedIntercomArticleSourcePath(input: {
  helpCenterId: string;
  articleId: string;
  helpCenterName?: string | null;
  /** Used in place of a folder named after the Help Center. */
  projectFolder?: string;
  articleTitle?: string | null;
  usedPaths: ReadonlySet<string>;
}): string {
  const candidates = [input.articleTitle ?? "", `${input.articleTitle ?? ""}-${input.articleId}`];
  for (const articleTitle of candidates) {
    const sourcePath = buildIntercomArticleSourcePath({
      helpCenterId: input.helpCenterId,
      articleId: input.articleId,
      helpCenterName: input.helpCenterName,
      projectFolder: input.projectFolder,
      articleTitle,
    });
    if (!input.usedPaths.has(sourcePath)) {
      return sourcePath;
    }
  }

  for (let suffix = 2; ; suffix += 1) {
    const sourcePath = buildIntercomArticleSourcePath({
      helpCenterId: input.helpCenterId,
      articleId: input.articleId,
      helpCenterName: input.helpCenterName,
      projectFolder: input.projectFolder,
      articleTitle: `${input.articleTitle ?? ""}-${input.articleId}-${suffix}`,
    });
    if (!input.usedPaths.has(sourcePath)) {
      return sourcePath;
    }
  }
}

export function assignIntercomArticleSourcePaths(input: {
  helpCenterId: string;
  helpCenterName?: string | null;
  /** Used in place of a folder named after the Help Center. */
  projectFolder?: string;
  articles: readonly IntercomArticlePathAssignment[];
  existingMappings?: readonly IntercomPersistedArticlePath[];
}): Map<string, string> {
  const reuseMappings = (input.existingMappings ?? []).filter(
    (mapping) => !mapping.helpCenterId || mapping.helpCenterId === input.helpCenterId,
  );
  const existingByArticleId = new Map(
    reuseMappings.map((mapping) => [mapping.articleId, mapping.sourcePath]),
  );
  const usedPaths = new Set(
    (input.existingMappings ?? [])
      .filter((mapping) => mapping.status !== "archived")
      .filter((mapping) => !isLegacyIntercomJsonSourcePath(mapping.sourcePath))
      .map((mapping) => mapping.sourcePath),
  );
  const sourcePathByArticleId = new Map<string, string>();

  for (const article of input.articles) {
    const existingPath = existingByArticleId.get(article.id);
    if (existingPath && !isLegacyIntercomJsonSourcePath(existingPath)) {
      usedPaths.add(existingPath);
      sourcePathByArticleId.set(article.id, existingPath);
      continue;
    }

    const sourcePath = nextUnusedIntercomArticleSourcePath({
      helpCenterId: input.helpCenterId,
      articleId: article.id,
      helpCenterName: input.helpCenterName,
      projectFolder: input.projectFolder,
      articleTitle: article.title,
      usedPaths,
    });
    usedPaths.add(sourcePath);
    sourcePathByArticleId.set(article.id, sourcePath);
  }

  return sourcePathByArticleId;
}

const INTERCOM_ARTICLE_FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const INTERCOM_ARTICLE_FRONTMATTER_FIELD_PATTERN = /^([A-Za-z0-9_-]+):\s*(.*)$/;

export function serializeIntercomArticleMarkdown(payload: IntercomArticleFields): string {
  const yaml = [
    `title: ${quoteIntercomYamlScalar(payload.title)}`,
    `description: ${quoteIntercomYamlScalar(payload.description)}`,
  ].join("\n");
  const body = payload.body.replace(/^\n+/, "");
  return `---\n${yaml}\n---\n${body}`;
}

export function parseIntercomArticleMarkdown(markdown: string): IntercomArticleFields {
  const match = INTERCOM_ARTICLE_FRONTMATTER_PATTERN.exec(markdown);
  if (!match) {
    return {
      title: "",
      description: "",
      body: markdown,
    };
  }

  const fields: Record<string, string> = {};
  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    const field = INTERCOM_ARTICLE_FRONTMATTER_FIELD_PATTERN.exec(line);
    if (!field || /^\s/.test(line)) {
      continue;
    }
    const key = field[1] ?? "";
    const value = unquoteIntercomYamlScalar((field[2] ?? "").trim());
    if (key) {
      fields[key] = value;
    }
  }

  return {
    title: fields.title?.trim() ?? "",
    description: fields.description?.trim() ?? "",
    body: markdown.slice(match[0].length),
  };
}

function quoteIntercomYamlScalar(value: string) {
  return JSON.stringify(value);
}

function unquoteIntercomYamlScalar(value: string) {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "string") {
        return parsed;
      }
    } catch {
      // YAML double-quoted scalars are JSON-like; keep the inner text.
    }
    return trimmed.slice(1, -1).replaceAll('\\"', '"');
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }
  return trimmed;
}

export function hashIntercomArticleContent(payload: IntercomArticleFields): string {
  return hashIntercomTranslationValues(payload);
}

export function hashIntercomTranslationValues(values: {
  title?: string;
  description?: string;
  body?: string;
}): string {
  const canonical = JSON.stringify({
    title: values.title ?? "",
    description: values.description ?? "",
    body: values.body ?? "",
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

/** `remoteHash` is of the text that Intercom made of the push, which can differ from what was sent. */
export function encodeIntercomLastPushRecord(hash: string, remoteHash: string): string {
  return `${hash}:${remoteHash}`;
}

export function shouldSkipUnchangedIntercomHash(input: {
  lastHash: string;
  nextHash: string;
  overwriteIntercomDrafts: boolean;
}): boolean {
  return input.lastHash === input.nextHash && !input.overwriteIntercomDrafts;
}

export function parseIntercomLastPushRecord(value: string | undefined): {
  hash: string;
  remoteHash: string;
} {
  const [hash = "", remoteHash = hash] = (value ?? "").split(":");
  return { hash, remoteHash };
}

/** Whether Intercom's text is one that was imported or pushed last, so nobody edited it there since. */
export function isKnownIntercomText(input: {
  hash: string;
  importedHash: string | undefined;
  lastPush: string | undefined;
}): boolean {
  const lastPush = parseIntercomLastPushRecord(input.lastPush);
  return [input.importedHash, lastPush.hash, lastPush.remoteHash].includes(input.hash);
}

export function mergeIntercomLocalePushPayload(input: {
  approved: Partial<IntercomArticleFields>;
  remote?: Partial<IntercomArticleFields> | null;
}): IntercomArticleFields | null {
  if (Object.keys(input.approved).length === 0) {
    return null;
  }

  const title = input.approved.title?.trim() ?? "";
  const body = input.approved.body?.trim() ?? "";
  if (!title || !body) {
    return null;
  }

  return {
    title,
    description: input.approved.description || input.remote?.description || "",
    body: input.approved.body ?? "",
  };
}

export function toIntercomArticleFields(input: {
  title?: string | null;
  description?: string | null;
  body?: string | null;
}): IntercomArticleFields {
  return {
    title: input.title?.trim() ?? "",
    description: input.description?.trim() ?? "",
    body: input.body ?? "",
  };
}
