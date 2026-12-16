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
import { and, eq, inArray, like, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import {
  findUnchangedRepositorySourceFile,
  storeRepositorySourceFile,
  type UploadRepositorySourceFileResult,
} from "@/lib/file-storage/upload-repository-source-files";
import { normalizeSourcePath } from "@/lib/file-storage/records";
import { resolveGitLabAccess } from "@/lib/gitlab/access";
import { getGitLabProject } from "@/lib/gitlab/client";
import { createGitLabContentSyncReader } from "@/lib/gitlab/content-sync-reader";
import { createGitLabContentSyncWriter } from "@/lib/gitlab/content-sync-writer";
import { buildPullTranslationsBranchName } from "@/lib/agents/github/github-repository-automation-pull-translations-branch";
import { isSafeRepositoryRelativePath } from "@/lib/i18n/safe-repository-path";
import { waitForSourceFileVersionIngest } from "@/lib/intercom/wait-for-source-file-ingest";
import { dispatchSourceBatchWhenSyncStored } from "@/lib/visual-workflows/dispatch/source-batch";
import { createLogger } from "@/lib/log";
import { serializeErrorForLog } from "@/lib/serialize-error-for-log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  hideKeysMissingFromSync,
  unhideKeysSyncHid,
} from "@/lib/projects/files/hide-keys-missing-from-sync";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import { settleUnchangedSourceFile } from "@/lib/projects/files/settle-unchanged-source-file";
import { SYNC_REPORT_KEY_LIMIT } from "@/lib/projects/files/source-file-sync-report";
import { tagSyncChanges } from "@/lib/sync/sync-changes";
import { inferSupportedSourceUploadFormat } from "@/lib/translation/file-formats";
import type { TranslationFileImportQueue } from "@/lib/workflow/types";
import { createTranslationFileImportQueue } from "@/workflows/adapters";

import {
  classifyContentSyncPath,
  compileContentSyncPathTemplate,
  isExactContentSyncLocale,
} from "./content-sync-locale-paths";
import { relativizeContentSyncPath, rewriteContentSyncSourcePath } from "./content-sync-paths";
import type {
  ContentSyncRepositoryReader,
  ContentSyncRepositoryWriter,
} from "./content-sync-provider";
import {
  deliverGitLabTranslations,
  type GitLabDeliverySourceFile,
  type GitLabDeliverySummary,
} from "./deliver-gitlab-translations";
import { GITLAB_CONTENT_SYNC_UPLOAD_SURFACE, type ContentSyncConfig } from "./content-sync-types";
import type { ContentSyncError, ContentSyncSummary } from "./execute-github-content-sync";
import {
  importExistingRepositoryTranslations,
  type ExistingTranslationFile,
  type ExistingTranslationsSummary,
} from "./import-existing-repository-translations";

const logger = createLogger("content-sync-gitlab");

/** Ingest parses in a sandbox, so a file can take a while; files are waited for together. */
const INGEST_WAIT_TIMEOUT_MS = 120_000;

/** Source files checked, read and stored at once; providers rate-limit a burst of reads. */
const SOURCE_FILE_CONCURRENCY = 6;

export type ContentSyncFileReport = {
  /** How many keys were hidden, when more than `missingKeys` lists. */
  missingKeyCount?: number;
  path: string;
  /** Keys whose clash still stands after this run: both sides changed, the project's text kept. */
  clashes: string[];
  /** Keys this run hid because the repository no longer has them. */
  missingKeys: string[];
};

/** The GitHub summary's shape, plus what a GitLab pull hid, left aside or couldn't settle. */
export type GitLabContentSyncSummary = ContentSyncSummary & {
  pushed: ContentSyncSummary["pushed"] &
    Partial<
      Pick<
        GitLabDeliverySummary,
        "heldBack" | "listsHeldBack" | "unsupported" | "unreadable" | "conflicts" | "error"
      >
    >;
  pulled: ContentSyncSummary["pulled"] & {
    /** Files under the provider folder that the path template or the locales didn't match. */
    unmatched: number;
    /** Translation files seen in the repository; delivery owns them. */
    translationFiles: number;
    /** With the sync's "import existing translations" on: what became of those files. */
    existingTranslations?: ExistingTranslationsSummary;
    commitSha: string;
    /** Per file, the keys that clashed and the keys the repository no longer has. */
    files: ContentSyncFileReport[];
  };
};

/** A Bitbucket pull reports the same as a GitLab one. */
export type RepositoryContentSyncSummary = GitLabContentSyncSummary;

export type RepositoryContentSyncInput = {
  organizationId: string;
  projectId: string;
  automationId: string;
  runId: string;
  syncConfig: ContentSyncConfig;
  /** One merge request branch per sync when given; else per automation. */
  pullRequestBranchKey?: string;
  /** Tests inject a reader (and a writer, or no delivery); the app uses the workspace's connection. */
  reader?: ContentSyncRepositoryReader;
  writer?: ContentSyncRepositoryWriter;
  /** Tests inject the queue existing translation files are imported through. */
  importQueue?: TranslationFileImportQueue;
};

/** The repository's reader and writer, through the connection the sync names. */
export type ResolvedContentSyncRepository = {
  reader: ContentSyncRepositoryReader;
  /** Left out when the connection may read but not write: the sync then pulls only. */
  writer?: ContentSyncRepositoryWriter;
};

export async function executeGitLabContentSync(
  input: RepositoryContentSyncInput,
): Promise<Result<GitLabContentSyncSummary, ContentSyncError>> {
  return executeRepositoryContentSync({
    ...input,
    providerName: "GitLab",
    uploadSurface: GITLAB_CONTENT_SYNC_UPLOAD_SURFACE,
    resolveRepository: () => resolveGitLabRepository(input),
  });
}

async function resolveGitLabRepository(
  input: RepositoryContentSyncInput,
): Promise<Result<ResolvedContentSyncRepository, ContentSyncError>> {
  const access = await resolveGitLabAccess({
    localOrganizationId: input.organizationId,
    connectionId: input.syncConfig.gitlabConnectionId,
  });
  if (isErr(access)) {
    return err({
      code: "content_sync_connection_required",
      message:
        access.error.code === "gitlab_connection_decrypt_failed"
          ? "The sync's saved GitLab token can't be read. Save the connection again in Integrations."
          : access.error.code === "gitlab_connection_removed"
            ? "The GitLab connection this sync uses was removed in Integrations. Choose another connection in the project's Sync settings."
            : "Connect GitLab in Integrations before syncing.",
    });
  }
  // The saved path is looked up on the workspace's current server; the id proves it's still
  // the project that was chosen, not another one at the same path on a replaced server.
  const gitlabProject = await getGitLabProject({
    ...access.value,
    pathWithNamespace: input.syncConfig.resourceKey,
  });
  if (isErr(gitlabProject)) {
    return err({
      code: "content_sync_connection_required",
      message:
        gitlabProject.error.code === "gitlab_not_found"
          ? "The workspace's GitLab token can't see this repository. Check the connection in Integrations."
          : gitlabProject.error.code === "gitlab_unauthorized"
            ? "The workspace's GitLab token was refused. Check the connection in Integrations."
            : "GitLab couldn't be reached. Check the connection in Integrations.",
    });
  }
  if (String(gitlabProject.value.id) !== input.syncConfig.connectionId) {
    return err({
      code: "content_sync_connection_required",
      message:
        "The repository at this path is not the one chosen for this sync. Choose the repository again.",
    });
  }
  return ok({
    reader: createGitLabContentSyncReader({
      access: access.value,
      pathWithNamespace: input.syncConfig.resourceKey,
    }),
    writer: createGitLabContentSyncWriter({
      access: access.value,
      pathWithNamespace: input.syncConfig.resourceKey,
    }),
  });
}

/**
 * Pulls a git repository's language files into the project over the provider's REST API, then
 * delivers approved translations as one review. Provider-neutral: GitHub, GitLab and Bitbucket differ
 * only in how the repository is reached (`resolveRepository`) and the upload surface they store.
 */
export async function executeRepositoryContentSync(
  input: RepositoryContentSyncInput & {
    /** For messages people read: `GitLab`, `Bitbucket`. */
    providerName: string;
    uploadSurface: string;
    resolveRepository: () => Promise<Result<ResolvedContentSyncRepository, ContentSyncError>>;
  },
): Promise<Result<RepositoryContentSyncSummary, ContentSyncError>> {
  const pathTemplate = input.syncConfig.pathTemplate?.trim() ?? "";
  if (!pathTemplate) {
    return err({
      code: "content_sync_path_template_required",
      message: `${input.providerName} sync needs a path template that says where each language's files are.`,
    });
  }

  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
      sourceTextEditable: schema.projects.sourceTextEditable,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  if (!project) {
    return err({ code: "project_not_found", message: "Choose a project in this organization." });
  }
  const sourceLocale = project.sourceLocale?.trim();
  if (!sourceLocale) {
    return err({
      code: "content_sync_source_locale_required",
      message: "Set the project's source language before syncing.",
    });
  }

  let reader = input.reader;
  let writer = input.writer;
  if (!reader) {
    const resolved = await input.resolveRepository();
    if (isErr(resolved)) {
      return err(resolved.error);
    }
    reader = resolved.value.reader;
    writer ??= resolved.value.writer;
  }

  const head = await reader.resolveBranchHead({ branch: input.syncConfig.branch });
  if (isErr(head)) {
    return err(head.error);
  }
  const listing = await reader.listFiles({
    commitSha: head.value.commitSha,
    folder: input.syncConfig.providerFolder,
  });
  if (isErr(listing)) {
    return err(listing.error);
  }
  if (listing.value.length === 0 && input.syncConfig.providerFolder.length > 0) {
    return err({
      code: "content_sync_folder_invalid",
      message: "The provider folder was not found in this repository.",
    });
  }

  const template = compileContentSyncPathTemplate(pathTemplate);
  const targetLocales = Array.isArray(project.targetLocales) ? project.targetLocales : [];
  const sourceFiles: { repositoryPath: string; relativePath: string; projectPath: string }[] = [];
  // The code each target locale's existing file uses, so delivery writes to the same name.
  const localeCodes = new Map<string, string>();
  let translationFiles = 0;
  const translationPaths: { repositoryPath: string; relativePath: string; locale: string }[] = [];
  let unmatched = 0;
  for (const file of listing.value) {
    const relativePath = relativizeContentSyncPath(input.syncConfig.providerFolder, file.path);
    if (relativePath === null || !isSafeRepositoryRelativePath(file.path)) {
      unmatched += 1;
      continue;
    }
    const classified = classifyContentSyncPath({
      relativePath,
      template,
      sourceLocale,
      targetLocales,
    });
    if (classified.kind === "translation") {
      translationFiles += 1;
      rememberLocaleCode(localeCodes, classified.locale, template.match(relativePath));
      translationPaths.push({ repositoryPath: file.path, relativePath, locale: classified.locale });
      continue;
    }
    if (classified.kind === "unmatched" || !inferSupportedSourceUploadFormat(file.path)) {
      unmatched += 1;
      continue;
    }
    const projectPath = rewriteContentSyncSourcePath({
      sandboxPath: file.path,
      providerFolder: input.syncConfig.providerFolder,
      projectFolder: input.syncConfig.projectFolder,
    });
    if (!projectPath) {
      unmatched += 1;
      continue;
    }
    rememberLocaleCode(localeCodes, sourceLocale, template.match(relativePath));
    sourceFiles.push({
      repositoryPath: file.path,
      relativePath,
      projectPath: normalizeSourcePath(projectPath),
    });
  }

  // Two files that differ only by their code (`en.json` and `en-US.json` on an `en` project)
  // can't both be the source: the exact code wins; with no exact one, neither is imported.
  const skeletons = new Map<string, typeof sourceFiles>();
  // A file left out for its code is still in the repository, so its keys are never hidden.
  const duplicatePaths: string[] = [];
  for (const file of sourceFiles) {
    const skeleton = template.rewriteLocale(file.relativePath, "*") ?? file.relativePath;
    skeletons.set(skeleton, [...(skeletons.get(skeleton) ?? []), file]);
  }
  for (const [, group] of skeletons) {
    if (group.length < 2) {
      continue;
    }
    const exact = group.filter((file) =>
      isExactContentSyncLocale(template.match(file.relativePath) ?? "", sourceLocale),
    );
    for (const file of group) {
      if (!exact.includes(file)) {
        sourceFiles.splice(sourceFiles.indexOf(file), 1);
        duplicatePaths.push(file.projectPath);
        unmatched += 1;
      }
    }
  }

  if (sourceFiles.length === 0) {
    return err({
      code: "content_sync_no_source_files",
      message: `No file under ${input.syncConfig.providerFolder} matches ${pathTemplate} for the source language ${sourceLocale}. Check the language file paths and codes.`,
    });
  }

  const pulled = { uploaded: 0, skipped: 0, failed: 0 };
  const failedPaths: string[] = [];
  const versions: SyncedVersion[] = [];
  const deliverable: GitLabDeliverySourceFile[] = [];
  // Whether delivery runs and so needs every source file's bytes.
  const delivering = Boolean(writer);
  const pullStartedAt = Date.now();
  let providerReads = 0;
  const contentIds = new Map(listing.value.map((file) => [file.path, file.contentId]));
  // A file whose bytes the listing names (git's blob id) as the ones last stored isn't read
  // again from the provider: its stored copy stands in. The rest are read a few at once, all at
  // the run's commit, and come back in listing order.
  const pulledFiles = await mapWithConcurrency(
    sourceFiles,
    SOURCE_FILE_CONCURRENCY,
    async (
      file,
    ): Promise<
      | { file: typeof file; error: string }
      | { file: typeof file; content: Buffer | null; stored: UploadRepositorySourceFileResult }
    > => {
      const contentId = contentIds.get(file.repositoryPath) ?? null;
      if (contentId) {
        const unchanged = await findUnchangedRepositorySourceFile({
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourcePath: file.projectPath,
          contentId,
          uploadSurface: input.uploadSurface,
          withContent: delivering,
        });
        if (unchanged) {
          return { file, content: unchanged.content, stored: unchanged.result };
        }
      }
      providerReads += 1;
      const content = await reader.readFile({
        commitSha: head.value.commitSha,
        path: file.repositoryPath,
      });
      if (isErr(content)) {
        logger.warn(
          { projectId: input.projectId, code: content.error.code },
          "content sync could not read a source file",
        );
        return { file, error: "could not be read" };
      }
      const stored = await storeRepositorySourceFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: file.projectPath,
        content: content.value,
        contentId,
        commitSha: head.value.commitSha,
        workflowRunId: input.runId,
        uploadSurface: input.uploadSurface,
        skipUnchanged: "content",
      });
      return { file, content: content.value, stored };
    },
  );
  for (const pulledFile of pulledFiles) {
    const file = pulledFile.file;
    if ("error" in pulledFile) {
      pulled.failed += 1;
      failedPaths.push(`${file.repositoryPath} (${pulledFile.error})`);
      continue;
    }
    const stored = pulledFile.stored;
    if (pulledFile.content) {
      deliverable.push({
        relativePath: file.relativePath,
        projectPath: file.projectPath,
        content: pulledFile.content,
      });
    }
    if (stored.outcome === "uploaded") {
      pulled.uploaded += 1;
      versions.push({ path: stored.path, sourceFileVersionId: stored.sourceFileVersionId });
    } else if (stored.outcome === "failed") {
      pulled.failed += 1;
      failedPaths.push(`${file.repositoryPath} (could not be stored)`);
    } else {
      pulled.skipped += 1;
      // Unchanged since the last run, but that run's ingest may have stalled, and an earlier run
      // may have hidden the file's keys while the repository didn't have it.
      if (stored.sourceFileVersionId && stored.storedFileId) {
        versions.push({
          path: stored.path,
          sourceFileVersionId: stored.sourceFileVersionId,
          unchanged: { storedFileId: stored.storedFileId },
        });
      }
    }
  }
  const pullMetrics = {
    sourceFiles: sourceFiles.length,
    providerReads,
    readsSkipped: sourceFiles.length - providerReads,
    pullMs: Date.now() - pullStartedAt,
  };

  if (pulled.failed > 0) {
    return err({
      code: "content_sync_pull_failed",
      message: `These files could not be imported: ${failedPaths.join(", ")}.`,
    });
  }

  // Delivery reads the keys ingest wrote, so the run isn't done until every file is parsed.
  const outcomes = await Promise.all(
    versions.map(async (version) => ({
      version,
      outcome: await waitForIngest(
        { organizationId: input.organizationId, projectId: input.projectId },
        version,
      ),
    })),
  );
  // Every file this run stored has been read or has failed, so the workflows that run once per
  // sync start here, with the files that were read.
  await dispatchSourceBatchWhenSyncStored({
    organizationId: input.organizationId,
    projectId: input.projectId,
    runId: input.runId,
    waitTimeoutMs: 0,
  });

  const unfinished = outcomes.find(
    ({ outcome }) => outcome !== "ingested" && outcome !== "skipped",
  );
  if (unfinished) {
    const messages = {
      timeout: `Importing ${unfinished.version.path} is taking too long. Check the file in Files and run the sync again.`,
      failed: `Importing ${unfinished.version.path} failed. Check the file in Files.`,
      not_queued: `Importing ${unfinished.version.path} could not be queued. Run the sync again.`,
    };
    return err({
      code: "content_sync_pull_failed",
      message: messages[unfinished.outcome as keyof typeof messages],
    });
  }

  // An unchanged file isn't imported again, but its clashes and edits are settled against the
  // text already known. A file whose ingest this run queued again was just through the rule.
  const settled = new Map<string, string[]>();
  for (const version of versions) {
    if (!version.unchanged || version.requeued) {
      continue;
    }
    const clashes = await settleUnchangedSourceFile({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: version.path,
    });
    settled.set(
      version.sourceFileVersionId,
      clashes.map((clash) => clash.key),
    );
  }

  // Language files the repository already has come in once, before anything is translated
  // here, so onboarding doesn't translate again what the repository has.
  let existingTranslations: ExistingTranslationsSummary | undefined;
  if (input.syncConfig.importExistingTranslations) {
    existingTranslations = await importExistingRepositoryTranslations({
      organizationId: input.organizationId,
      projectId: input.projectId,
      reader,
      commitSha: head.value.commitSha,
      files: matchTranslationsToSources({
        translations: translationPaths,
        sourceFiles,
        template,
        sourceCode: localeCodes.get(sourceLocale) ?? sourceLocale,
      }),
      status: input.syncConfig.existingTranslationStatus ?? "needs_review",
      uploadSurface: input.uploadSurface,
      importQueue: input.importQueue ?? createTranslationFileImportQueue(),
    });
  }

  // A file imported by this run has a fresh report; an unchanged file's hidden keys count only if
  // no run has shown them yet (its run may have failed on another file after this one was
  // ingested), while its clashes stand on every run until settled.
  const reports = await loadSyncReports(versions, settled);
  const files = [
    ...reports.map(({ versionId: _versionId, ...report }) => report),
    ...(await hideFilesMissingFromRepository({
      uploadSurface: input.uploadSurface,
      organizationId: input.organizationId,
      projectId: input.projectId,
      syncConfig: input.syncConfig,
      template,
      sourceLocale,
      targetLocales,
      presentPaths: [...sourceFiles.map((file) => file.projectPath), ...duplicatePaths],
    })),
  ];

  logger.info(
    {
      automationId: input.automationId,
      provider: input.syncConfig.provider,
      pulled,
      ...pullMetrics,
      unmatched,
      translationFiles,
      clashes: files.reduce((count, file) => count + file.clashes.length, 0),
      missingKeys: files.reduce((count, file) => count + file.missingKeys.length, 0),
    },
    "repository content sync pulled",
  );

  let pushed: GitLabContentSyncSummary["pushed"] = { written: 0 };
  if (writer) {
    // A refused write is reported on the run, not thrown: the pull above has landed.
    pushed = await deliverGitLabTranslations({
      organizationId: input.organizationId,
      projectId: input.projectId,
      runId: input.runId,
      syncConfig: input.syncConfig,
      reader,
      writer,
      head: head.value,
      template,
      targetLocales,
      localeCodes,
      repositoryPaths: new Set(listing.value.map((file) => file.path)),
      sourceFiles: deliverable,
      sourceLocale,
      sourceTextEditable: project.sourceTextEditable,
      branchName: buildPullTranslationsBranchName(
        input.pullRequestBranchKey ?? `workflow-${input.automationId}`,
      ),
    }).catch((error: unknown) => {
      logger.error(
        { projectId: input.projectId, err: serializeErrorForLog(error) },
        "repository content sync delivery failed",
      );
      return {
        written: 0,
        heldBack: 0,
        listsHeldBack: 0,
        unsupported: 0,
        unreadable: 0,
        conflicts: 0,
        error: {
          code: "content_sync_push_failed",
          message: "Sending the translations stopped unexpectedly. Run the sync again.",
        },
      };
    });
  }

  // Marked last, so a run that dies before its record is written shows the report next time.
  await markSyncReportsShown(
    reports.map((report) => report.versionId),
    input.runId,
  );

  return ok({
    pulled: {
      ...pulled,
      unmatched,
      translationFiles,
      ...(existingTranslations ? { existingTranslations } : {}),
      commitSha: head.value.commitSha,
      files,
    },
    pushed,
  });
}

/** Each language file whose source file this run imported, by the source's project path. */
function matchTranslationsToSources(input: {
  translations: { repositoryPath: string; relativePath: string; locale: string }[];
  sourceFiles: { relativePath: string; projectPath: string }[];
  template: ReturnType<typeof compileContentSyncPathTemplate>;
  sourceCode: string;
}): ExistingTranslationFile[] {
  const sources = new Map(input.sourceFiles.map((file) => [file.relativePath, file.projectPath]));
  const files: ExistingTranslationFile[] = [];
  for (const translation of input.translations) {
    const sourceRelative = input.template.rewriteLocale(translation.relativePath, input.sourceCode);
    const sourcePath = sourceRelative === null ? undefined : sources.get(sourceRelative);
    if (sourcePath) {
      files.push({
        repositoryPath: translation.repositoryPath,
        sourcePath,
        locale: translation.locale,
      });
    }
  }
  return files;
}

/** Remembers which run showed a report, so an unchanged file's report isn't repeated. */
async function markSyncReportsShown(versionIds: string[], runId: string): Promise<void> {
  if (versionIds.length === 0) {
    return;
  }
  await db
    .update(schema.repositorySourceFileVersions)
    .set({
      syncReport: sql`coalesce(${schema.repositorySourceFileVersions.syncReport}, '{}'::jsonb) || ${JSON.stringify({ reportedRunId: runId })}::jsonb`,
    })
    .where(inArray(schema.repositorySourceFileVersions.id, versionIds));
}

/** The code a locale's files use; an exact code (`fr-FR`) beats a bare language (`fr`). */
function rememberLocaleCode(codes: Map<string, string>, locale: string, code: string | null) {
  if (!code) {
    return;
  }
  const current = codes.get(locale);
  if (
    !current ||
    (!isExactContentSyncLocale(current, locale) && isExactContentSyncLocale(code, locale))
  ) {
    codes.set(locale, code);
  }
}

type SyncedVersion = {
  path: string;
  sourceFileVersionId: string;
  /** Set for a file this run didn't store again. */
  unchanged?: { storedFileId: string };
  /** Set when this run queued the file's ingest again, so its report is this run's. */
  requeued?: boolean;
};

type IngestOutcome = "ingested" | "skipped" | "failed" | "timeout" | "not_queued";

/** How long a re-queued ingest may take to be picked up before the run gives up on it. */
const INGEST_PICKUP_TIMEOUT_MS = 30_000;
const INGEST_PICKUP_POLL_MS = 500;

/**
 * Waits for the version's ingest. For a file stored by an earlier run, an ingest that never
 * ran or failed is queued again first, and keys an earlier run hid while the repository didn't
 * have the file are shown again, since no ingest will do it.
 */
async function waitForIngest(
  scope: { organizationId: string; projectId: string },
  version: SyncedVersion,
): Promise<IngestOutcome> {
  if (!version.unchanged) {
    return waitForSourceFileVersionIngest({
      organizationId: scope.organizationId,
      sourceFileVersionId: version.sourceFileVersionId,
      timeoutMs: INGEST_WAIT_TIMEOUT_MS,
    });
  }
  const [row] = await db
    .select({
      ingestState: schema.repositorySourceFileVersions.ingestState,
      ingestWorkflowRunId: schema.repositorySourceFileVersions.ingestWorkflowRunId,
      repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
    })
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.id, version.sourceFileVersionId))
    .limit(1);
  if (!row) {
    return "failed";
  }
  if (row.ingestState === "pending" || row.ingestState === "failed") {
    try {
      await enqueueSourceFileIngestAfterUpload({
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        storedFileId: version.unchanged.storedFileId,
        sourceFileVersionId: version.sourceFileVersionId,
        sourcePath: version.path,
      });
    } catch (error) {
      logger.warn(
        { sourceFileVersionId: version.sourceFileVersionId, err: error },
        "content sync could not queue an ingest again",
      );
      return "not_queued";
    }
    version.requeued = true;
    // Until an ingest run claims the version it still reads as failed, which the waiter would
    // take as the answer. A claim changes the run id (a fast failure keeps the new one), and
    // another run's claim counts just as well.
    const pickupDeadline = Date.now() + INGEST_PICKUP_TIMEOUT_MS;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, INGEST_PICKUP_POLL_MS));
      const [latest] = await db
        .select({
          ingestState: schema.repositorySourceFileVersions.ingestState,
          ingestWorkflowRunId: schema.repositorySourceFileVersions.ingestWorkflowRunId,
        })
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.id, version.sourceFileVersionId))
        .limit(1);
      if (
        !latest ||
        latest.ingestWorkflowRunId !== row.ingestWorkflowRunId ||
        (latest.ingestState !== "pending" && latest.ingestState !== "failed")
      ) {
        break;
      }
      if (Date.now() > pickupDeadline) {
        return "timeout";
      }
    }
  }
  const outcome = await waitForSourceFileVersionIngest({
    organizationId: scope.organizationId,
    sourceFileVersionId: version.sourceFileVersionId,
    timeoutMs: INGEST_WAIT_TIMEOUT_MS,
  });
  if (outcome === "ingested") {
    await db.transaction(async (tx) => {
      await tagSyncChanges(tx, { actor: { actorKind: "system" } });
      await unhideKeysSyncHid(tx, {
        repositorySourceFileId: row.repositorySourceFileId,
        sourceFileVersionId: version.sourceFileVersionId,
      });
    });
  }
  return outcome;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * A file the repository dropped is a file of missing keys: they are hidden the same way, and
 * shown again when the file returns. Only files this sync would import are considered, so
 * another sync's files under the same project folder are left alone.
 */
async function hideFilesMissingFromRepository(input: {
  uploadSurface: string;
  organizationId: string;
  projectId: string;
  syncConfig: ContentSyncConfig;
  template: ReturnType<typeof compileContentSyncPathTemplate>;
  sourceLocale: string;
  targetLocales: string[];
  presentPaths: string[];
}): Promise<ContentSyncFileReport[]> {
  const present = new Set(input.presentPaths);
  const synced = await db
    .select({
      id: schema.repositorySourceFiles.id,
      sourcePath: schema.repositorySourceFiles.sourcePath,
    })
    .from(schema.repositorySourceFiles)
    .innerJoin(
      schema.repositorySourceFileVersions,
      eq(
        schema.repositorySourceFileVersions.id,
        schema.repositorySourceFiles.reconciledSourceFileVersionId,
      ),
    )
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        like(
          schema.repositorySourceFiles.sourcePath,
          `${escapeLikePattern(input.syncConfig.projectFolder)}/%`,
        ),
        eq(schema.repositorySourceFiles.branchName, DEFAULT_PROJECT_BRANCH_NAME),
        eq(schema.repositorySourceFileVersions.uploadSurface, input.uploadSurface),
      ),
    );
  const reports: ContentSyncFileReport[] = [];
  for (const file of synced) {
    if (present.has(file.sourcePath)) {
      continue;
    }
    const relativePath = relativizeContentSyncPath(input.syncConfig.projectFolder, file.sourcePath);
    const classified =
      relativePath === null
        ? null
        : classifyContentSyncPath({
            relativePath,
            template: input.template,
            sourceLocale: input.sourceLocale,
            targetLocales: input.targetLocales,
          });
    if (classified?.kind !== "source") {
      continue;
    }
    const missingKeys = await db.transaction(async (tx) => {
      await tagSyncChanges(tx, { actor: { actorKind: "system" } });
      return hideKeysMissingFromSync(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: file.id,
      });
    });
    if (missingKeys.length > 0) {
      reports.push({
        path: file.sourcePath,
        clashes: [],
        missingKeys: missingKeys.slice(0, SYNC_REPORT_KEY_LIMIT),
        ...(missingKeys.length > SYNC_REPORT_KEY_LIMIT
          ? { missingKeyCount: missingKeys.length }
          : {}),
      });
    }
  }
  return reports;
}

async function loadSyncReports(
  versions: SyncedVersion[],
  /** Clashes still standing on each unchanged file, by version. */
  settled: Map<string, string[]>,
): Promise<(ContentSyncFileReport & { versionId: string })[]> {
  if (versions.length === 0) {
    return [];
  }
  const rows = await db
    .select({
      id: schema.repositorySourceFileVersions.id,
      syncReport: schema.repositorySourceFileVersions.syncReport,
    })
    .from(schema.repositorySourceFileVersions)
    .where(
      inArray(
        schema.repositorySourceFileVersions.id,
        versions.map((version) => version.sourceFileVersionId),
      ),
    );
  const reportById = new Map(rows.map((row) => [row.id, row.syncReport]));
  return versions
    .map((version) => {
      const report = reportById.get(version.sourceFileVersionId);
      const clashes =
        settled.get(version.sourceFileVersionId) ??
        (report?.clashes ?? []).map((clash) => clash.key);
      const missing =
        report && !(version.unchanged && !version.requeued && report.reportedRunId) ? report : null;
      if (clashes.length === 0 && !missing?.missingKeys?.length) {
        return null;
      }
      return {
        versionId: version.sourceFileVersionId,
        path: version.path,
        clashes,
        missingKeys: missing?.missingKeys ?? [],
        ...(missing?.missingKeyCount ? { missingKeyCount: missing.missingKeyCount } : {}),
      };
    })
    .filter((report) => report !== null);
}
