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
import { normalizeLocaleCodeMapping } from "@/lib/i18n/locale-code-mapping";
import { and, asc, eq, inArray } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type {
  OtaDistributionFormat,
  OtaManifestSnapshot,
  OtaReleaseContents,
} from "@/lib/database/schema/ota";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";

import { exportPathFromSourcePath } from "./export-path";
import {
  findAndroidResourceNameCollisions,
  serializeOtaFile,
  toOtaPublicFormat,
  type AndroidResourceNameCollision,
} from "./formats";
import { buildOtaLanguageMapping } from "./locale-delivery";
import {
  findDeliverableTranslationIds,
  loadProjectDeliveryRequirement,
} from "@/lib/projects/delivery/delivery-requirement";

export type OtaSnapshotFile = {
  relativePath: string;
  body: Buffer;
};

/** Why a visible key is left out of one locale's file. */
export type OtaExclusionReason =
  | "untranslated"
  | "not_approved"
  | "waiting_for_reviews"
  | "source_outdated";

/** What one locale's file ships, by key, before serialization. */
export type OtaSnapshotEntries = {
  locale: string;
  exportPath: string;
  sourcePath: string;
  fileId: string;
  entries: Array<{ keyId: string; key: string; text: string }>;
  excluded: Array<{ keyId: string; key: string; reason: OtaExclusionReason }>;
};

export type OtaReleaseSnapshot = {
  manifest: OtaManifestSnapshot;
  files: OtaSnapshotFile[];
  /** The same content as `files`, by key, with the keys each file leaves out. */
  entries: OtaSnapshotEntries[];
};

export type OtaSnapshotError = {
  code: "android_resource_name_collision";
  collisions: Array<AndroidResourceNameCollision & { sourcePath: string }>;
};

type SnapshotFile = {
  id: string;
  sourcePath: string;
  exportPath: string;
};

function unixTimestampSeconds(date = new Date()): number {
  return Math.floor(date.getTime() / 1000);
}

function projectLocaleSet(project: {
  sourceLocale: string | null;
  targetLocales: string[];
}): Set<string> {
  const locales = new Set<string>();
  if (project.sourceLocale) {
    locales.add(canonicalizeLocale(project.sourceLocale) ?? project.sourceLocale);
  }
  for (const locale of project.targetLocales) {
    locales.add(canonicalizeLocale(locale) ?? locale);
  }
  return locales;
}

async function loadSnapshotFiles(
  projectId: string,
  fileIds: readonly string[],
  branchName: string,
  client: DatabaseClient,
): Promise<SnapshotFile[]> {
  if (fileIds.length === 0) {
    return [];
  }

  const rows = await client
    .select({
      id: schema.repositorySourceFiles.id,
      sourcePath: schema.repositorySourceFiles.sourcePath,
    })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.branchName, branchName),
        inArray(schema.repositorySourceFiles.id, [...fileIds]),
      ),
    );

  const pathById = new Map(rows.map((row) => [row.id, row.sourcePath]));
  return fileIds.flatMap((fileId) => {
    const sourcePath = pathById.get(fileId);
    if (!sourcePath) {
      return [];
    }
    return [{ id: fileId, sourcePath, exportPath: exportPathFromSourcePath(sourcePath) }];
  });
}

/** The project's export codes by locale. */
export async function loadOtaLanguageMapping(
  projectId: string,
  client: DatabaseClient,
): Promise<Record<string, string>> {
  const [project] = await client
    .select({ localeCodeMapping: schema.projects.localeCodeMapping })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .limit(1);
  return normalizeLocaleCodeMapping(project?.localeCodeMapping);
}

export function buildOtaManifestSnapshot(input: {
  files: readonly SnapshotFile[];
  locales: readonly string[];
  format: OtaDistributionFormat;
  timestamp?: number;
  /**
   * The project's export codes by locale. The manifest maps them the other way, export code to
   * locale, so an app that names its locale by the export code finds the right content.
   */
  languageMapping?: Readonly<Record<string, string>>;
  /** The distribution's own rules, app locale to locale. They win over the export codes. */
  aliases?: Readonly<Record<string, string>>;
}): OtaManifestSnapshot {
  const files = input.files.map((file) => file.exportPath);
  const languages = [...input.locales];
  const content = Object.fromEntries(
    languages.map((locale) => [locale, files.map((file) => `/content/${locale}${file}`)]),
  );

  return {
    schema_version: 1,
    format: toOtaPublicFormat(input.format),
    files,
    languages,
    language_mapping: buildOtaLanguageMapping({
      locales: languages,
      exportCodes: input.languageMapping,
      aliases: input.aliases,
    }),
    timestamp: input.timestamp ?? unixTimestampSeconds(),
    content,
  };
}

export function otaSnapshotContents(snapshot: OtaReleaseSnapshot): OtaReleaseContents {
  const contents: OtaReleaseContents = {};
  for (const file of snapshot.files) {
    const match = /^\/content\/([^/]+)\/(.+)$/.exec(file.relativePath);
    if (!match) {
      continue;
    }
    const locale = match[1];
    const exportPath = match[2];
    if (!locale || !exportPath) {
      continue;
    }
    contents[locale] ??= {};
    contents[locale][exportPath] = file.body.toString("utf8");
  }
  return contents;
}

type FileResourceNameCollision = OtaSnapshotError["collisions"][number];

function resourceNameCollisions(
  files: readonly Pick<SnapshotFile, "id" | "sourcePath">[],
  keys: readonly { repositorySourceFileId: string | null; key: string }[],
): FileResourceNameCollision[] {
  const keysByFile = new Map<string, string[]>();
  for (const { repositorySourceFileId, key } of keys) {
    if (!repositorySourceFileId) {
      continue;
    }
    const fileKeys = keysByFile.get(repositorySourceFileId);
    if (fileKeys) {
      fileKeys.push(key);
    } else {
      keysByFile.set(repositorySourceFileId, [key]);
    }
  }
  return files.flatMap((file) =>
    findAndroidResourceNameCollisions(keysByFile.get(file.id) ?? []).map((collision) => ({
      ...collision,
      sourcePath: file.sourcePath,
    })),
  );
}

/** Keys an Android release of these files could not tell apart, before anything is created. */
export async function findOtaResourceNameCollisions(input: {
  organizationId: string;
  projectId: string;
  fileIds: readonly string[];
  branchName: string;
}): Promise<FileResourceNameCollision[]> {
  const files = await loadSnapshotFiles(input.projectId, input.fileIds, input.branchName, db);
  if (files.length === 0) {
    return [];
  }
  const keys = await db
    .select({
      key: schema.projectTranslationKeys.key,
      repositorySourceFileId: schema.projectTranslationKeys.repositorySourceFileId,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        inArray(
          schema.projectTranslationKeys.repositorySourceFileId,
          files.map((file) => file.id),
        ),
        eq(schema.projectTranslationKeys.isHidden, false),
      ),
    );
  return resourceNameCollisions(files, keys);
}

export async function buildOtaReleaseSnapshot(input: {
  organizationId: string;
  projectId: string;
  fileIds: readonly string[];
  locales: readonly string[];
  format: OtaDistributionFormat;
  sourceLocale: string | null;
  /**
   * The project's `approvedTranslationsOnSourceChange`. Under `stay_approved` a source change
   * leaves approved translations approved, so they keep shipping while flagged as outdated.
   */
  approvedTranslationsOnSourceChange: "stay_approved" | "needs_review";
  branchName?: string | null;
  /** The distribution's own mapping rules, app locale to locale. */
  aliases?: Readonly<Record<string, string>>;
  db?: DatabaseClient;
}): Promise<Result<OtaReleaseSnapshot, OtaSnapshotError>> {
  const client = input.db ?? db;
  const files = await loadSnapshotFiles(
    input.projectId,
    input.fileIds,
    input.branchName?.trim() || DEFAULT_PROJECT_BRANCH_NAME,
    client,
  );
  const manifest = buildOtaManifestSnapshot({
    files,
    locales: input.locales,
    format: input.format,
    languageMapping: await loadOtaLanguageMapping(input.projectId, client),
    aliases: input.aliases,
  });

  const fileIds = files.map((file) => file.id);
  const keys =
    fileIds.length === 0
      ? []
      : await client
          .select({
            id: schema.projectTranslationKeys.id,
            key: schema.projectTranslationKeys.key,
            sourceText: schema.projectTranslationKeys.sourceText,
            repositorySourceFileId: schema.projectTranslationKeys.repositorySourceFileId,
            isHidden: schema.projectTranslationKeys.isHidden,
            pluralTargetOnly: schema.projectTranslationKeys.pluralTargetOnly,
          })
          .from(schema.projectTranslationKeys)
          .where(
            and(
              eq(schema.projectTranslationKeys.organizationId, input.organizationId),
              eq(schema.projectTranslationKeys.projectId, input.projectId),
              inArray(schema.projectTranslationKeys.repositorySourceFileId, fileIds),
            ),
          )
          // File order (keys without one by key), so an unchanged project serializes the same
          // bytes, and the same release hash, every time.
          .orderBy(
            asc(schema.projectTranslationKeys.position),
            asc(schema.projectTranslationKeys.key),
            asc(schema.projectTranslationKeys.id),
          );

  const visibleKeys = keys.filter((key) => !key.isHidden);

  if (input.format === "android_xml") {
    const collisions = resourceNameCollisions(files, visibleKeys);
    if (collisions.length > 0) {
      return err({ code: "android_resource_name_collision", collisions });
    }
  }

  const keyIds = visibleKeys.map((key) => key.id);
  const translations =
    keyIds.length === 0
      ? []
      : await client
          .select({
            id: schema.projectTranslations.id,
            translationKeyId: schema.projectTranslations.translationKeyId,
            targetLocale: schema.projectTranslations.targetLocale,
            text: schema.projectTranslations.text,
            status: schema.projectTranslations.status,
            sourceOutdated: schema.projectTranslations.sourceOutdated,
          })
          .from(schema.projectTranslations)
          .where(
            and(
              eq(schema.projectTranslations.organizationId, input.organizationId),
              eq(schema.projectTranslations.projectId, input.projectId),
              inArray(schema.projectTranslations.translationKeyId, keyIds),
            ),
          )
          .orderBy(asc(schema.projectTranslations.id));

  // A release ships approved translations only, so `any` and `approved` are the same here.
  const deliverableIds = await findDeliverableTranslationIds(
    {
      organizationId: input.organizationId,
      projectId: input.projectId,
      requirement: await loadProjectDeliveryRequirement(input, client),
      translations,
    },
    client,
  );

  const translationByKeyLocale = new Map<
    string,
    { text: string; status: string; sourceOutdated: boolean; deliverable: boolean }
  >();
  for (const translation of translations) {
    const locale = canonicalizeLocale(translation.targetLocale) ?? translation.targetLocale;
    translationByKeyLocale.set(`${translation.translationKeyId}\0${locale}`, {
      text: translation.text,
      status: translation.status,
      sourceOutdated: translation.sourceOutdated,
      deliverable: deliverableIds.has(translation.id),
    });
  }

  const canonicalSource = input.sourceLocale
    ? (canonicalizeLocale(input.sourceLocale) ?? input.sourceLocale)
    : null;
  const allowedLocales = projectLocaleSet({
    sourceLocale: input.sourceLocale,
    targetLocales: [...input.locales],
  });

  const shipOutdatedApproved = input.approvedTranslationsOnSourceChange === "stay_approved";
  const snapshotFiles: OtaSnapshotFile[] = [];
  const snapshotEntries: OtaSnapshotEntries[] = [];
  for (const locale of input.locales) {
    const canonicalLocale = canonicalizeLocale(locale) ?? locale;
    if (!allowedLocales.has(canonicalLocale) && canonicalLocale !== canonicalSource) {
      continue;
    }

    for (const file of files) {
      const fileKeys: string[] = [];
      const entries: OtaSnapshotEntries["entries"] = [];
      const excluded: OtaSnapshotEntries["excluded"] = [];
      for (const key of visibleKeys) {
        if (key.repositorySourceFileId !== file.id) {
          continue;
        }
        fileKeys.push(key.key);

        if (canonicalSource && canonicalLocale === canonicalSource) {
          // A plural form the source file lacks holds the other form's text; the source
          // language does not use it.
          if (key.pluralTargetOnly) {
            continue;
          }
          // Text ships as written: leading and trailing spaces and newlines are part of the copy.
          if (key.sourceText.length > 0) {
            entries.push({ keyId: key.id, key: key.key, text: key.sourceText });
          }
          continue;
        }

        const translation = translationByKeyLocale.get(`${key.id}\0${canonicalLocale}`);
        if (!translation || translation.text.length === 0) {
          excluded.push({ keyId: key.id, key: key.key, reason: "untranslated" });
          continue;
        }
        if (translation.status !== "approved") {
          excluded.push({ keyId: key.id, key: key.key, reason: "not_approved" });
          continue;
        }
        // Under needs_review an approved translation whose source changed since waits for a
        // reviewer; under stay_approved the project chose to keep shipping it.
        if (translation.sourceOutdated && !shipOutdatedApproved) {
          excluded.push({ keyId: key.id, key: key.key, reason: "source_outdated" });
          continue;
        }
        if (!translation.deliverable) {
          excluded.push({ keyId: key.id, key: key.key, reason: "waiting_for_reviews" });
          continue;
        }
        entries.push({ keyId: key.id, key: key.key, text: translation.text });
      }

      snapshotFiles.push({
        relativePath: `/content/${canonicalLocale}${file.exportPath}`,
        body: serializeOtaFile(input.format, entries, {
          sourcePath: file.sourcePath,
          keys: fileKeys,
        }),
      });
      snapshotEntries.push({
        locale: canonicalLocale,
        exportPath: file.exportPath,
        sourcePath: file.sourcePath,
        fileId: file.id,
        entries,
        excluded,
      });
    }
  }

  return ok({ manifest, files: snapshotFiles, entries: snapshotEntries });
}
