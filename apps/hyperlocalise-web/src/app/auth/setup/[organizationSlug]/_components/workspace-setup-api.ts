"use client";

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
import type { IntlShape } from "react-intl";

import { hasCapability } from "@/api/auth/policy";
import { createTeamsApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/teams/_components/teams-api";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import {
  memoryImportFormatFromFilename,
  normalizeMemoryImportUploadBytes,
} from "@/lib/memory/decode-import-file";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "@/lib/teams/default-workspace-team-constants";

import type { WorkspaceSetupApi } from "../controllers/workspace-setup-controller";
import { fileExtension, knowledgeNameFromFilename } from "../store/workspace-setup-store";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

type SignedUpload = { url: string; method: string; headers: Record<string, string[]> };

async function putSignedUpload(upload: SignedUpload, body: BodyInit, failure: string) {
  const headers = new Headers();
  for (const [name, values] of Object.entries(upload.headers)) {
    headers.set(name, values.join(","));
  }
  const response = await fetch(upload.url, { method: upload.method, headers, body });
  if (!response.ok) {
    throw new Error(failure);
  }
}

/** Wraps a go-svc call so its error reads well, keeping the original as the cause. */
async function withGoSvcMessage<T>(run: () => Promise<T>, fallback: string): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
  }
}

/** A vendor team is never offered: it would shut the invited person out of the workspace. */
function resolveDefaultTeamId(teams: { id: string; slug: string; isVendor?: boolean }[]) {
  return (
    teams.find((team) => team.slug === DEFAULT_WORKSPACE_TEAM_SLUG)?.id ??
    teams.find((team) => !team.isVendor)?.id ??
    undefined
  );
}

export function createWorkspaceSetupApi({
  client,
  intl,
  organizationSlug,
}: {
  client: GoSvcClient;
  intl: IntlShape;
  organizationSlug: string;
}): WorkspaceSetupApi {
  let defaultTeamIdPromise: Promise<string | undefined> | null = null;
  const defaultTeamId = () => {
    defaultTeamIdPromise ??= createTeamsApi(client)
      .listTeams(organizationSlug)
      .then(resolveDefaultTeamId)
      .catch(() => {
        defaultTeamIdPromise = null;
        return undefined;
      });
    return defaultTeamIdPromise;
  };

  async function importGlossary(file: File, project: { id: string; sourceLocale: string }) {
    const failure = intl.formatMessage(messages.glossaryImportFailed);
    const { glossary } = await withGoSvcMessage(
      () =>
        client.glossary.create(organizationSlug, {
          name: knowledgeNameFromFilename(file.name),
          sourceLocale: project.sourceLocale,
          controlLevel: "org",
          projectIds: [project.id],
        }),
      failure,
    );
    const extension = fileExtension(file.name);
    const format = extension === "tbx" ? "tbx" : extension === "xlsx" ? "xlsx" : "csv";

    await withGoSvcMessage(async () => {
      const upload = await client.glossary.importUpload(organizationSlug, glossary.id, {
        format,
        sourceFilename: file.name,
        contentType: file.type || "application/octet-stream",
        byteSize: file.size,
      });
      await putSignedUpload(upload.upload, file, failure);
      await client.glossary.importFinalize(organizationSlug, glossary.id, {
        reportId: upload.reportId,
        mode: "merge",
        strictLocale: true,
        localeMapping: {},
        deduplicate: true,
      });
    }, failure);
  }

  async function importMemory(file: File, project: { id: string }) {
    const failure = intl.formatMessage(messages.memoryImportFailed);
    const format = memoryImportFormatFromFilename(file.name);
    if (!format) {
      throw new Error(intl.formatMessage(messages.memoryFileUnsupported));
    }
    const bytes = normalizeMemoryImportUploadBytes(new Uint8Array(await file.arrayBuffer()));

    await withGoSvcMessage(async () => {
      const { memory } = await client.memory.create(organizationSlug, {
        name: knowledgeNameFromFilename(file.name),
      });
      await client.memory.projects.attach(organizationSlug, memory.id, {
        projectId: project.id,
        priority: 0,
      });
      const upload = await client.memory.entries.createImportUpload(organizationSlug, memory.id, {
        format,
        sourceFilename: file.name,
        contentType: file.type || "application/octet-stream",
        byteSize: bytes.byteLength,
      });
      try {
        await putSignedUpload(upload.upload, bytes.slice().buffer, failure);
        // Straight from the upload to the memory: there is nothing to compare it with yet.
        await client.memory.entries.queueImport(organizationSlug, memory.id, {
          attemptId: upload.attemptId,
          mode: "apply",
        });
      } catch (error) {
        void client.memory.entries
          .cancelImport(organizationSlug, memory.id, { attemptId: upload.attemptId })
          .catch(() => undefined);
        throw error;
      }
    }, failure);
  }

  return {
    async createProject(input) {
      const { project } = await withGoSvcMessage(
        () => client.project.create(organizationSlug, input),
        intl.formatMessage(messages.createProjectFailed),
      );
      return {
        id: project.id,
        name: project.name,
        sourceLocale: project.sourceLocale ?? input.sourceLocale,
        targetLocales: project.targetLocales,
      };
    },

    async importKnowledge({ kind, file, project }) {
      if (kind === "glossary") {
        await importGlossary(file, project);
      } else {
        await importMemory(file, project);
      }
    },

    async invite({ email, role }) {
      const teamId = hasCapability(role, "teams:write") ? undefined : await defaultTeamId();
      await withGoSvcMessage(
        () =>
          client.member.invite(organizationSlug, {
            email,
            role,
            ...(teamId ? { teamId } : {}),
          }),
        intl.formatMessage(messages.inviteFailed),
      );
    },
  };
}
