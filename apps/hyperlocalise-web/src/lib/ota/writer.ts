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
import { and, desc, eq, inArray, isNull, max } from "drizzle-orm";

import { db, schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";
import type { OtaDistribution, OtaDistributionFormat, OtaRelease } from "@/lib/database/types";
import type {
  OtaDistributionField,
  OtaManifestSnapshot,
  OtaReleaseChangeSummary,
  OtaReleaseContents,
} from "@/lib/database/schema/ota";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  isValidProjectBranchName,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";

import { exportPathFromSourcePath, findExportPathCollisions } from "./export-path";
import { recordOtaDistributionEvent } from "./distribution-events";
import { generateOtaPublicHash } from "./public-hash";
import { withEnabledLocales } from "./locale-delivery";
import { buildOtaManifestSnapshot, loadOtaLanguageMapping } from "./snapshot";

const OTA_DISTRIBUTION_NAME_MAX_LENGTH = 120;
const OTA_PUBLIC_HASH_INSERT_ATTEMPTS = 5;
const OTA_DISTRIBUTION_FORMATS = new Set<OtaDistributionFormat>([
  "json",
  "android_xml",
  "ios_strings",
]);

export type OtaDistributionWriterError =
  | { code: "project_not_found" }
  | { code: "not_native_project" }
  | { code: "distribution_not_found" }
  | { code: "revoked" }
  | { code: "invalid_name" }
  | { code: "invalid_format" }
  | { code: "empty_file_ids" }
  | { code: "empty_locales" }
  | { code: "unknown_file_ids"; fileIds: string[] }
  | { code: "invalid_locales"; locales: string[] }
  | { code: "locales_not_in_project"; locales: string[] }
  | { code: "export_path_collision"; exportPaths: string[] }
  | { code: "invalid_branch_name" }
  | { code: "destination_not_found" }
  | { code: "destination_change_requires_migration" }
  | { code: "destination_changed" }
  /** Another release went live after this one was reviewed; see `expectedLiveReleaseId`. */
  | { code: "live_release_changed" }
  | { code: "hash_collision" };

export type CreateOtaDistributionInput = {
  projectId: string;
  name: string;
  fileIds: readonly string[];
  locales: readonly string[];
  format: OtaDistributionFormat;
  branchName?: string | null;
  destinationId?: string | null;
  actorUserId: string;
  db?: DatabaseClient;
};

export type UpdateOtaDistributionInput = {
  distributionId: string;
  actorUserId: string;
  name?: string;
  fileIds?: readonly string[];
  locales?: readonly string[];
  format?: OtaDistributionFormat;
  destinationId?: string | null;
  db?: DatabaseClient;
};

export type OtaManifestSnapshotOverride = Omit<Partial<OtaManifestSnapshot>, "format">;

export type ReleaseOtaDistributionInput = {
  distributionId: string;
  actorUserId: string;
  artifactPointer?: string | null;
  manifest?: OtaManifestSnapshotOverride;
  contents?: OtaReleaseContents;
  /** Every locale of the release in fallback order, including the ones turned off. */
  locales?: string[];
  /** What the release changes for apps, for release lists. */
  changeSummary?: OtaReleaseChangeSummary;
  /**
   * The destination the snapshot was written to. When set, the release is
   * refused if the distribution has moved since, so a release row never
   * points at files that live somewhere else.
   */
  expectedDestinationId?: string | null;
  /**
   * The live release the snapshot was compared with (null for a first release). When set, the
   * release is refused if another one went live since, so two publishes of one review cannot
   * both land.
   */
  expectedLiveReleaseId?: string | null;
  db?: DatabaseClient;
};

export type RevokeOtaDistributionInput = {
  distributionId: string;
  actorUserId: string;
  db?: DatabaseClient;
};

export type RotateOtaDistributionInput = {
  distributionId: string;
  actorUserId: string;
  db?: DatabaseClient;
};

type NativeProjectRow = {
  id: string;
  organizationId: string;
  source: "native" | "external_tms";
  sourceLocale: string | null;
  targetLocales: string[];
};

function hasPostgresCode(error: unknown, code: string) {
  if (!(error instanceof Error)) {
    return false;
  }

  if ("code" in error && error.code === code) {
    return true;
  }

  const cause = "cause" in error ? error.cause : undefined;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === code;
}

function isUniqueViolation(error: unknown) {
  return hasPostgresCode(error, "23505");
}

/** The destination was removed between checking it and saving a reference to it. */
function isRemovedDestination(error: unknown) {
  if (!hasPostgresCode(error, "23503") || !(error instanceof Error)) {
    return false;
  }
  const source = "constraint" in error ? error : error.cause;
  return (
    typeof source === "object" &&
    source !== null &&
    "constraint" in source &&
    String(source.constraint).includes("destination_id")
  );
}

function uniquePreservingOrder(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const value of values) {
    if (seen.has(value)) {
      continue;
    }
    seen.add(value);
    unique.push(value);
  }
  return unique;
}

function normalizeName(name: string): Result<string, OtaDistributionWriterError> {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > OTA_DISTRIBUTION_NAME_MAX_LENGTH) {
    return err({ code: "invalid_name" });
  }
  return ok(trimmed);
}

function normalizeFormat(
  format: OtaDistributionFormat,
): Result<OtaDistributionFormat, OtaDistributionWriterError> {
  if (!OTA_DISTRIBUTION_FORMATS.has(format)) {
    return err({ code: "invalid_format" });
  }
  return ok(format);
}

function normalizeLocales(
  locales: readonly string[],
): Result<string[], OtaDistributionWriterError> {
  const invalid: string[] = [];
  const canonical: string[] = [];
  for (const locale of locales) {
    const normalized = canonicalizeLocale(locale);
    if (!normalized) {
      invalid.push(locale);
      continue;
    }
    canonical.push(normalized);
  }

  if (invalid.length > 0) {
    return err({ code: "invalid_locales", locales: invalid });
  }

  const unique = uniquePreservingOrder(canonical);
  if (unique.length === 0) {
    return err({ code: "empty_locales" });
  }

  return ok(unique);
}

function projectLocaleSet(project: NativeProjectRow): Set<string> {
  const locales = new Set<string>();
  if (project.sourceLocale) {
    const source = canonicalizeLocale(project.sourceLocale) ?? project.sourceLocale;
    locales.add(source);
  }
  for (const locale of project.targetLocales) {
    locales.add(canonicalizeLocale(locale) ?? locale);
  }
  return locales;
}

function assertLocalesOnProject(
  project: NativeProjectRow,
  locales: readonly string[],
): Result<void, OtaDistributionWriterError> {
  const allowed = projectLocaleSet(project);
  const missing = locales.filter((locale) => !allowed.has(locale));
  if (missing.length > 0) {
    return err({ code: "locales_not_in_project", locales: missing });
  }
  return ok(undefined);
}

function normalizeBranchName(value?: string | null): Result<string, OtaDistributionWriterError> {
  const branchName = resolvedProjectBranchName(value);
  if (!isValidProjectBranchName(branchName)) {
    return err({ code: "invalid_branch_name" });
  }
  return ok(branchName);
}

function normalizeFileIds(
  fileIds: readonly string[],
): Result<string[], OtaDistributionWriterError> {
  const unique = uniquePreservingOrder(
    fileIds.map((id) => id.trim()).filter((id) => id.length > 0),
  );
  if (unique.length === 0) {
    return err({ code: "empty_file_ids" });
  }
  return ok(unique);
}

async function assertDestinationOnOrganization(
  organizationId: string,
  destinationId: string | null | undefined,
  client: DatabaseClient,
): Promise<Result<string | null, OtaDistributionWriterError>> {
  if (destinationId == null || destinationId === "") {
    return ok(null);
  }

  const [destination] = await client
    .select({ id: schema.organizationCdnDestinations.id })
    .from(schema.organizationCdnDestinations)
    .where(
      and(
        eq(schema.organizationCdnDestinations.id, destinationId),
        eq(schema.organizationCdnDestinations.organizationId, organizationId),
      ),
    )
    .limit(1);

  if (!destination) {
    return err({ code: "destination_not_found" });
  }
  return ok(destination.id);
}

async function assertExportPathsUnique(
  projectId: string,
  fileIds: readonly string[],
  branchName: string,
  client: DatabaseClient,
): Promise<Result<void, OtaDistributionWriterError>> {
  const paths = await loadSourcePathsByFileId(projectId, fileIds, branchName, client);
  const collisions = findExportPathCollisions(paths);
  if (collisions.length > 0) {
    return err({ code: "export_path_collision", exportPaths: collisions });
  }
  return ok(undefined);
}

async function loadNativeProject(
  projectId: string,
  client: DatabaseClient,
): Promise<Result<NativeProjectRow, OtaDistributionWriterError>> {
  const [project] = await client
    .select({
      id: schema.projects.id,
      organizationId: schema.projects.organizationId,
      source: schema.projects.source,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .limit(1);

  if (!project) {
    return err({ code: "project_not_found" });
  }

  if (project.source !== "native") {
    return err({ code: "not_native_project" });
  }

  return ok(project);
}

async function assertProjectFileIds(
  projectId: string,
  organizationId: string,
  fileIds: readonly string[],
  branchName: string,
  client: DatabaseClient,
): Promise<Result<void, OtaDistributionWriterError>> {
  const rows = await client
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.organizationId, organizationId),
        eq(schema.repositorySourceFiles.branchName, branchName),
        inArray(schema.repositorySourceFiles.id, [...fileIds]),
      ),
    );

  const found = new Set(rows.map((row) => row.id));
  const missing = fileIds.filter((fileId) => !found.has(fileId));
  if (missing.length > 0) {
    return err({ code: "unknown_file_ids", fileIds: missing });
  }

  return ok(undefined);
}

async function loadSourcePathsByFileId(
  projectId: string,
  fileIds: readonly string[],
  branchName: string,
  client: DatabaseClient,
): Promise<string[]> {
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
    return sourcePath ? [sourcePath] : [];
  });
}

async function insertDistributionWithUniqueHash(
  client: DatabaseClient,
  values: Omit<typeof schema.otaDistributions.$inferInsert, "publicHash">,
): Promise<Result<OtaDistribution, OtaDistributionWriterError>> {
  for (let attempt = 0; attempt < OTA_PUBLIC_HASH_INSERT_ATTEMPTS; attempt += 1) {
    try {
      const row = await client.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(schema.otaDistributions)
          .values({
            ...values,
            publicHash: generateOtaPublicHash(),
          })
          .returning();
        if (inserted) {
          await recordOtaDistributionEvent(tx, {
            distribution: inserted,
            kind: "created",
            actorUserId: values.createdByUserId ?? null,
            createdAt: inserted.createdAt,
          });
        }
        return inserted;
      });

      if (!row) {
        return err({ code: "hash_collision" });
      }

      return ok(row);
    } catch (error) {
      if (values.destinationId && isRemovedDestination(error)) {
        return err({ code: "destination_not_found" });
      }
      if (!isUniqueViolation(error) || attempt === OTA_PUBLIC_HASH_INSERT_ATTEMPTS - 1) {
        if (isUniqueViolation(error)) {
          return err({ code: "hash_collision" });
        }
        throw error;
      }
    }
  }

  return err({ code: "hash_collision" });
}

export async function createOtaDistribution(
  input: CreateOtaDistributionInput,
): Promise<Result<OtaDistribution, OtaDistributionWriterError>> {
  const client = input.db ?? db;
  const name = normalizeName(input.name);
  if (!name.ok) {
    return name;
  }

  const format = normalizeFormat(input.format);
  if (!format.ok) {
    return format;
  }

  const fileIds = normalizeFileIds(input.fileIds);
  if (!fileIds.ok) {
    return fileIds;
  }

  const locales = normalizeLocales(input.locales);
  if (!locales.ok) {
    return locales;
  }

  const project = await loadNativeProject(input.projectId, client);
  if (!project.ok) {
    return project;
  }

  const localesOnProject = assertLocalesOnProject(project.value, locales.value);
  if (!localesOnProject.ok) {
    return localesOnProject;
  }

  const branchName = normalizeBranchName(input.branchName);
  if (!branchName.ok) {
    return branchName;
  }

  const filesOnProject = await assertProjectFileIds(
    project.value.id,
    project.value.organizationId,
    fileIds.value,
    branchName.value,
    client,
  );
  if (!filesOnProject.ok) {
    return filesOnProject;
  }

  const uniqueExportPaths = await assertExportPathsUnique(
    project.value.id,
    fileIds.value,
    branchName.value,
    client,
  );
  if (!uniqueExportPaths.ok) {
    return uniqueExportPaths;
  }

  const destination = await assertDestinationOnOrganization(
    project.value.organizationId,
    input.destinationId,
    client,
  );
  if (!destination.ok) {
    return destination;
  }

  return insertDistributionWithUniqueHash(client, {
    organizationId: project.value.organizationId,
    projectId: project.value.id,
    destinationId: destination.value,
    name: name.value,
    fileIds: fileIds.value,
    locales: locales.value,
    format: format.value,
    branchName: branchName.value,
    createdByUserId: input.actorUserId,
    updatedByUserId: input.actorUserId,
  });
}

export async function updateOtaDistribution(
  input: UpdateOtaDistributionInput,
): Promise<Result<OtaDistribution, OtaDistributionWriterError>> {
  try {
    return await (input.db ?? db).transaction((tx) => updateOtaDistributionLocked(input, tx));
  } catch (error) {
    if (input.destinationId && isRemovedDestination(error)) {
      return err({ code: "destination_not_found" });
    }
    throw error;
  }
}

async function updateOtaDistributionLocked(
  input: UpdateOtaDistributionInput,
  client: DatabaseTransaction,
): Promise<Result<OtaDistribution, OtaDistributionWriterError>> {
  // Locked so a destination change and a first release cannot interleave.
  const [distribution] = await client
    .select()
    .from(schema.otaDistributions)
    .where(eq(schema.otaDistributions.id, input.distributionId))
    .for("update")
    .limit(1);

  if (!distribution) {
    return err({ code: "distribution_not_found" });
  }

  if (distribution.revokedAt) {
    return err({ code: "revoked" });
  }

  const patch: Partial<typeof schema.otaDistributions.$inferInsert> = {
    updatedByUserId: input.actorUserId,
    updatedAt: new Date(),
  };

  if (input.name !== undefined) {
    const name = normalizeName(input.name);
    if (!name.ok) {
      return name;
    }
    patch.name = name.value;
  }

  if (input.format !== undefined) {
    const format = normalizeFormat(input.format);
    if (!format.ok) {
      return format;
    }
    patch.format = format.value;
  }

  const project =
    input.fileIds !== undefined || input.locales !== undefined
      ? await loadNativeProject(distribution.projectId, client)
      : null;

  if (project && !project.ok) {
    return project;
  }

  if (input.fileIds !== undefined) {
    const fileIds = normalizeFileIds(input.fileIds);
    if (!fileIds.ok) {
      return fileIds;
    }
    const filesOnProject = await assertProjectFileIds(
      distribution.projectId,
      distribution.organizationId,
      fileIds.value,
      distribution.branchName || DEFAULT_PROJECT_BRANCH_NAME,
      client,
    );
    if (!filesOnProject.ok) {
      return filesOnProject;
    }
    const uniqueExportPaths = await assertExportPathsUnique(
      distribution.projectId,
      fileIds.value,
      distribution.branchName || DEFAULT_PROJECT_BRANCH_NAME,
      client,
    );
    if (!uniqueExportPaths.ok) {
      return uniqueExportPaths;
    }
    patch.fileIds = fileIds.value;
  }

  if (
    input.destinationId !== undefined &&
    (input.destinationId || null) !== distribution.destinationId
  ) {
    // Apps already read a released distribution from its destination; moving it is a migration.
    const [released] = await client
      .select({ id: schema.otaReleases.id })
      .from(schema.otaReleases)
      .where(
        and(
          eq(schema.otaReleases.distributionId, distribution.id),
          eq(schema.otaReleases.status, "success"),
        ),
      )
      .limit(1);
    if (released) {
      return err({ code: "destination_change_requires_migration" });
    }
  }

  if (input.destinationId !== undefined) {
    const destination = await assertDestinationOnOrganization(
      distribution.organizationId,
      input.destinationId,
      client,
    );
    if (!destination.ok) {
      return destination;
    }
    patch.destinationId = destination.value;
  }

  if (input.locales !== undefined) {
    const locales = normalizeLocales(input.locales);
    if (!locales.ok) {
      return locales;
    }
    if (project?.ok) {
      const localesOnProject = assertLocalesOnProject(project.value, locales.value);
      if (!localesOnProject.ok) {
        return localesOnProject;
      }
    }
    patch.locales = locales.value;
  }

  const [updated] = await client
    .update(schema.otaDistributions)
    .set(patch)
    .where(
      and(
        eq(schema.otaDistributions.id, distribution.id),
        isNull(schema.otaDistributions.revokedAt),
      ),
    )
    .returning();

  if (!updated) {
    return err({ code: "revoked" });
  }

  // Saving the settings as they were is not a change worth listing.
  const changedFields = changedDistributionFields(distribution, updated);
  if (changedFields.length > 0) {
    await recordOtaDistributionEvent(client, {
      distribution: updated,
      kind: "updated",
      actorUserId: input.actorUserId,
      details: { changedFields },
    });
  }

  return ok(updated);
}

function sameMembers(left: readonly string[], right: readonly string[]) {
  const members = new Set(right);
  return left.length === right.length && left.every((value) => members.has(value));
}

function changedDistributionFields(
  before: OtaDistribution,
  after: OtaDistribution,
): OtaDistributionField[] {
  const changed: Record<OtaDistributionField, boolean> = {
    name: before.name !== after.name,
    format: before.format !== after.format,
    files: !sameMembers(before.fileIds, after.fileIds),
    locales: !sameMembers(before.locales, after.locales),
    destination: before.destinationId !== after.destinationId,
    // Delivery settings have their own writes, in `release.ts` and `delivery.ts`.
    availability: false,
    displayNames: false,
    languageMapping: false,
  };
  return (Object.keys(changed) as OtaDistributionField[]).filter((field) => changed[field]);
}

export async function revokeOtaDistribution(
  input: RevokeOtaDistributionInput,
): Promise<Result<OtaDistribution, OtaDistributionWriterError>> {
  const client = input.db ?? db;

  return client.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(schema.otaDistributions)
      .where(eq(schema.otaDistributions.id, input.distributionId))
      .for("update")
      .limit(1);

    if (!locked) {
      return err({ code: "distribution_not_found" });
    }

    if (locked.revokedAt) {
      return ok(locked);
    }

    const revokedAt = new Date();
    const [updated] = await tx
      .update(schema.otaDistributions)
      .set({
        revokedAt,
        updatedByUserId: input.actorUserId,
        updatedAt: revokedAt,
      })
      .where(
        and(eq(schema.otaDistributions.id, locked.id), isNull(schema.otaDistributions.revokedAt)),
      )
      .returning();

    if (updated) {
      await recordOtaDistributionEvent(tx, {
        distribution: updated,
        kind: "revoked",
        actorUserId: input.actorUserId,
        createdAt: revokedAt,
      });
      return ok(updated);
    }

    const [persisted] = await tx
      .select()
      .from(schema.otaDistributions)
      .where(eq(schema.otaDistributions.id, input.distributionId))
      .limit(1);

    return persisted ? ok(persisted) : err({ code: "distribution_not_found" });
  });
}

export async function releaseOtaDistribution(
  input: ReleaseOtaDistributionInput,
): Promise<Result<OtaRelease, OtaDistributionWriterError>> {
  const client = input.db ?? db;

  return client.transaction(async (tx) => {
    const [distribution] = await tx
      .select()
      .from(schema.otaDistributions)
      .where(eq(schema.otaDistributions.id, input.distributionId))
      .for("update")
      .limit(1);

    if (!distribution) {
      return err({ code: "distribution_not_found" });
    }

    if (distribution.revokedAt) {
      return err({ code: "revoked" });
    }

    if (
      input.expectedDestinationId !== undefined &&
      distribution.destinationId !== input.expectedDestinationId
    ) {
      return err({ code: "destination_changed" });
    }

    if (input.expectedLiveReleaseId !== undefined) {
      const [live] = await tx
        .select({ id: schema.otaReleases.id })
        .from(schema.otaReleases)
        .where(
          and(
            eq(schema.otaReleases.distributionId, distribution.id),
            eq(schema.otaReleases.status, "success"),
          ),
        )
        .orderBy(desc(schema.otaReleases.sequence))
        .limit(1);
      if ((live?.id ?? null) !== input.expectedLiveReleaseId) {
        return err({ code: "live_release_changed" });
      }
    }

    const fileRows = await tx
      .select({
        id: schema.repositorySourceFiles.id,
        sourcePath: schema.repositorySourceFiles.sourcePath,
      })
      .from(schema.repositorySourceFiles)
      .where(
        and(
          eq(schema.repositorySourceFiles.projectId, distribution.projectId),
          inArray(schema.repositorySourceFiles.id, distribution.fileIds),
        ),
      );
    const pathById = new Map(fileRows.map((row) => [row.id, row.sourcePath]));
    const snapshotFiles = distribution.fileIds.flatMap((fileId) => {
      const sourcePath = pathById.get(fileId);
      return sourcePath
        ? [{ id: fileId, sourcePath, exportPath: exportPathFromSourcePath(sourcePath) }]
        : [];
    });
    const built = withEnabledLocales(
      buildOtaManifestSnapshot({
        files: snapshotFiles,
        locales: distribution.locales,
        format: distribution.format,
        languageMapping: await loadOtaLanguageMapping(distribution.projectId, tx),
        aliases: distribution.languageMapping,
      }),
      distribution.disabledLocales,
    );
    const manifest: OtaManifestSnapshot = {
      ...built,
      files: input.manifest?.files ?? built.files,
      languages: input.manifest?.languages ?? built.languages,
      content: input.manifest?.content ?? built.content,
      timestamp: input.manifest?.timestamp ?? built.timestamp,
      language_mapping: input.manifest?.language_mapping ?? built.language_mapping,
    };

    const [latest] = await tx
      .select({ sequence: max(schema.otaReleases.sequence) })
      .from(schema.otaReleases)
      .where(eq(schema.otaReleases.distributionId, distribution.id));

    const sequence = (latest?.sequence ?? 0) + 1;
    const artifactPointer = input.artifactPointer?.trim() || null;

    const [release] = await tx
      .insert(schema.otaReleases)
      .values({
        organizationId: distribution.organizationId,
        distributionId: distribution.id,
        sequence,
        artifactPointer,
        manifest,
        locales: input.locales ?? input.manifest?.languages ?? distribution.locales,
        contents: input.contents ?? {},
        changeSummary: input.changeSummary ?? null,
        releasedByUserId: input.actorUserId,
      })
      .returning();

    if (!release) {
      throw new Error("Failed to insert OTA release: no row returned.");
    }

    return ok(release);
  });
}

export async function rotateOtaDistribution(
  input: RotateOtaDistributionInput,
): Promise<
  Result<{ distribution: OtaDistribution; previousHash: string }, OtaDistributionWriterError>
> {
  const client = input.db ?? db;

  return client.transaction(async (tx) => {
    const [distribution] = await tx
      .select()
      .from(schema.otaDistributions)
      .where(eq(schema.otaDistributions.id, input.distributionId))
      .for("update")
      .limit(1);

    if (!distribution) {
      return err({ code: "distribution_not_found" });
    }

    if (distribution.revokedAt) {
      return err({ code: "revoked" });
    }

    const previousHash = distribution.publicHash;
    for (let attempt = 0; attempt < OTA_PUBLIC_HASH_INSERT_ATTEMPTS; attempt += 1) {
      try {
        // A savepoint, because Postgres refuses every statement after one that failed.
        const [updated] = await tx.transaction((attemptTx) =>
          attemptTx
            .update(schema.otaDistributions)
            .set({
              publicHash: generateOtaPublicHash(),
              updatedByUserId: input.actorUserId,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(schema.otaDistributions.id, distribution.id),
                isNull(schema.otaDistributions.revokedAt),
              ),
            )
            .returning(),
        );

        if (!updated) {
          return err({ code: "revoked" });
        }
        await recordOtaDistributionEvent(tx, {
          distribution: updated,
          kind: "rotated",
          actorUserId: input.actorUserId,
        });
        return ok({ distribution: updated, previousHash });
      } catch (error) {
        if (!isUniqueViolation(error) || attempt === OTA_PUBLIC_HASH_INSERT_ATTEMPTS - 1) {
          if (isUniqueViolation(error)) {
            return err({ code: "hash_collision" });
          }
          throw error;
        }
      }
    }

    return err({ code: "hash_collision" });
  });
}

export const otaDistributionWriter = {
  create: createOtaDistribution,
  update: updateOtaDistribution,
  release: releaseOtaDistribution,
  revoke: revokeOtaDistribution,
  rotate: rotateOtaDistribution,
};
