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

import { hasCapability } from "@/api/auth/policy";
import { createStoredFile, discardStoredFile } from "@/lib/file-storage/records";
import { sourceContentType } from "@/lib/file-storage/source-file-metadata";
import { isErr } from "@/lib/primitives/result/results";
import { grantScopeAllowsLocales } from "@/lib/projects/access/project-grant-policy";
import { resolveProjectAccessLevel } from "@/lib/projects/access/project-grant-scope";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import {
  getTranslationFileImport,
  type TranslationFileImportState,
} from "@/lib/projects/files/translation-file-import-state";
import {
  canApproveImportedTranslations,
  effectiveTranslationImportStatus,
} from "@/lib/projects/files/translation-import-policy";
import { isVendorMember } from "@/lib/workos/vendor-membership";
import { createTranslationFileImportQueue } from "@/workflows/adapters";

import type { VisualTmsImportMode, VisualTmsProvider } from "../../schema/types";
import type { TmsProjectFile } from "./load-tms-project-file";
import type { TmsActor } from "./open-tms-session";
import { fileNameOf, pollTms, TmsWorkError } from "./tms-work";

export type TmsTranslationFile = {
  /** The language in the TMS's own words. */
  languageId: string;
  /** The project's language it goes to. */
  locale: string;
  content: Uint8Array;
};

export type TmsImportResult = {
  importId: string;
  languageId: string;
  locale: string;
  /** `importing` when the import goes on after the step. */
  status: "imported" | "importing";
  imported: number;
  /** Strings of the file that the project does not have. */
  unmatched: number;
};

/** What the person who saved the step may do with translations of this project. */
async function resolveImportAccess(input: {
  organizationId: string;
  projectId: string;
  actor: TmsActor;
  locales: string[];
}) {
  const { userId, role } = input.actor;
  const refused = new TmsWorkError(
    "translation_import_forbidden",
    "The person who last saved this workflow cannot import translations into the project.",
  );
  if (
    !hasCapability(role, "translations:import") ||
    (await isVendorMember({ organizationId: input.organizationId, userIdOrWorkosUserId: userId }))
  ) {
    throw refused;
  }
  const access = await resolveProjectAccessLevel({
    organizationId: input.organizationId,
    userId,
    projectId: input.projectId,
    workspaceRole: role,
    organizationWide: hasCapability(role, "teams:write"),
  });
  if (access.kind === "grant" && !grantScopeAllowsLocales(access.scope, "edit", input.locales)) {
    throw refused;
  }
  return access;
}

/**
 * Imports translated files the way the public API does, and waits for the result. Approved
 * translations are never replaced, and strings the TMS left in the source language are skipped.
 */
export async function importTmsTranslations(input: {
  organizationId: string;
  provider: VisualTmsProvider;
  actor: TmsActor;
  projectFile: TmsProjectFile;
  files: readonly TmsTranslationFile[];
  importMode: VisualTmsImportMode;
  signal?: AbortSignal;
}): Promise<TmsImportResult[]> {
  const { organizationId, projectFile, actor } = input;
  const { projectId, sourcePath, branchName } = projectFile;
  const access = await resolveImportAccess({
    organizationId,
    projectId,
    actor,
    locales: input.files.map((file) => file.locale),
  });
  await projectBranchService.ensureDefaultBranch({
    organizationId,
    projectId,
    createdByUserId: actor.userId,
  });
  const writable = await projectBranchService.assertWritable({ projectId, branchName });
  if (isErr(writable)) {
    throw new TmsWorkError(
      "protected_branch",
      `Translations can't be imported into the branch ${branchName}: it is protected or was removed.`,
    );
  }

  const queue = createTranslationFileImportQueue();
  const filename = fileNameOf(sourcePath);
  const queued: Array<{ importId: string; file: TmsTranslationFile }> = [];
  for (const file of input.files) {
    const importStatus = effectiveTranslationImportStatus(
      input.importMode,
      canApproveImportedTranslations({ role: actor.role, access, locale: file.locale }),
    );
    const storedFile = await createStoredFile({
      organizationId,
      projectId,
      createdByUserId: actor.userId,
      role: "reference",
      sourceKind: "tms_file",
      filename,
      contentType: sourceContentType(sourcePath),
      content: Buffer.from(file.content),
      metadata: {
        sourcePath,
        targetLocale: file.locale,
        importStatus,
        translationImport: { status: "queued" },
        uploadSurface: `workflow_${input.provider}_translations`,
      },
    });
    try {
      await queue.enqueue({
        organizationId,
        projectId,
        storedFileId: storedFile.id,
        sourcePath,
        targetLocale: file.locale,
        actorUserId: actor.userId,
        branchName,
        importStatus,
        translationFilename: filename,
        protections: { allowEqualToSource: false, overwriteApproved: false },
      });
    } catch (error) {
      await discardStoredFile(storedFile);
      throw error;
    }
    queued.push({ importId: storedFile.id, file });
  }

  const states = await waitForImports({ ...input, projectId, queued });
  return queued.map(({ importId, file }) => {
    const state = states.get(importId);
    if (state?.status === "failed") {
      throw new TmsWorkError(
        "translation_import_failed",
        `The translations in ${file.locale} could not be imported (${state.error}).`,
      );
    }
    const done = state?.status === "imported" ? state : null;
    return {
      importId,
      languageId: file.languageId,
      locale: file.locale,
      status: done ? "imported" : "importing",
      imported: done?.imported ?? 0,
      unmatched: done?.unmatched ?? 0,
    };
  });
}

async function waitForImports(input: {
  organizationId: string;
  projectId: string;
  queued: ReadonlyArray<{ importId: string }>;
  signal?: AbortSignal;
}) {
  const states = new Map<string, TranslationFileImportState>();
  await pollTms(async () => {
    for (const { importId } of input.queued) {
      const known = states.get(importId)?.status;
      if (known === "imported" || known === "failed") continue;
      const record = await getTranslationFileImport({
        organizationId: input.organizationId,
        projectId: input.projectId,
        importId,
      });
      if (record) states.set(importId, record.state);
    }
    const over = input.queued.every(({ importId }) => {
      const status = states.get(importId)?.status;
      return status === "imported" || status === "failed";
    });
    return over ? true : null;
  }, input.signal);
  return states;
}
