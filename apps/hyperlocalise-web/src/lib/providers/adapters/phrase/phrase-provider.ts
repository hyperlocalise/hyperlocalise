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
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  providerFileFormat,
  providerFilename,
  providerSourcePath,
} from "@/lib/providers/adapters/source-file-upload-shared";
import {
  TmsProvider,
  type TmsProviderContext,
  type TmsProviderFeature,
  type TmsProviderFeatureId,
  type TmsProviderProjectScope,
  type TmsProviderSourceFileUploadScope,
} from "@/lib/providers/contracts/tms-provider";
import type {
  ExternalTmsFileKeyMetadata,
  ExternalTmsSourceFileUpload,
} from "@/lib/providers/jobs/tms-provider-types";
import {
  type ContentEditorVisualContext,
  type ContentEditorVisualContextMarker,
  type ContentEditorVisualContextScreenshot,
} from "@/packages/strings/describing-strings/visual-context";

import {} from "@/lib/projects/content-editor/project-file-content-editor-pagination";
import { toProgressPercent } from "@/lib/projects/locale-progress/project-locale-progress";

import {
  createPhraseStringsApiClient,
  PhraseApiClient,
  PhraseApiError,
  type PhraseKey,
  type PhraseKeyScreenshot,
  type PhraseLocale,
  type PhraseTranslation,
} from "./phrase-api";
import {} from "./phrase-tms-api";

export {
  PHRASE_OAUTH_SCOPE_GUIDE,
  PHRASE_OAUTH_SCOPES,
  getPhraseOAuthScopeString,
  type PhraseOAuthScopeGuideEntry,
} from "@/lib/providers/adapters/phrase/phrase-oauth-scopes";

/**
 * Phrase TMS provider adapter.
 *
 * Talks to Phrase Strings (`PhraseApiClient`) for projects, keys, uploads and screenshots.
 * go-svc reads and writes jobs, their strings, translations and comments.
 *
 * Glossary import exposes TMS term bases for live search; TM import stores metadata only.
 * Automated comment push to Phrase is intentionally partial/not wired.
 */

const implemented = { state: "implemented" } as const satisfies TmsProviderFeature;
const unsupported = { state: "unsupported" } as const satisfies TmsProviderFeature;

const LOCALE_FETCH_CONCURRENCY = 15;
const FILE_LOCALE_FETCH_CONCURRENCY = 8;
const MAX_PHRASE_SCREENSHOTS_TO_SCAN = 50;
const MAX_PHRASE_SCREENSHOTS_PER_SEGMENT = 8;
const PHRASE_MARKER_FETCH_CONCURRENCY = 5;

/**
 * Phrase implementation of the shared TMS provider contract.
 *
 * Use the exported singleton {@link phraseTmsProvider} in production code.
 */
export class PhraseTmsProvider extends TmsProvider {
  readonly kind = "phrase" as const;
  readonly label = "Phrase";

  readonly auth = {
    workspaceCredential: true,
    userConnection: true,
    note: "Workspace credentials hold the integration; user-facing actions can use Phrase user connections.",
  };

  readonly resourceSupport = {
    providerCat: {
      file: true,
      key: true,
    },
  };

  readonly features = {
    "projects.read": implemented,
    "projects.write": unsupported,
    "locales.read": implemented,
    "locales.write": unsupported,
    "files.upload": implemented,
    "files.download": implemented,
    "keys.read": implemented,
    "keys.write": implemented,
    "jobs.create": implemented,
    "jobs.read": implemented,
    "tasks.create": implemented,
    "tasks.read": implemented,
    "comments.read": implemented,
    "comments.write": {
      state: "partial",
      note: "The action is visible, but automated provider comment push is not wired for Phrase.",
      disabledReason:
        "This provider connector does not support writing comments back to the TMS yet.",
    },
    "status_transitions.read": implemented,
    "status_transitions.write": implemented,
    "translation_memory.import": implemented,
    "translation_memory.export": implemented,
    "translation_memory.search": implemented,
    "translation_memory.write": unsupported,
    "glossary.import": implemented,
    "glossary.export": implemented,
    "glossary.search": unsupported,
    "review.pull": implemented,
    "webhooks.receive": implemented,
    "webhooks.configure": implemented,
    "write_back.source": unsupported,
    "write_back.translation": implemented,
    "cat.open": implemented,
    "cat.visual_context": implemented,
    "auth.user_scoped": implemented,
  } satisfies Record<TmsProviderFeatureId, TmsProviderFeature>;

  /** Builds a Phrase Strings API client from workspace credential region/base URL. */
  private createStringsClient(input: {
    credential: { baseUrl?: string | null; region?: string | null };
    secretMaterial: string;
    fetchFn?: typeof fetch;
  }) {
    const client = createPhraseStringsApiClient({
      token: input.secretMaterial,
      region: input.credential.region,
      baseUrl: input.credential.baseUrl,
    });

    if (input.fetchFn) {
      return new PhraseApiClient({
        token: input.secretMaterial,
        region: input.credential.region,
        baseUrl: client.resolvedBaseUrl,
        fetchFn: input.fetchFn,
      });
    }

    return client;
  }

  /** Lists Phrase Strings projects with locale metadata when available. */
  async fetchProjects(context: TmsProviderContext) {
    const client = this.createStringsClient(context);

    let projects;
    try {
      projects = await client.listProjects();
    } catch (error) {
      this.rethrowStringsAuthError(error);
      throw error;
    }

    return mapWithConcurrency(projects, LOCALE_FETCH_CONCURRENCY, async (project) => {
      try {
        const locales = await client.listLocales(project.id);
        const { sourceLocale, targetLocales } = this.partitionProjectLocales(locales);

        return {
          externalProjectId: project.id,
          name: project.name,
          sourceLocale,
          targetLocales,
          externalProjectUrl: this.buildPhraseProjectUrlFromProject(project),
          isActive: true,
          metadata: {
            slug: project.slug,
            mainFormat: project.mainFormat,
            accountId: project.account?.id ?? null,
            accountSlug: project.account?.slug ?? null,
            locales: locales.map((locale) => ({
              id: locale.id,
              name: locale.name,
              code: locale.code,
              default: locale.default,
            })),
          },
        };
      } catch (error) {
        if (error instanceof PhraseApiError && error.status === 401) {
          throw new Error("phrase_auth_invalid");
        }

        return {
          externalProjectId: project.id,
          name: project.name,
          sourceLocale: null,
          targetLocales: [],
          externalProjectUrl: this.buildPhraseProjectUrlFromProject(project),
          isActive: true,
          metadata: {
            slug: project.slug,
            mainFormat: project.mainFormat,
            accountId: project.account?.id ?? null,
            accountSlug: project.account?.slug ?? null,
            syncWarning: error instanceof Error ? error.message : "locale_fetch_failed",
          },
        };
      }
    });
  }

  /** Computes locale readiness percentages from Phrase locale statistics. */
  async loadProjectLocaleReadiness(input: {
    client: PhraseApiClient;
    projectId: string;
    languageId?: string;
  }) {
    if (!input.projectId.trim()) {
      return {};
    }

    let locales: PhraseLocale[];
    try {
      locales = await input.client.listLocales(input.projectId);
    } catch (error) {
      this.rethrowStringsAuthError(error);
    }

    const requestedLanguageId = input.languageId?.trim();
    const targetLocales = locales.filter((locale) => {
      if (requestedLanguageId) {
        return (
          locale.id === requestedLanguageId ||
          locale.code === requestedLanguageId ||
          locale.name === requestedLanguageId
        );
      }
      return !locale.default;
    });

    const localeDetails = await mapWithConcurrency(
      targetLocales,
      FILE_LOCALE_FETCH_CONCURRENCY,
      async (locale) => {
        if (locale.statistics) {
          return locale;
        }

        try {
          return await input.client.getLocale(input.projectId, locale.id);
        } catch (error) {
          if (error instanceof PhraseApiError && error.status === 401) {
            this.rethrowStringsAuthError(error);
          }
          return locale;
        }
      },
    );

    const localeReadiness: Record<string, unknown> = {};
    for (const locale of localeDetails) {
      const localeKey = locale.code?.trim() || locale.name.trim() || locale.id;
      if (!localeKey) {
        continue;
      }
      localeReadiness[localeKey] = this.mapLocaleStatisticsToReadiness(locale.statistics);
    }

    if (requestedLanguageId) {
      if (localeReadiness[requestedLanguageId]) {
        return localeReadiness[requestedLanguageId] as Record<string, unknown>;
      }

      const entries = Object.values(localeReadiness);
      if (entries.length === 1) {
        return entries[0] as Record<string, unknown>;
      }
    }

    return localeReadiness;
  }

  /** Maps Phrase locale statistics into Crowdin-compatible progress fields. */
  mapLocaleStatisticsToReadiness(statistics: PhraseLocale["statistics"]) {
    const phrases = {
      total: statistics?.keysTotalCount ?? 0,
      translated: Math.max(
        0,
        (statistics?.keysTotalCount ?? 0) - (statistics?.keysUntranslatedCount ?? 0),
      ),
      approved: Math.max(
        0,
        (statistics?.keysTotalCount ?? 0) -
          (statistics?.keysUntranslatedCount ?? 0) -
          (statistics?.translationsUnverifiedCount ?? 0),
      ),
    };
    const words = {
      total: statistics?.wordsTotalCount ?? 0,
      translated: Math.max(
        0,
        (statistics?.wordsTotalCount ?? 0) - (statistics?.missingWordsCount ?? 0),
      ),
      approved: Math.max(
        0,
        (statistics?.wordsTotalCount ?? 0) -
          (statistics?.missingWordsCount ?? 0) -
          (statistics?.unverifiedWordsCount ?? 0),
      ),
    };
    const percentCounts = words.total > 0 ? words : phrases;

    return {
      translationProgress: toProgressPercent(percentCounts.translated, percentCounts.total),
      approvalProgress: toProgressPercent(percentCounts.approved, percentCounts.total),
      words,
      phrases,
    };
  }

  /**
   * Discovers upload (file) and key resources across branch scopes.
   *
   * Locale readiness is computed from per-locale translation lists. Upload resources inherit
   * tags from their source upload and scope keys by tag overlap.
   */
  async fetchFileKeys(scope: TmsProviderProjectScope): Promise<ExternalTmsFileKeyMetadata[]> {
    const client = this.createStringsClient(scope);

    if (!scope.externalProjectId.trim()) {
      throw new Error("invalid_phrase_project_id");
    }

    let locales: PhraseLocale[];
    let branches: string[];
    try {
      [locales, branches] = await Promise.all([
        client.listLocales(scope.externalProjectId),
        client
          .listBranches(scope.externalProjectId)
          .then((items) => items.map((branch) => branch.name)),
      ]);
    } catch (error) {
      throw this.mapPhraseFetcherError(error);
    }

    const { sourceLocale, targetLocales, targetLocaleRefs, sourceLocaleRef } =
      this.partitionFileLocales(locales);
    const trimmedBranchFilter = scope.branch?.trim() ?? "";
    const branchScopes = trimmedBranchFilter
      ? [trimmedBranchFilter]
      : this.buildBranchScopes(branches);
    const projectMetadata = scope.project.providerMetadata;
    const mainFormat =
      typeof projectMetadata.mainFormat === "string" ? projectMetadata.mainFormat : null;
    const accountSlug =
      typeof projectMetadata.accountSlug === "string" ? projectMetadata.accountSlug : null;
    const projectSlug = typeof projectMetadata.slug === "string" ? projectMetadata.slug : null;

    const results: ExternalTmsFileKeyMetadata[] = [];

    for (const branch of branchScopes) {
      const listOptions = branch ? { branch } : {};

      let keys: PhraseKey[];
      let uploads: Awaited<ReturnType<typeof client.listUploads>>;
      try {
        [keys, uploads] = await Promise.all([
          client.listKeys(scope.externalProjectId, listOptions),
          client.listUploads(scope.externalProjectId, listOptions),
        ]);
      } catch (error) {
        throw this.mapPhraseFetcherError(error);
      }

      const translationsByKeyId = await this.loadFileTranslationsByKeyId({
        client,
        projectId: scope.externalProjectId,
        locales,
        branch,
      });

      for (const upload of uploads) {
        const sourcePath = buildPhraseUploadSourcePath(sourceLocale, upload.filename, branch);
        const uploadTags = this.mergeTags(upload.tags, upload.tag);
        const localeReadiness = this.buildUploadLocaleReadiness({
          keys,
          uploadsTags: uploadTags,
          targetLocaleRefs,
          translationsByKeyId,
        });

        results.push({
          externalResourceId: this.buildUploadExternalResourceId(upload.id, branch),
          resourceType: "file",
          sourcePath,
          displayName: upload.filename,
          format: upload.format ?? mainFormat,
          sourceLocale,
          targetLocales,
          revision: upload.updatedAt ?? upload.createdAt ?? null,
          externalUrl: upload.url ?? this.buildPhraseProjectUrl(accountSlug, projectSlug),
          syncState: upload.state === "success" ? "synced" : "pending",
          localeReadiness,
          providerPayload: {
            id: upload.id,
            name: upload.filename,
            branch,
            tags: uploadTags,
            tag: upload.tag,
            state: upload.state,
            format: upload.format,
            url: upload.url,
            localeDownload: sourceLocaleRef
              ? client.buildLocaleDownloadMetadata({
                  projectId: scope.externalProjectId,
                  locale: sourceLocaleRef,
                  fileFormat: upload.format ?? mainFormat,
                  branch,
                  tags: uploadTags,
                })
              : null,
          },
        });
      }

      for (const key of keys) {
        const localeReadiness = this.buildKeyLocaleReadiness({
          keyId: key.id,
          targetLocaleRefs,
          translationsByKeyId,
        });

        results.push({
          externalResourceId: buildPhraseKeyExternalResourceId(key.id, branch),
          resourceType: "key",
          sourcePath: buildPhraseKeySourcePath(key.name, branch),
          displayName: key.name,
          format: key.dataType ?? mainFormat,
          sourceLocale,
          targetLocales,
          revision: key.updatedAt ?? key.createdAt ?? null,
          externalUrl: this.buildPhraseProjectUrl(accountSlug, projectSlug),
          syncState: "synced",
          localeReadiness,
          providerPayload: {
            id: key.id,
            key: key.name,
            name: key.name,
            description: key.description,
            branch,
            tags: key.tags,
            customMetadata: key.customMetadata,
            nameHash: key.nameHash,
            plural: key.plural,
            useOrdinalRules: key.useOrdinalRules,
            dataType: key.dataType,
            createdAt: key.createdAt,
            updatedAt: key.updatedAt,
          },
        });
      }
    }

    return results;
  }

  /** Uploads a source file to Phrase Strings for the resolved source locale and branch. */
  async uploadSourceFile(
    scope: TmsProviderSourceFileUploadScope,
  ): Promise<
    Result<
      Awaited<ReturnType<TmsProvider["uploadSourceFile"]>> extends Result<infer Value, unknown>
        ? Value
        : never,
      Awaited<ReturnType<TmsProvider["uploadSourceFile"]>> extends Result<unknown, infer Error>
        ? Error
        : never
    >
  > {
    const client = this.createStringsClient(scope);
    const sourcePath = providerSourcePath(scope.file);
    const fileFormat = providerFileFormat(scope.file);
    if (!fileFormat) {
      return err({ code: "phrase_source_file_format_required" });
    }

    const locales = await client.listLocales(scope.externalProjectId, {
      branch: scope.file.branch,
    });
    const sourceLocale = this.resolvePhraseSourceLocale(
      scope.file,
      locales,
      scope.project.sourceLocale,
    );
    if (!sourceLocale) {
      return err({ code: "phrase_source_locale_not_found" });
    }

    const upload = await client.uploadSourceFile(scope.externalProjectId, {
      filename: providerFilename(scope.file),
      content: scope.file.content,
      contentType: scope.file.contentType,
      fileFormat,
      localeId: sourceLocale.id,
      branch: scope.file.branch,
    });

    return ok({
      sourcePath,
      externalResourceId: upload.id,
      revision: upload.updatedAt ?? upload.createdAt ?? null,
      providerPayload: {
        id: upload.id,
        filename: upload.filename,
        format: upload.format,
        state: upload.state,
        url: upload.url,
        sourceLocale: {
          id: sourceLocale.id,
          name: sourceLocale.name,
          code: sourceLocale.code,
        },
        branch: scope.file.branch?.trim() || null,
      },
    });
  }

  /**
   * Loads screenshot visual context for a Phrase key.
   *
   * Prefers key-scoped screenshots; falls back to scanning project screenshots and markers.
   */
  async loadCatVisualContext(input: {
    client: PhraseApiClient;
    externalProjectId: string;
    externalStringId: string;
  }): Promise<ContentEditorVisualContext> {
    const keyScreenshots = await this.loadPhraseKeyScreenshots(input);
    if (keyScreenshots) {
      const mapped = await mapWithConcurrency(
        keyScreenshots.filter((screenshot) => screenshot.screenshotUrl),
        PHRASE_MARKER_FETCH_CONCURRENCY,
        async (screenshot) => {
          if (screenshot.markers) {
            const keyMarkers = screenshot.markers.filter(
              (marker) => marker.keyId === input.externalStringId,
            );
            if (keyMarkers.length === 0) {
              return null;
            }

            return this.mapPhraseScreenshot(screenshot, keyMarkers);
          }

          const markers = await input.client.listScreenshotMarkers(
            input.externalProjectId,
            screenshot.id,
          );
          const keyMarkers = markers.filter((marker) => marker.keyId === input.externalStringId);
          if (keyMarkers.length === 0) {
            return null;
          }

          return this.mapPhraseScreenshot(screenshot, keyMarkers);
        },
      );

      return {
        screenshots: mapped
          .filter(
            (screenshot): screenshot is ContentEditorVisualContextScreenshot => screenshot != null,
          )
          .slice(0, MAX_PHRASE_SCREENSHOTS_PER_SEGMENT),
      };
    }

    const screenshots = await input.client.listScreenshots(input.externalProjectId, {
      maxItems: MAX_PHRASE_SCREENSHOTS_TO_SCAN,
    });
    const candidates = screenshots.filter(
      (screenshot) => screenshot.markersCount > 0 && screenshot.screenshotUrl,
    );

    const matched = await mapWithConcurrency(
      candidates,
      PHRASE_MARKER_FETCH_CONCURRENCY,
      async (screenshot) => {
        const markers = await input.client.listScreenshotMarkers(
          input.externalProjectId,
          screenshot.id,
        );
        const keyMarkers = markers.filter((marker) => marker.keyId === input.externalStringId);
        if (keyMarkers.length === 0) {
          return null;
        }

        return this.mapPhraseScreenshot(screenshot, keyMarkers);
      },
    );

    return {
      screenshots: matched
        .filter(
          (screenshot): screenshot is ContentEditorVisualContextScreenshot => screenshot != null,
        )
        .slice(0, MAX_PHRASE_SCREENSHOTS_PER_SEGMENT),
    };
  }

  private rethrowStringsAuthError(error: unknown): never {
    if (error instanceof PhraseApiError && error.status === 401) {
      throw new Error("phrase_auth_invalid");
    }

    throw error;
  }

  private mapPhraseFetcherError(error: unknown) {
    if (error instanceof PhraseApiError && error.status === 401) {
      return new Error("phrase_auth_invalid");
    }

    return error instanceof Error ? error : new Error("phrase_fetch_failed");
  }

  private partitionProjectLocales(locales: PhraseLocale[]) {
    const source = locales.find((locale) => locale.default);
    const sourceLocale = this.localeIdentifier(source);
    const targetLocales = locales
      .filter((locale) => !locale.default)
      .map((locale) => this.localeIdentifier(locale))
      .filter((locale): locale is string => Boolean(locale));

    return {
      sourceLocale,
      targetLocales,
    };
  }

  private partitionFileLocales(locales: PhraseLocale[]) {
    const source = locales.find((locale) => locale.default);
    const sourceLocaleRef = source ?? null;
    const sourceLocale = this.localeIdentifier(source);
    const targetLocaleRefs = locales.filter((locale) => !locale.default);
    const targetLocales = targetLocaleRefs
      .map((locale) => this.localeIdentifier(locale))
      .filter((locale): locale is string => Boolean(locale));

    return {
      sourceLocale,
      targetLocales,
      targetLocaleRefs,
      sourceLocaleRef,
    };
  }

  private localeIdentifier(locale: PhraseLocale | undefined) {
    if (!locale) return null;
    return locale.code?.trim() || locale.name.trim() || null;
  }

  private buildPhraseProjectUrlFromProject(project: {
    slug: string;
    account: { slug: string } | null;
  }) {
    if (!project.account?.slug) return null;
    return `https://app.phrase.com/accounts/${project.account.slug}/projects/${project.slug}`;
  }

  private buildPhraseProjectUrl(accountSlug: string | null, projectSlug: string | null) {
    if (!accountSlug || !projectSlug) {
      return null;
    }

    return `https://app.phrase.com/accounts/${accountSlug}/projects/${projectSlug}`;
  }

  private buildBranchScopes(branches: string[]) {
    const unique = new Set<string>();
    for (const branch of branches) {
      const trimmed = branch.trim();
      if (trimmed) {
        unique.add(trimmed);
      }
    }

    return [null, ...unique] as Array<string | null>;
  }

  private buildUploadExternalResourceId(uploadId: string, branch: string | null) {
    const trimmedBranch = branch?.trim();
    if (!trimmedBranch) {
      return uploadId;
    }

    return `${trimmedBranch}::${uploadId}`;
  }

  private mergeTags(tags: string[], tag: string | null) {
    const merged = new Set(tags);
    if (tag?.trim()) {
      merged.add(tag.trim());
    }

    return [...merged];
  }

  private async loadFileTranslationsByKeyId(input: {
    client: PhraseApiClient;
    projectId: string;
    locales: PhraseLocale[];
    branch: string | null;
  }) {
    const translationsByKeyId = new Map<string, Map<string, PhraseTranslation>>();
    const listOptions = input.branch ? { branch: input.branch } : {};
    const targetLocales = input.locales.filter((locale) => !locale.default);

    await mapWithConcurrency(targetLocales, FILE_LOCALE_FETCH_CONCURRENCY, async (locale) => {
      try {
        const translations = await input.client.listTranslations(
          input.projectId,
          locale.name,
          listOptions,
        );

        for (const translation of translations) {
          if (!translation.keyId) {
            continue;
          }

          const byLocale =
            translationsByKeyId.get(translation.keyId) ?? new Map<string, PhraseTranslation>();
          byLocale.set(locale.name, translation);
          translationsByKeyId.set(translation.keyId, byLocale);
        }
      } catch (error) {
        if (error instanceof PhraseApiError && error.status === 401) {
          throw new Error("phrase_auth_invalid");
        }
        throw error;
      }
    });

    return translationsByKeyId;
  }

  private buildKeyLocaleReadiness(input: {
    keyId: string;
    targetLocaleRefs: PhraseLocale[];
    translationsByKeyId: Map<string, Map<string, PhraseTranslation>>;
  }) {
    const localeReadiness: Record<string, string> = {};
    const translationsByLocale = input.translationsByKeyId.get(input.keyId);

    for (const locale of input.targetLocaleRefs) {
      const localeKey = this.localeIdentifier(locale) ?? locale.name;
      const translation = translationsByLocale?.get(locale.name);
      localeReadiness[localeKey] = mapPhraseTranslationReadiness({
        content: translation?.content,
        state: translation?.state,
        unverified: translation?.unverified,
        excluded: translation?.excluded,
      });
    }

    return localeReadiness;
  }

  private buildUploadLocaleReadiness(input: {
    keys: PhraseKey[];
    uploadsTags: string[];
    targetLocaleRefs: PhraseLocale[];
    translationsByKeyId: Map<string, Map<string, PhraseTranslation>>;
  }) {
    const scopedKeys =
      input.uploadsTags.length === 0
        ? input.keys
        : input.keys.filter((key) => key.tags.some((tag) => input.uploadsTags.includes(tag)));

    const localeReadiness: Record<string, string> = {};
    for (const locale of input.targetLocaleRefs) {
      const localeKey = this.localeIdentifier(locale) ?? locale.name;
      const statuses = scopedKeys.map((key) => {
        const translation = input.translationsByKeyId.get(key.id)?.get(locale.name);
        return mapPhraseTranslationReadiness({
          content: translation?.content,
          state: translation?.state,
          unverified: translation?.unverified,
          excluded: translation?.excluded,
        });
      });

      if (statuses.length === 0) {
        localeReadiness[localeKey] = "missing";
        continue;
      }

      const activeStatuses = statuses.filter((status) => status !== "excluded");

      if (activeStatuses.length === 0) {
        localeReadiness[localeKey] = "excluded";
        continue;
      }

      if (activeStatuses.every((status) => status === "ready")) {
        localeReadiness[localeKey] = "ready";
        continue;
      }

      if (activeStatuses.some((status) => status === "ready" || status === "unverified")) {
        localeReadiness[localeKey] = "unverified";
        continue;
      }

      localeReadiness[localeKey] = "missing";
    }

    return localeReadiness;
  }

  private resolvePhraseSourceLocale(
    file: ExternalTmsSourceFileUpload,
    locales: PhraseLocale[],
    projectSourceLocale: string | null,
  ) {
    const requested = file.sourceLocale?.trim() || projectSourceLocale?.trim() || "";
    if (requested) {
      const lower = requested.toLowerCase();
      const match = locales.find(
        (locale) =>
          locale.id.toLowerCase() === lower ||
          locale.name.toLowerCase() === lower ||
          locale.code?.toLowerCase() === lower,
      );
      if (match) {
        return match;
      }
    }

    return locales.find((locale) => locale.default) ?? null;
  }

  private async loadPhraseKeyScreenshots(input: {
    client: PhraseApiClient;
    externalProjectId: string;
    externalStringId: string;
  }): Promise<PhraseKeyScreenshot[] | null> {
    try {
      return await input.client.listKeyScreenshots(
        input.externalProjectId,
        input.externalStringId,
        {
          maxItems: MAX_PHRASE_SCREENSHOTS_PER_SEGMENT,
        },
      );
    } catch (error) {
      if (error instanceof PhraseApiError && error.status === 404) {
        return null;
      }

      throw error;
    }
  }

  private mapPhraseScreenshot(
    screenshot:
      | Awaited<ReturnType<PhraseApiClient["listScreenshots"]>>[number]
      | Awaited<ReturnType<PhraseApiClient["listKeyScreenshots"]>>[number],
    markers: Awaited<ReturnType<PhraseApiClient["listScreenshotMarkers"]>>,
  ): ContentEditorVisualContextScreenshot | null {
    const imageUrl = screenshot.screenshotUrl?.trim();
    if (!imageUrl) {
      return null;
    }

    const mappedMarkers = markers
      .map((marker): ContentEditorVisualContextMarker | null => {
        if (
          !Number.isFinite(marker.left) ||
          !Number.isFinite(marker.top) ||
          !Number.isFinite(marker.width) ||
          !Number.isFinite(marker.height) ||
          marker.width <= 0 ||
          marker.height <= 0
        ) {
          return null;
        }

        return {
          left: marker.left,
          top: marker.top,
          width: marker.width,
          height: marker.height,
        };
      })
      .filter((marker): marker is ContentEditorVisualContextMarker => marker != null);

    return {
      id: screenshot.id,
      name: screenshot.name,
      imageUrl,
      width: null,
      height: null,
      markers: mappedMarkers,
    };
  }
}

// --- Module-level helpers (exported for unit tests) ---

/** Pattern for Hyperlocalise-encoded Phrase external job ids: `{innerId}-task-{localeSuffix}`. */

/** Normalizes a TMS target language code into the locale suffix used in external job ids. */
export function normalizePhraseTaskLocaleSuffix(targetLang: string) {
  const normalized = targetLang.trim().toLowerCase();
  if (!normalized) {
    return "unknown";
  }

  return normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Builds the Hyperlocalise external job id for a Phrase TMS job part. */
export function buildPhraseExternalJobId(innerId: string, targetLang: string) {
  return `${innerId.trim()}-task-${normalizePhraseTaskLocaleSuffix(targetLang)}`;
}

/**
 * Resolves Phrase TMS project uid from provider metadata.
 *
 * Returns `null` when metadata indicates a Strings-only project link.
 */
export function resolvePhraseTmsProjectUid(
  project: { providerMetadata: Record<string, unknown> },
  externalProjectId: string,
): string | null {
  const metadata = project.providerMetadata ?? {};
  const tmsProjectUid =
    typeof metadata.tmsProjectUid === "string" ? metadata.tmsProjectUid.trim() : "";
  if (tmsProjectUid) {
    return tmsProjectUid;
  }

  const stringsProjectId =
    typeof metadata.stringsProjectId === "string" ? metadata.stringsProjectId.trim() : "";
  if (stringsProjectId) {
    return null;
  }

  const fallback = externalProjectId.trim();
  return fallback || null;
}

/** Readiness state derived from Phrase translation fields for sync and CAT UI. */
export type PhraseLocaleReadinessStatus = "ready" | "missing" | "unverified" | "excluded";

/** Maps Phrase translation state into Hyperlocalise locale readiness labels. */
export function mapPhraseTranslationReadiness(input: {
  content?: string | null;
  state?: string | null;
  unverified?: boolean;
  excluded?: boolean;
}): PhraseLocaleReadinessStatus {
  if (input.excluded) {
    return "excluded";
  }

  const content = input.content?.trim();
  if (!content) {
    return "missing";
  }

  if (input.unverified) {
    return "unverified";
  }

  const state = (input.state ?? "").trim().toLowerCase();
  if (state === "translated") {
    return "ready";
  }

  return "unverified";
}

/** Builds external resource id for a Phrase key, optionally prefixed with branch name. */
export function buildPhraseKeyExternalResourceId(keyId: string, branch: string | null) {
  const trimmedId = keyId.trim();
  const trimmedBranch = branch?.trim();
  if (!trimmedBranch) {
    return trimmedId;
  }

  return `${trimmedBranch}::${trimmedId}`;
}

/** Encodes a Phrase branch name for use as a single source-path segment. */
export function encodePhraseBranchPathSegment(branch: string) {
  return encodeURIComponent(branch.trim());
}

function buildPhraseBranchScopedPath(branch: string | null, relativePath: string) {
  const trimmedBranch = branch?.trim();
  if (!trimmedBranch) {
    return relativePath;
  }

  return `branches/${encodePhraseBranchPathSegment(trimmedBranch)}/${relativePath}`;
}

/** Canonical Hyperlocalise source path for a Phrase key resource. */
export function buildPhraseKeySourcePath(keyName: string, branch: string | null) {
  const trimmedName = keyName.trim();
  return buildPhraseBranchScopedPath(branch, `keys/${trimmedName}`);
}

/** Canonical Hyperlocalise source path for a Phrase upload (file) resource. */
export function buildPhraseUploadSourcePath(
  sourceLocale: string | null,
  filename: string,
  branch: string | null = null,
) {
  const trimmedFilename = filename.trim();
  const trimmedLocale = sourceLocale?.trim();
  const basePath = trimmedLocale
    ? `locales/${trimmedLocale}/${trimmedFilename}`
    : `uploads/${trimmedFilename}`;

  return buildPhraseBranchScopedPath(branch, basePath);
}

/** Normalizes Phrase TMS TM search hits into translation context snapshot matches. */

/** Typed error surfaced by live CAT operations when Phrase auth or input validation fails. */
export class PhraseLiveCatError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "PhraseLiveCatError";
  }
}

/** Shared Phrase TMS provider instance registered in the provider registry. */
export const phraseTmsProvider = new PhraseTmsProvider();
