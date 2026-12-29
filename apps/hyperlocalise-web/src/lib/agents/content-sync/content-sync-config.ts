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
import { hasSafeContentSyncTemplateWildcards } from "./content-sync-locale-paths";
import { buildContentSyncFingerprint } from "./content-sync-paths";
import {
  buildDefaultContentSyncTriggerMode,
  CONTENT_SYNC_LOCALE_PLACEHOLDER,
  contentSyncNeedsPathTemplate,
  contentSyncNeedsProviderFolder,
  isServiceSyncProvider,
  RUNNABLE_CONTENT_SYNC_PROVIDERS,
  SERVICE_SYNC_SETUP,
  type ContentSyncConfig,
  type ContentSyncProvider,
} from "./content-sync-types";
import { isSafeContentSyncFolder, normalizeContentSyncFolder } from "./content-sync-paths";
import type {
  WorkspaceAutomationConfigValidationError,
  WorkspaceAutomationRepositoryTarget,
  WorkspaceAutomationTriggerConfig,
} from "@/lib/agents/workspace-automation-types";
import { err, ok, type Result } from "@/lib/primitives/result/results";

export function normalizeStoredContentSyncConfig(config: ContentSyncConfig): ContentSyncConfig {
  const {
    branch: rawBranch,
    pathTemplate: rawPathTemplate,
    commitMessage: rawCommitMessage,
    ...rest
  } = config;
  const branch = rawBranch?.trim();
  const pathTemplate = rawPathTemplate ? normalizeContentSyncFolder(rawPathTemplate) : "";
  const commitMessage = rawCommitMessage?.trim();
  return {
    ...rest,
    providerFolder: normalizeContentSyncFolder(config.providerFolder),
    projectFolder: normalizeContentSyncFolder(config.projectFolder),
    resourceKey: config.resourceKey.trim(),
    connectionId: config.connectionId.trim(),
    ...(branch ? { branch } : {}),
    ...(pathTemplate ? { pathTemplate } : {}),
    ...(commitMessage ? { commitMessage } : {}),
  };
}

export function contentSyncFingerprintFromConfig(config: ContentSyncConfig): string {
  const normalized = normalizeStoredContentSyncConfig(config);
  return buildContentSyncFingerprint({
    provider: normalized.provider,
    resourceKey: normalized.resourceKey,
    providerFolder: normalized.providerFolder,
  });
}

export function resolveContentSyncTriggerConfig(
  config: ContentSyncConfig,
): WorkspaceAutomationTriggerConfig {
  const mode = buildDefaultContentSyncTriggerMode(config.provider);
  if (mode === "github") {
    // Only pushes to the branch the sync reads start it; with none set, the dispatcher keeps
    // to the repository's default branch.
    const branch = config.branch?.trim();
    return {
      mode: "github",
      branches: branch ? [branch] : ["**"],
      events: ["push"],
    };
  }
  if (mode === "contentful") {
    return { mode: "contentful" };
  }
  return { mode: "manual" };
}

export function resolveContentSyncRepositoryTarget(
  config: ContentSyncConfig,
): WorkspaceAutomationRepositoryTarget {
  if (config.provider === "github") {
    return {
      kind: "github",
      githubInstallationRepositoryId: config.connectionId,
    };
  }
  if (config.provider === "gitlab") {
    return {
      kind: "gitlab",
      gitlabPathWithNamespace: config.resourceKey,
    };
  }
  return { kind: "none" };
}

export function validateContentSyncConfig(
  config: ContentSyncConfig | null,
  providers: ReadonlySet<ContentSyncProvider> = RUNNABLE_CONTENT_SYNC_PROVIDERS,
): Result<ContentSyncConfig, WorkspaceAutomationConfigValidationError> {
  if (!config) {
    return err({
      code: "content_sync_config_required",
      message: "Content sync requires a provider, resource, and project folder.",
    });
  }

  if (!providers.has(config.provider)) {
    return err({
      code: "content_sync_provider_not_ready",
      message:
        "Content sync runs with GitHub, GitLab or Bitbucket. Use the connector in Integrations for other sources.",
    });
  }

  const normalized = normalizeStoredContentSyncConfig(config);
  if (!normalized.projectFolder) {
    return err({
      code: "content_sync_config_required",
      message: "Content sync requires a provider, resource, and project folder.",
    });
  }
  if (!isSafeContentSyncFolder(normalized.projectFolder)) {
    return err({
      code: "content_sync_folder_invalid",
      message: "Choose a safe relative folder path.",
    });
  }
  if (contentSyncNeedsProviderFolder(normalized.provider) && !normalized.providerFolder) {
    return err({
      code: "content_sync_provider_folder_required",
      message: "Git content sync requires a provider folder.",
    });
  }
  if (normalized.providerFolder.length > 0 && !isSafeContentSyncFolder(normalized.providerFolder)) {
    return err({
      code: "content_sync_folder_invalid",
      message: "Choose a safe relative folder path.",
    });
  }
  if (normalized.provider === "contentful" && !normalized.contentTypeIds?.length) {
    return err({
      code: "content_sync_content_types_required",
      message: "Choose which content types to bring in.",
    });
  }
  const setup = isServiceSyncProvider(normalized.provider)
    ? SERVICE_SYNC_SETUP[normalized.provider]
    : null;
  if (
    (setup?.needsItems && !normalized.items?.length) ||
    (setup?.hasContainer && !normalized.container)
  ) {
    return err({
      code: "content_sync_items_required",
      message: "Choose what to bring in.",
    });
  }
  if (contentSyncNeedsPathTemplate(normalized.provider)) {
    if (!normalized.pathTemplate) {
      return err({
        code: "content_sync_path_template_required",
        message: "Say where each language's files are, for example {{locale}}.json.",
      });
    }
    if (!isSafeContentSyncFolder(normalized.pathTemplate.replace(/[*{}]/g, "x"))) {
      return err({
        code: "content_sync_folder_invalid",
        message: "Choose a safe relative folder path.",
      });
    }
    if (
      !normalized.pathTemplate.includes(CONTENT_SYNC_LOCALE_PLACEHOLDER) ||
      !hasSafeContentSyncTemplateWildcards(normalized.pathTemplate)
    ) {
      return err({
        code: "content_sync_path_template_invalid",
        message:
          "The language file paths need {{locale}}, with ** only as a whole folder (twice at most), at most two * or {{locale}} in a name, and at most eight in all.",
      });
    }
  }

  return ok(normalized);
}
