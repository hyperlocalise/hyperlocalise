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
import { and, asc, eq, inArray, type SQL } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import {
  dedupeRepositoryRefs,
  type RepositoryProvider,
  type RepositoryRef,
} from "@/lib/repositories/repository-ref";

/** Most repositories one project can link. */
export const MAX_PROJECT_REPOSITORIES = 10;

export type ProjectRepository = RepositoryRef & {
  label: string | null;
  pathHint: string | null;
  position: number;
};

export type ProjectRepositoryInput = RepositoryRef & {
  label?: string | null;
  pathHint?: string | null;
};

export type ProjectRepositoryScope = {
  repositories: ProjectRepository[];
  /** `project` when the project links repositories, `workspace` for the enabled GitHub fallback. */
  source: "project" | "workspace";
};

function cleanOptionalText(value: string | null | undefined, maxLength: number): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

/**
 * Turns a path glob into a matcher. Supports `*` (within a segment), `**` (across segments) and
 * `?`; a glob without a slash matches the file name anywhere, as `.gitignore` does.
 */
export function matchesPathHint(pathHint: string | null, sourcePath: string): boolean {
  const patterns = (pathHint ?? "")
    .split(",")
    .map((pattern) => pattern.trim().replace(/^\/+/, ""))
    .filter(Boolean);
  const path = sourcePath.replace(/^\/+/, "");
  return patterns.some((pattern) => {
    const anchored = pattern.includes("/") ? pattern : `**/${pattern}`;
    let source = "";
    for (let index = 0; index < anchored.length; index++) {
      const char = anchored[index];
      if (char === "*" && anchored[index + 1] === "*") {
        source += anchored[index + 2] === "/" ? "(?:.*/)?" : ".*";
        index += anchored[index + 2] === "/" ? 2 : 1;
      } else if (char === "*") {
        source += "[^/]*";
      } else if (char === "?") {
        source += "[^/]";
      } else {
        source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
      }
    }
    return new RegExp(`^${source}(?:/.*)?$`).test(path);
  });
}

/**
 * Orders repositories for one string: those whose path hint matches the source path first, then
 * the project's own order.
 */
export function rankProjectRepositoriesForPath<T extends { pathHint: string | null }>(
  repositories: readonly T[],
  sourcePath: string,
): T[] {
  const matching = repositories.filter((repository) =>
    matchesPathHint(repository.pathHint, sourcePath),
  );
  const rest = repositories.filter(
    (repository) => !matchesPathHint(repository.pathHint, sourcePath),
  );
  return [...matching, ...rest];
}

export class ProjectRepositoryService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "projects.repositories");
  }

  async list(input: { organizationId: string; projectId: string }): Promise<ProjectRepository[]> {
    const rows = await this.database
      .select({
        provider: schema.projectRepositories.provider,
        fullName: schema.projectRepositories.repositoryFullName,
        label: schema.projectRepositories.label,
        pathHint: schema.projectRepositories.pathHint,
        position: schema.projectRepositories.position,
      })
      .from(schema.projectRepositories)
      .where(
        and(
          eq(schema.projectRepositories.organizationId, input.organizationId),
          eq(schema.projectRepositories.projectId, input.projectId),
        ),
      )
      .orderBy(asc(schema.projectRepositories.position), asc(schema.projectRepositories.createdAt));
    return rows;
  }

  /** Replaces the project's repositories with `repositories`, in that order. */
  async replace(input: {
    organizationId: string;
    projectId: string;
    repositories: ProjectRepositoryInput[];
    userId: string | null;
  }): Promise<ProjectRepository[]> {
    const byKey = new Map(
      input.repositories.map((repository) => [
        `${repository.provider}:${repository.fullName}`,
        repository,
      ]),
    );
    const ordered = dedupeRepositoryRefs(input.repositories)
      .slice(0, MAX_PROJECT_REPOSITORIES)
      .map((ref, position) => {
        const source = byKey.get(`${ref.provider}:${ref.fullName}`);
        return {
          organizationId: input.organizationId,
          projectId: input.projectId,
          provider: ref.provider,
          repositoryFullName: ref.fullName,
          label: cleanOptionalText(source?.label, 40),
          pathHint: cleanOptionalText(source?.pathHint, 255),
          position,
          createdByUserId: input.userId,
        };
      });

    await this.database.transaction(async (tx) => {
      await tx
        .delete(schema.projectRepositories)
        .where(
          and(
            eq(schema.projectRepositories.organizationId, input.organizationId),
            eq(schema.projectRepositories.projectId, input.projectId),
          ),
        );
      if (ordered.length > 0) {
        await tx.insert(schema.projectRepositories).values(ordered);
      }
    });

    this.log.info(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositoryCount: ordered.length,
      },
      "project repositories replaced",
    );
    return this.list(input);
  }

  /**
   * The repositories String Context and chat use for a project: its own list, or else the
   * workspace's enabled, unarchived GitHub repositories.
   */
  async resolveScope(input: {
    organizationId: string;
    projectId: string | null;
  }): Promise<ProjectRepositoryScope> {
    if (input.projectId) {
      const linked = await this.list({
        organizationId: input.organizationId,
        projectId: input.projectId,
      });
      if (linked.length > 0) {
        return { repositories: linked, source: "project" };
      }
    }

    const enabled = await this.database
      .select({ fullName: schema.githubInstallationRepositories.fullName })
      .from(schema.githubInstallationRepositories)
      .where(
        and(
          eq(schema.githubInstallationRepositories.organizationId, input.organizationId),
          eq(schema.githubInstallationRepositories.enabled, true),
          eq(schema.githubInstallationRepositories.archived, false),
        ),
      )
      .orderBy(asc(schema.githubInstallationRepositories.fullName));
    return {
      repositories: enabled.map((repository, position) => ({
        provider: "github" as const,
        fullName: repository.fullName,
        label: null,
        pathHint: null,
        position,
      })),
      source: "workspace",
    };
  }

  /**
   * Projects that link each repository of `provider`, keyed by repository full name.
   * `projectWhere` limits them to the projects the caller may see (`buildAccessibleProjectsWhere`),
   * so a list shown to a member never names projects they cannot open.
   */
  async listLinkedProjects(input: {
    organizationId: string;
    provider: RepositoryProvider;
    repositoryFullNames: string[];
    projectWhere: SQL;
  }): Promise<Map<string, { id: string; name: string }[]>> {
    const linked = new Map<string, { id: string; name: string }[]>();
    if (input.repositoryFullNames.length === 0) {
      return linked;
    }
    const rows = await this.database
      .select({
        repositoryFullName: schema.projectRepositories.repositoryFullName,
        projectId: schema.projects.id,
        projectName: schema.projects.name,
      })
      .from(schema.projectRepositories)
      .innerJoin(schema.projects, eq(schema.projects.id, schema.projectRepositories.projectId))
      .where(
        and(
          eq(schema.projectRepositories.organizationId, input.organizationId),
          eq(schema.projectRepositories.provider, input.provider),
          inArray(schema.projectRepositories.repositoryFullName, input.repositoryFullNames),
          input.projectWhere,
        ),
      )
      .orderBy(asc(schema.projects.name));
    for (const row of rows) {
      const projects = linked.get(row.repositoryFullName) ?? [];
      projects.push({ id: row.projectId, name: row.projectName });
      linked.set(row.repositoryFullName, projects);
    }
    return linked;
  }
}

export const projectRepositoryService = new ProjectRepositoryService();
