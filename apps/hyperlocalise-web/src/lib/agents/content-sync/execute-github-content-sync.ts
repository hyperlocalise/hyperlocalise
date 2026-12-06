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
import { and, eq, inArray, like } from "drizzle-orm";

import { canPushToGitHubRepository } from "@/lib/agents/repository-write-gate";
import { db, schema } from "@/lib/database/client";
import {
  uploadRepositorySourceFilesFromSandbox,
  type UploadRepositorySourceFileResult,
} from "@/lib/file-storage/upload-repository-source-files";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import { dispatchSourceBatchWhenSyncStored } from "@/lib/visual-workflows/dispatch/source-batch";
import {
  inferSupportedSourceUploadFormat,
  inferSupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";
import { runSandboxCommand } from "@/lib/translation/sandbox";
import { isSafeRepositoryRelativePath } from "@/lib/i18n/safe-repository-path";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { loadProjectHtmlTranslationDownload } from "@/lib/projects/files/html-translation-download";
import { loadProjectLottieTranslationDownload } from "@/lib/projects/files/lottie-translation-download";
import {
  loadProjectOfficeTranslationDownload,
  officeTranslationDownloadFilename,
} from "@/lib/projects/files/office-translation-download";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";
import { createLogger } from "@/lib/log";

import {
  createGithubRepositoryAutomationSandbox,
  resolveDefaultBranchHeadSha,
  disposeGithubRepositoryAutomationSandbox,
} from "@/lib/agents/github/github-repository-automation-sandbox";
import {
  commitPushAndCreatePullTranslationsPullRequest,
  hasDiffAgainstBase,
} from "@/lib/agents/github/github-repository-automation-pull-translations-pr";
import { buildPullTranslationsBranchName } from "@/lib/agents/github/github-repository-automation-pull-translations-branch";

import {
  buildContentSyncLocalePath,
  buildContentSyncLottiePushTarget,
  buildContentSyncPushCandidate,
  isContentSyncOfficeCompatiblePath,
} from "./content-sync-export";
import { rewriteContentSyncProviderPath, rewriteContentSyncSourcePath } from "./content-sync-paths";
import type { ContentSyncConfig } from "./content-sync-types";

const logger = createLogger("content-sync-github");

/** How long a run waits for the files it stored to be read before its workflows start. */
const INGEST_WAIT_TIMEOUT_MS = 120_000;
const UNREAD_LOOKUP_CHUNK = 500;

export type ContentSyncSummary = {
  pulled: { uploaded: number; skipped: number; failed: number };
  pushed: { written: number; pullRequestUrl?: string };
};

export type ContentSyncError = {
  code: string;
  message: string;
};

function parseGitLsFiles(output: string): string[] {
  return output
    .split("\0")
    .map((path) => path.trim())
    .filter((path) => path.length > 0);
}

export async function executeGithubContentSync(input: {
  organizationId: string;
  projectId: string;
  automationId: string;
  runId: string;
  syncConfig: ContentSyncConfig;
  pullRequestBranchKey?: string;
}): Promise<Result<ContentSyncSummary, ContentSyncError>> {
  const [repository] = await db
    .select()
    .from(schema.githubInstallationRepositories)
    .where(
      and(
        eq(schema.githubInstallationRepositories.organizationId, input.organizationId),
        eq(schema.githubInstallationRepositories.id, input.syncConfig.connectionId),
      ),
    )
    .limit(1);

  if (!repository) {
    return err({
      code: "content_sync_connection_required",
      message: "Connect this provider in Integrations before enabling content sync.",
    });
  }
  if (!repository.enabled || repository.archived) {
    return err({
      code: "content_sync_connection_required",
      message: "Enable this repository in Integrations before syncing.",
    });
  }

  const [owner, repo] = repository.fullName.split("/");
  if (!owner || !repo) {
    return err({
      code: "content_sync_connection_required",
      message: "The GitHub repository name is invalid.",
    });
  }

  const head = await resolveDefaultBranchHeadSha({
    installationId: repository.githubInstallationId,
    owner,
    repo,
    branch: repository.defaultBranch,
  });

  let sandboxId: string | null = null;
  try {
    sandboxId = await createGithubRepositoryAutomationSandbox({
      installationId: repository.githubInstallationId,
      repositoryFullName: repository.fullName,
      revision: head.sha,
      cloneDepth: 1,
    });

    const folderArgs =
      input.syncConfig.providerFolder.length > 0 ? ["--", input.syncConfig.providerFolder] : [];
    const listResult = await runSandboxCommand(
      sandboxId,
      "git",
      ["ls-files", "-z", ...folderArgs],
      {
        output: "stdout",
      },
    );
    if (listResult.exitCode !== 0) {
      return err({
        code: "content_sync_folder_invalid",
        message: "Could not list files in the provider folder.",
      });
    }

    const sandboxPaths = parseGitLsFiles(listResult.output).filter(
      (path) => isSafeRepositoryRelativePath(path) && inferSupportedSourceUploadFormat(path),
    );

    if (sandboxPaths.length === 0 && input.syncConfig.providerFolder.length > 0) {
      const folderCheck = await runSandboxCommand(
        sandboxId,
        "git",
        ["ls-files", "--error-unmatch", "--", input.syncConfig.providerFolder],
        { output: "stdout" },
      );
      if (folderCheck.exitCode !== 0) {
        return err({
          code: "content_sync_folder_invalid",
          message: "The provider folder was not found in this repository.",
        });
      }
    }

    const fileResults = await uploadRepositorySourceFilesFromSandbox({
      sandboxId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      paths: sandboxPaths,
      commitSha: head.sha,
      workflowRunId: input.runId,
      uploadSurface: "content_sync",
      // A sync lists the whole folder at every commit, so a file is stored again only when its
      // bytes changed, as the GitLab and Bitbucket syncs do.
      skipUnchanged: "content",
      rewriteSourcePath: (sandboxPath) =>
        rewriteContentSyncSourcePath({
          sandboxPath,
          providerFolder: input.syncConfig.providerFolder,
          projectFolder: input.syncConfig.projectFolder,
        }),
    });

    const pulled = { uploaded: 0, skipped: 0, failed: 0 };
    for (const result of fileResults) {
      if (result.outcome === "uploaded") {
        pulled.uploaded += 1;
      } else if (result.outcome === "failed") {
        pulled.failed += 1;
      } else {
        pulled.skipped += 1;
      }
    }

    // An unchanged file is not stored again, so nothing else would retry a read that failed.
    await requeueUnreadUnchangedFiles({
      organizationId: input.organizationId,
      projectId: input.projectId,
      results: fileResults,
    });

    if (pulled.uploaded > 0) {
      // Workflows that run once per sync start when this run's files have been read.
      await dispatchSourceBatchWhenSyncStored({
        organizationId: input.organizationId,
        projectId: input.projectId,
        runId: input.runId,
        waitTimeoutMs: INGEST_WAIT_TIMEOUT_MS,
      });
    }

    if (pulled.failed > 0) {
      return err({
        code: "content_sync_pull_failed",
        message: "Some source files failed to import.",
      });
    }

    const pushResult = await pushGithubTranslations({
      sandboxId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      runId: input.runId,
      installationId: repository.githubInstallationId,
      githubRepositoryId: repository.githubRepositoryId,
      repositoryFullName: repository.fullName,
      baseBranch: head.branch,
      baseSha: head.sha,
      syncConfig: input.syncConfig,
      pullRequestBranchKey: input.pullRequestBranchKey,
    });

    if (isErr(pushResult)) {
      return err(pushResult.error);
    }

    logger.info(
      {
        automationId: input.automationId,
        pulled,
        pushed: pushResult.value,
      },
      "github content sync completed",
    );

    return ok({
      pulled,
      pushed: pushResult.value,
    });
  } finally {
    if (sandboxId) {
      await disposeGithubRepositoryAutomationSandbox(sandboxId);
    }
  }
}

/**
 * Queues the ingest again for files this run left as they were whose latest version was never
 * read or failed to read. Best effort: a file that cannot be queued is tried again next run.
 */
async function requeueUnreadUnchangedFiles(input: {
  organizationId: string;
  projectId: string;
  results: UploadRepositorySourceFileResult[];
}): Promise<void> {
  const unchanged = new Map<string, { path: string; storedFileId: string }>();
  for (const result of input.results) {
    if (
      result.outcome === "skipped" &&
      result.reason === "unchanged" &&
      result.sourceFileVersionId &&
      result.storedFileId
    ) {
      unchanged.set(result.sourceFileVersionId, {
        path: result.path,
        storedFileId: result.storedFileId,
      });
    }
  }
  const versionIds = [...unchanged.keys()];
  for (let start = 0; start < versionIds.length; start += UNREAD_LOOKUP_CHUNK) {
    try {
      const unread = await db
        .select({ id: schema.repositorySourceFileVersions.id })
        .from(schema.repositorySourceFileVersions)
        .where(
          and(
            eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
            inArray(
              schema.repositorySourceFileVersions.id,
              versionIds.slice(start, start + UNREAD_LOOKUP_CHUNK),
            ),
            inArray(schema.repositorySourceFileVersions.ingestState, ["pending", "failed"]),
          ),
        );
      for (const { id } of unread) {
        const file = unchanged.get(id)!;
        await enqueueSourceFileIngestAfterUpload({
          organizationId: input.organizationId,
          projectId: input.projectId,
          storedFileId: file.storedFileId,
          sourceFileVersionId: id,
          sourcePath: file.path,
        });
      }
    } catch (error) {
      logger.warn(
        { projectId: input.projectId, err: error },
        "github content sync could not queue an ingest again",
      );
    }
  }
}

async function pushGithubTranslations(input: {
  sandboxId: string;
  organizationId: string;
  projectId: string;
  runId: string;
  installationId: string;
  githubRepositoryId: string;
  repositoryFullName: string;
  baseBranch: string;
  baseSha: string;
  syncConfig: ContentSyncConfig;
  pullRequestBranchKey?: string;
}): Promise<Result<{ written: number; pullRequestUrl?: string }, ContentSyncError>> {
  const installationId = Number.parseInt(input.installationId, 10);
  if (!Number.isFinite(installationId)) {
    return ok({ written: 0 });
  }
  const writeGate = await canPushToGitHubRepository({
    installationId,
    repositoryFullName: input.repositoryFullName,
  });
  if (!writeGate.canPush) {
    return ok({ written: 0 });
  }

  const [project] = await db
    .select({
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);

  const targetLocales = Array.isArray(project?.targetLocales) ? project.targetLocales : [];
  if (targetLocales.length === 0) {
    return ok({ written: 0 });
  }

  const prefix = `${input.syncConfig.projectFolder.replace(/\/+$/, "")}/%`;
  const sourceFiles = await db
    .select({ sourcePath: schema.repositorySourceFiles.sourcePath })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        like(schema.repositorySourceFiles.sourcePath, prefix),
      ),
    );

  const candidates: { targetPath: string; content: Buffer }[] = [];
  for (const file of sourceFiles) {
    const providerPath = rewriteContentSyncProviderPath({
      projectPath: file.sourcePath,
      providerFolder: input.syncConfig.providerFolder,
      projectFolder: input.syncConfig.projectFolder,
    });
    if (!providerPath) {
      continue;
    }

    for (const locale of targetLocales) {
      if (isContentSyncOfficeCompatiblePath(providerPath)) {
        const officeDownload = await loadProjectOfficeTranslationDownload({
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourcePath: file.sourcePath,
          targetLocale: locale,
        });
        if (isErr(officeDownload)) {
          logger.warn(
            { projectId: input.projectId, errorCode: officeDownload.error.code },
            "content sync skipped Office export",
          );
          continue;
        }
        if (officeDownload.value && officeDownload.value.translatedKeyCount > 0) {
          candidates.push({
            targetPath: officeTranslationDownloadFilename(
              buildContentSyncLocalePath(providerPath, locale),
              officeDownload.value,
            ),
            content: officeDownload.value.content,
          });
        }
        continue;
      }

      if (inferSupportedTranslationFileFormat(file.sourcePath) === "html") {
        const htmlDownload = await loadProjectHtmlTranslationDownload({
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourcePath: file.sourcePath,
          targetLocale: locale,
        });
        if (isErr(htmlDownload)) {
          logger.warn(
            { projectId: input.projectId, errorCode: htmlDownload.error.code },
            "content sync skipped HTML export",
          );
          continue;
        }
        if (htmlDownload.value && htmlDownload.value.translatedKeyCount > 0) {
          candidates.push({
            targetPath: buildContentSyncLocalePath(providerPath, locale),
            content: htmlDownload.value.content,
          });
        }
        continue;
      }

      const result = await loadProjectTranslationsAsPrefilledEntries({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: file.sourcePath,
        targetLocale: locale,
        readyTranslationsOnly: true,
      });
      const lottieTarget = buildContentSyncLottiePushTarget({
        providerPath,
        locale,
        translatedKeyCount: result.translatedKeyCount,
        prefilled: result.prefilled,
      });
      if (lottieTarget) {
        const lottieDownload = await loadProjectLottieTranslationDownload({
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourcePath: file.sourcePath,
          prefilled: result.prefilled,
        });
        if (isErr(lottieDownload) || !lottieDownload.value) {
          logger.warn(
            {
              projectId: input.projectId,
              errorCode: isErr(lottieDownload) ? lottieDownload.error.code : "not_lottie",
            },
            "content sync skipped Lottie export",
          );
          continue;
        }
        candidates.push({
          targetPath: lottieTarget.targetPath,
          content: lottieDownload.value.content,
        });
        continue;
      }

      const candidate = buildContentSyncPushCandidate({
        providerPath,
        locale,
        translatedKeyCount: result.translatedKeyCount,
        prefilled: result.prefilled,
      });
      if (!candidate) {
        continue;
      }

      const lottieDownload = await loadProjectLottieTranslationDownload({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: file.sourcePath,
        prefilled: result.prefilled,
      });
      if (isErr(lottieDownload)) {
        logger.warn(
          { projectId: input.projectId, errorCode: lottieDownload.error.code },
          "content sync skipped Lottie export",
        );
        continue;
      }
      candidates.push(
        lottieDownload.value ? { ...candidate, content: lottieDownload.value.content } : candidate,
      );
    }
  }

  if (candidates.length === 0) {
    return ok({ written: 0 });
  }

  const exportCandidates = candidates.map((candidate) => ({
    sourcePath: candidate.targetPath,
    targetPath: candidate.targetPath,
    locale: "",
    translationJobId: input.runId,
    outputFileId: input.runId,
    content: candidate.content,
  }));
  const targetPaths = candidates.map((candidate) => candidate.targetPath);
  const hasChanges = await hasDiffAgainstBase({
    sandboxId: input.sandboxId,
    baseSha: input.baseSha,
    paths: targetPaths,
    candidates: exportCandidates,
  });
  if (!hasChanges) {
    return ok({ written: 0 });
  }

  const pr = await commitPushAndCreatePullTranslationsPullRequest({
    sandboxId: input.sandboxId,
    installationId: input.installationId,
    repositoryFullName: input.repositoryFullName,
    automationJobId: input.runId,
    organizationSlug: null,
    githubRepositoryId: input.githubRepositoryId,
    baseBranch: input.baseBranch,
    baseSha: input.baseSha,
    branchName: buildPullTranslationsBranchName(input.pullRequestBranchKey ?? input.runId),
    paths: targetPaths,
    candidates: exportCandidates,
    linkedTranslationJobIds: [],
    reuseBranch: input.pullRequestBranchKey !== undefined,
  });

  return ok({
    // An open pull request that already has these files is left alone, so nothing was sent.
    written: pr.pushed ? candidates.length : 0,
    pullRequestUrl: pr.pullRequestUrl,
  });
}
