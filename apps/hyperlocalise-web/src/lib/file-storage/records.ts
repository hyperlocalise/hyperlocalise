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
import { and, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { NEW_FILE_STORAGE_PROVIDER } from "@/lib/go-svc/go-svc-stored-file-api";
import { normalizePlaceholderPatterns } from "@/lib/i18n/placeholder-patterns";
import { effectivePlaceholderPatternsSql } from "@/lib/projects/files/effective-placeholder-patterns";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";

import type { FileStorageAdapter } from "./types";

import { getStoredFileStore, localFileStorageAdapter } from "./stored-file-store";

async function readStoredObjectBody(body: ReadableStream) {
  const arrayBuffer = await new Response(body).arrayBuffer();
  return Buffer.from(arrayBuffer);
}

type StoredFileRole = (typeof schema.storedFileRoleEnum.enumValues)[number];
type StoredFileSourceKind = (typeof schema.storedFileSourceKindEnum.enumValues)[number];

type CreateStoredFileInput = {
  id?: string;
  organizationId: string;
  projectId?: string | null;
  createdByUserId?: string | null;
  role: StoredFileRole;
  sourceKind: StoredFileSourceKind;
  sourceInteractionId?: string | null;
  sourceJobId?: string | null;
  filename: string;
  contentType: string;
  content: Buffer | Uint8Array | ArrayBuffer;
  metadata?: Record<string, unknown>;
  adapter?: FileStorageAdapter;
  db?: DbInsertClient;
};

type StoredFileScopeInput = {
  organizationId: string;
  projectId?: string | null;
  fileId: string;
  /** Native version branch. When omitted, a shared blob prefers `main`. */
  branchName?: string | null;
  db?: DbSelectClient;
  adapter?: FileStorageAdapter;
};

type RepositorySourceFileVersionInput = {
  storedFile: typeof schema.storedFiles.$inferSelect;
  sourcePath: string;
  branchName?: string;
  sourceHash?: string | null;
  /** The repository's id for the bytes (git's blob id), when the caller knows it. */
  contentId?: string | null;
  commitSha?: string | null;
  workflowRunId?: string | null;
  uploadedByUserId?: string | null;
  uploadedByApiKeyId?: string | null;
  uploadSurface?: string | null;
  keepApprovedTranslations?: boolean;
  deleteMissingKeys?: boolean;
  db?: DbInsertClient;
};

type DbInsertClient = Pick<typeof db, "insert">;
type DbSelectClient = Pick<typeof db, "select">;
type DbReadWriteClient = DbInsertClient & DbSelectClient;
type DbDeleteClient = Pick<typeof db, "delete" | "select">;

export function createStoredFileId() {
  return `file_${crypto.randomUUID()}`;
}

export async function sha256Hex(content: Buffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest(
    "SHA-256",
    content.buffer.slice(
      content.byteOffset,
      content.byteOffset + content.byteLength,
    ) as ArrayBuffer,
  );
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safePathPart(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export async function ensureRepositorySourceFile(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string;
  db?: DbInsertClient;
}) {
  const dbClient = input.db ?? db;
  const sourcePath = normalizeSourcePath(input.sourcePath);
  const branchName = input.branchName?.trim() || "main";

  const [sourceFile] = await dbClient
    .insert(schema.repositorySourceFiles)
    .values({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath,
      branchName,
    })
    .onConflictDoUpdate({
      target: [
        schema.repositorySourceFiles.projectId,
        schema.repositorySourceFiles.branchName,
        schema.repositorySourceFiles.sourcePath,
      ],
      set: { updatedAt: new Date() },
    })
    .returning();

  if (!sourceFile) {
    throw new Error("Failed to ensure repository source file: no row returned.");
  }

  return sourceFile;
}

export function normalizeSourcePath(value: string) {
  return value
    .replace(/\\/g, "/")
    .replace(/^(?:\.\/)+/, "")
    .replace(/\/+/g, "/");
}

function bytesFromContent(content: Buffer | Uint8Array | ArrayBuffer) {
  if (Buffer.isBuffer(content)) {
    return content;
  }

  if (content instanceof ArrayBuffer) {
    return Buffer.from(content);
  }

  return Buffer.from(content.buffer, content.byteOffset, content.byteLength);
}

export function storageKey(input: {
  organizationId: string;
  projectId?: string | null;
  id: string;
  filename: string;
}) {
  const scope = input.projectId ? `projects/${safePathPart(input.projectId)}` : "workspace";
  return [
    "organizations",
    safePathPart(input.organizationId),
    scope,
    "files",
    input.id,
    safePathPart(input.filename),
  ].join("/");
}

/**
 * Stores a file and records it. go-svc writes the bytes to object storage and inserts the
 * row, so the row is committed even when `db` is a transaction: a caller whose transaction
 * fails removes it with `discardStoredFile`. Tests pass an adapter, or get the in-memory one,
 * and write here.
 */
export async function createStoredFile(input: CreateStoredFileInput) {
  const adapter = localFileStorageAdapter(input.adapter);
  if (!adapter) {
    return createStoredFileThroughGoSvc(input);
  }
  const id = input.id ?? createStoredFileId();
  const content = bytesFromContent(input.content);
  const key = storageKey({
    organizationId: input.organizationId,
    projectId: input.projectId,
    // Caller-chosen ids can be retried concurrently. A per-attempt key keeps a losing
    // insert from overwriting or deleting the winning attempt's object.
    id: input.id ? `${id}-${crypto.randomUUID()}` : id,
    filename: input.filename,
  });
  const uploaded = await adapter.put({
    key,
    body: content,
    contentType: input.contentType,
  });

  try {
    const dbClient = input.db ?? db;
    const [file] = await dbClient
      .insert(schema.storedFiles)
      .values({
        id,
        organizationId: input.organizationId,
        projectId: input.projectId ?? null,
        createdByUserId: input.createdByUserId ?? null,
        role: input.role,
        sourceKind: input.sourceKind,
        sourceInteractionId: input.sourceInteractionId ?? null,
        sourceJobId: input.sourceJobId ?? null,
        storageProvider: uploaded.provider,
        storageKey: uploaded.key,
        storageUrl: uploaded.url,
        downloadUrl: uploaded.downloadUrl,
        filename: input.filename,
        contentType: uploaded.contentType,
        byteSize: content.byteLength,
        sha256: await sha256Hex(content),
        etag: uploaded.etag,
        metadata: input.metadata ?? {},
      })
      .returning();

    if (!file) {
      throw new Error("Failed to create stored file: no row returned.");
    }

    return file;
  } catch (error) {
    await adapter.delete({ keyOrUrl: uploaded.key });
    throw error;
  }
}

async function createStoredFileThroughGoSvc(input: CreateStoredFileInput) {
  const { createGoSvcServerClient } = await import("@/lib/go-svc/go-svc-server-client");
  const created = await createGoSvcServerClient().storedFile.create({
    id: input.id,
    organizationId: input.organizationId,
    projectId: input.projectId ?? null,
    createdByUserId: input.createdByUserId ?? null,
    sourceInteractionId: input.sourceInteractionId ?? null,
    sourceJobId: input.sourceJobId ?? null,
    role: input.role,
    sourceKind: input.sourceKind,
    filename: input.filename,
    contentType: input.contentType,
    metadata: input.metadata ?? {},
    storageProvider: NEW_FILE_STORAGE_PROVIDER,
    content: bytesFromContent(input.content),
  });
  const [file] = await db
    .select()
    .from(schema.storedFiles)
    .where(eq(schema.storedFiles.id, created.id))
    .limit(1);
  if (!file) {
    throw new Error("Failed to create stored file: no row returned.");
  }
  return file;
}

/**
 * Removes a stored file a caller just created and did not keep, such as one whose
 * transaction failed: its row, then its bytes. Best effort.
 */
export async function discardStoredFile(
  file: Pick<
    typeof schema.storedFiles.$inferSelect,
    "id" | "organizationId" | "storageProvider" | "storageKey"
  >,
  options: { adapter?: FileStorageAdapter } = {},
) {
  await db
    .delete(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, file.id),
        eq(schema.storedFiles.organizationId, file.organizationId),
      ),
    )
    .catch(() => undefined);
  await getStoredFileStore(options.adapter)
    .delete(file)
    .catch(() => undefined);
}

export async function getStoredFileContent(input: StoredFileScopeInput) {
  const file = await getStoredFileForJobScope(input);
  if (!file) {
    throw new Error(`Stored file ${input.fileId} not found`);
  }

  const storedObject = await getStoredFileStore(input.adapter).read(file);
  if (!storedObject) {
    throw new Error(`Stored file content for ${input.fileId} not found`);
  }

  return {
    file,
    content: await readStoredObjectBody(storedObject.body),
  };
}

/** A stored file's content as a stream, for serving large files without holding them in memory. */
export async function getStoredFileStream(input: StoredFileScopeInput) {
  const file = await getStoredFileForJobScope(input);
  if (!file) {
    throw new Error(`Stored file ${input.fileId} not found`);
  }

  const storedObject = await getStoredFileStore(input.adapter).read(file);
  if (!storedObject) {
    throw new Error(`Stored file content for ${input.fileId} not found`);
  }

  return { file, body: storedObject.body };
}

export async function getStoredFileForJobScope(input: StoredFileScopeInput) {
  const dbClient = input.db ?? db;
  const filters: SQL[] = [
    eq(schema.storedFiles.id, input.fileId),
    eq(schema.storedFiles.organizationId, input.organizationId),
  ];

  if (input.projectId) {
    filters.push(
      or(eq(schema.storedFiles.projectId, input.projectId), isNull(schema.storedFiles.projectId))!,
    );
  }

  const [file] = await dbClient
    .select()
    .from(schema.storedFiles)
    .where(and(...filters))
    .limit(1);

  return file ?? null;
}

/** Best-effort delete of a stored file row and its object storage blob. */
export async function deleteStoredFile(input: {
  organizationId: string;
  projectId?: string | null;
  fileId: string;
  adapter?: FileStorageAdapter;
  db?: DbDeleteClient;
}) {
  const file = await getStoredFileForJobScope({
    organizationId: input.organizationId,
    projectId: input.projectId,
    fileId: input.fileId,
    db: input.db,
  });
  if (!file) {
    return;
  }

  await getStoredFileStore(input.adapter)
    .delete(file)
    .catch(() => undefined);

  const dbClient = input.db ?? db;
  await dbClient
    .delete(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, file.id),
        eq(schema.storedFiles.organizationId, input.organizationId),
      ),
    );
}

function stringMetadata(metadata: Record<string, unknown>, key: string) {
  const value = metadata[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

export async function createRepositorySourceFileVersion(input: RepositorySourceFileVersionInput) {
  if (input.db) {
    return createRepositorySourceFileVersionWithDb(input, input.db);
  }

  return db.transaction((tx) => createRepositorySourceFileVersionWithDb(input, tx));
}

async function createRepositorySourceFileVersionWithDb(
  input: RepositorySourceFileVersionInput,
  dbClient: DbInsertClient,
) {
  const projectId = input.storedFile.projectId;
  if (!projectId) {
    throw new Error("Repository source files must belong to a project.");
  }

  const sourcePath = normalizeSourcePath(input.sourcePath);
  const branchName = input.branchName?.trim() || "main";

  const [sourceFile] = await dbClient
    .insert(schema.repositorySourceFiles)
    .values({
      organizationId: input.storedFile.organizationId,
      projectId,
      sourcePath,
      branchName,
    })
    .onConflictDoUpdate({
      target: [
        schema.repositorySourceFiles.projectId,
        schema.repositorySourceFiles.branchName,
        schema.repositorySourceFiles.sourcePath,
      ],
      set: { updatedAt: new Date() },
    })
    .returning();

  if (!sourceFile) {
    throw new Error("Failed to create repository source file: no row returned.");
  }

  const [version] = await dbClient
    .insert(schema.repositorySourceFileVersions)
    .values({
      repositorySourceFileId: sourceFile.id,
      organizationId: input.storedFile.organizationId,
      projectId,
      sourcePath,
      storedFileId: input.storedFile.id,
      sourceHash: input.sourceHash ?? input.storedFile.sha256,
      contentId: input.contentId ?? null,
      commitSha: input.commitSha ?? null,
      workflowRunId: input.workflowRunId ?? null,
      uploadedByUserId: input.uploadedByUserId ?? input.storedFile.createdByUserId,
      uploadedByApiKeyId: input.uploadedByApiKeyId ?? null,
      uploadSurface: input.uploadSurface ?? null,
      keepApprovedTranslations: input.keepApprovedTranslations ?? false,
      deleteMissingKeys: input.deleteMissingKeys ?? false,
    })
    .returning();

  if (!version) {
    throw new Error("Failed to create repository source file version: no row returned.");
  }

  return version;
}

export async function getLatestRepositorySourceFileVersion(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string | null;
  db?: DbSelectClient;
}) {
  const dbClient = input.db ?? db;
  const sourcePath = normalizeSourcePath(input.sourcePath);
  const branchName = input.branchName?.trim() || "main";

  const [sourceFile] = await dbClient
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
        eq(schema.repositorySourceFiles.branchName, branchName),
      ),
    )
    .limit(1);
  if (!sourceFile) {
    return null;
  }

  const [version] = await dbClient
    .select()
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.repositorySourceFileId, sourceFile.id))
    .orderBy(
      desc(schema.repositorySourceFileVersions.createdAt),
      desc(schema.repositorySourceFileVersions.id),
    )
    .limit(1);

  return version ?? null;
}

export async function getRepositorySourceFileVersionForStoredFile(input: StoredFileScopeInput) {
  const dbClient = input.db ?? db;
  const branchName =
    input.branchName === undefined || input.branchName === null
      ? null
      : resolvedProjectBranchName(input.branchName);

  const [row] = await dbClient
    .select({ version: schema.repositorySourceFileVersions })
    .from(schema.repositorySourceFileVersions)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(
        schema.repositorySourceFiles.id,
        schema.repositorySourceFileVersions.repositorySourceFileId,
      ),
    )
    .where(
      and(
        eq(schema.repositorySourceFileVersions.storedFileId, input.fileId),
        eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        input.projectId
          ? eq(schema.repositorySourceFileVersions.projectId, input.projectId)
          : undefined,
        branchName ? eq(schema.repositorySourceFiles.branchName, branchName) : undefined,
      ),
    )
    .orderBy(
      sql`case when ${schema.repositorySourceFiles.branchName} = ${DEFAULT_PROJECT_BRANCH_NAME} then 0 else 1 end`,
      desc(schema.repositorySourceFileVersions.createdAt),
      desc(schema.repositorySourceFileVersions.id),
    )
    .limit(1);

  return row?.version ?? null;
}

/**
 * Custom placeholder patterns of the project file a stored file is a version of, picked the way
 * {@link getRepositorySourceFileVersionForStoredFile} picks the version: the file's own, or the
 * project's when it has none. Empty when the stored file is not a project file or neither has any.
 */
export async function getRepositorySourceFilePlaceholderPatternsForStoredFile(
  input: StoredFileScopeInput,
): Promise<string[]> {
  const dbClient = input.db ?? db;
  const branchName =
    input.branchName === undefined || input.branchName === null
      ? null
      : resolvedProjectBranchName(input.branchName);
  const [row] = await dbClient
    .select({
      placeholderPatterns: effectivePlaceholderPatternsSql(
        schema.repositorySourceFiles.placeholderPatterns,
        schema.repositorySourceFiles.projectId,
      ),
    })
    .from(schema.repositorySourceFileVersions)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(
        schema.repositorySourceFiles.id,
        schema.repositorySourceFileVersions.repositorySourceFileId,
      ),
    )
    .where(
      and(
        eq(schema.repositorySourceFileVersions.storedFileId, input.fileId),
        eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        input.projectId
          ? eq(schema.repositorySourceFileVersions.projectId, input.projectId)
          : undefined,
        branchName ? eq(schema.repositorySourceFiles.branchName, branchName) : undefined,
      ),
    )
    .orderBy(
      sql`case when ${schema.repositorySourceFiles.branchName} = ${DEFAULT_PROJECT_BRANCH_NAME} then 0 else 1 end`,
      desc(schema.repositorySourceFileVersions.createdAt),
      desc(schema.repositorySourceFileVersions.id),
    )
    .limit(1);

  return normalizePlaceholderPatterns(row?.placeholderPatterns);
}

export async function ensureRepositorySourceFileVersionForStoredFile(
  input: StoredFileScopeInput & { db: DbReadWriteClient },
) {
  const version = await getRepositorySourceFileVersionForStoredFile(input);
  if (version) {
    return version;
  }

  const file = await getStoredFileForJobScope(input);
  if (!file || file.sourceKind !== "repository_file" || !file.projectId) {
    return null;
  }

  const sourcePath = stringMetadata(file.metadata, "sourcePath");
  if (!sourcePath) {
    return null;
  }

  return createRepositorySourceFileVersion({
    db: input.db,
    storedFile: file,
    sourcePath,
    branchName: input.branchName ?? undefined,
    sourceHash: stringMetadata(file.metadata, "sourceHash"),
    commitSha: stringMetadata(file.metadata, "commitSha"),
    workflowRunId: stringMetadata(file.metadata, "workflowRunId"),
    uploadedByUserId: file.createdByUserId,
    uploadSurface: stringMetadata(file.metadata, "uploadSurface"),
  });
}
