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
import type {
  TmsMigrationFile,
  TmsMigrationProjectSummary,
  TmsMigrationScope,
  TmsMigrationTranslationMode,
  TmsProjectMigrationSource,
} from "@/lib/providers/contracts/tms-project-migration";
import type { TmsProviderContext } from "@/lib/providers/contracts/tms-provider";

import {
  CrowdinApiClient,
  CrowdinApiError,
  type CrowdinDirectory,
  type CrowdinFile,
  type CrowdinProject,
} from "./crowdin-api";

type ClientFactory = (input: {
  credential: { baseUrl?: string | null };
  secretMaterial: string;
  signal?: AbortSignal;
}) => CrowdinApiClient;

const defaultClientFactory: ClientFactory = (input) =>
  new CrowdinApiClient({
    token: input.secretMaterial,
    baseUrl: input.credential.baseUrl ?? undefined,
    signal: input.signal,
  });

function parseId(value: string, label: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(`invalid_crowdin_${label}`);
  }
  return id;
}

function toSummary(project: CrowdinProject): TmsMigrationProjectSummary {
  return {
    externalProjectId: String(project.id),
    name: project.name,
    description: project.description?.trim() || null,
    sourceLocale: project.sourceLanguageId || null,
    targetLocales: project.targetLanguageIds ?? [],
    lastActivityAt: project.lastActivity?.trim() || null,
  };
}

/** Directory path inside its branch, e.g. `locales/en/`, or "" at the branch root. */
export function crowdinDirectoryPaths(directories: CrowdinDirectory[]): Map<number, string> {
  const byId = new Map(directories.map((directory) => [directory.id, directory]));
  const paths = new Map<number, string>();
  for (const directory of directories) {
    const parts: string[] = [];
    const visited = new Set<number>();
    let current: CrowdinDirectory | undefined = directory;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      parts.unshift(current.name);
      current = current.directoryId === null ? undefined : byId.get(current.directoryId);
    }
    paths.set(directory.id, parts.length > 0 ? `${parts.join("/")}/` : "");
  }
  return paths;
}

export function crowdinMigrationFiles(input: {
  files: CrowdinFile[];
  directories: CrowdinDirectory[];
  branchNames: Map<number, string>;
}): TmsMigrationFile[] {
  const directoryPaths = crowdinDirectoryPaths(input.directories);
  return input.files.map((file) => {
    const directoryPath =
      file.directoryId === null ? "" : (directoryPaths.get(file.directoryId) ?? "");
    return {
      externalFileId: String(file.id),
      sourcePath: `${directoryPath}${file.name}`,
      filename: file.name,
      branch: file.branchId === null ? null : (input.branchNames.get(file.branchId) ?? null),
      format: file.type || null,
    };
  });
}

/**
 * Crowdin export for the migration pathway. Crowdin language ids are the locale codes the rest of
 * the app already uses for Crowdin projects, so they pass through unchanged.
 */
export class CrowdinProjectMigrationSource implements TmsProjectMigrationSource {
  constructor(private readonly createClient: ClientFactory = defaultClientFactory) {}

  async listProjects(context: TmsProviderContext): Promise<TmsMigrationProjectSummary[]> {
    const projects = await this.createClient(context).listProjects();
    return projects.map(toSummary);
  }

  async getInventory(scope: TmsMigrationScope) {
    const client = this.createClient(scope);
    const projectId = parseId(scope.externalProjectId, "project_id");
    let project: CrowdinProject;
    try {
      project = await client.getProject(projectId);
    } catch (error) {
      if (error instanceof CrowdinApiError && error.status === 404) return null;
      throw error;
    }
    // Without a branch filter Crowdin lists every directory and file, branches included.
    const [branches, directories, files] = await Promise.all([
      client.listBranches(projectId),
      client.listDirectories(projectId),
      client.listFiles(projectId),
    ]);
    const branchNames = new Map(branches.map((branch) => [branch.id, branch.name]));
    return {
      project: toSummary(project),
      branches: branches.map((branch) => branch.name),
      files: crowdinMigrationFiles({ files, directories, branchNames }),
    };
  }

  async downloadSourceFile(scope: TmsMigrationScope, file: TmsMigrationFile) {
    const client = this.createClient(scope);
    const link = await client.downloadFile(
      parseId(scope.externalProjectId, "project_id"),
      parseId(file.externalFileId, "file_id"),
    );
    return client.downloadUrl(link.url);
  }

  async downloadTranslationFile(
    scope: TmsMigrationScope,
    file: TmsMigrationFile,
    locale: string,
    mode: TmsMigrationTranslationMode,
  ) {
    const client = this.createClient(scope);
    const link = await client.buildFileTranslation(
      parseId(scope.externalProjectId, "project_id"),
      parseId(file.externalFileId, "file_id"),
      { targetLanguageId: locale, exportApprovedOnly: mode === "approved" },
    );
    if (!link.url) return null;
    const content = await client.downloadUrl(link.url);
    return content.byteLength > 0 ? content : null;
  }
}

export const crowdinProjectMigrationSource = new CrowdinProjectMigrationSource();
