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
import { z } from "zod";

export const workspaceAutomationKindSchema = z.enum(["agent", "content_sync"]);
export type WorkspaceAutomationKind = z.infer<typeof workspaceAutomationKindSchema>;

export const DEFAULT_WORKSPACE_AUTOMATION_KIND: WorkspaceAutomationKind = "agent";

export const contentSyncProviderSchema = z.enum([
  "github",
  "gitlab",
  "bitbucket",
  "contentful",
  "intercom",
  "zendesk",
  "notion",
  "google_drive",
  "sanity",
  "webflow",
  "storyblok",
  "braze",
  "iterable",
  "customer_io",
  "loops",
  "hubspot",
  "mailchimp",
]);
export type ContentSyncProvider = z.infer<typeof contentSyncProviderSchema>;

/**
 * The connected services whose sync runs the same import and push as an automation of that service.
 * People choose what comes in as `items`, and the service names the files.
 */
export const SERVICE_SYNC_PROVIDERS = [
  "zendesk",
  "intercom",
  "notion",
  "google_drive",
  "sanity",
  "webflow",
  "storyblok",
  "braze",
  "iterable",
  "customer_io",
  "loops",
  "hubspot",
  "mailchimp",
] as const satisfies readonly ContentSyncProvider[];
export type ServiceSyncProvider = (typeof SERVICE_SYNC_PROVIDERS)[number];

/** What a step of a workflow can name. The others sync from a project's Sync page only. */
export const WORKFLOW_SYNC_PROVIDERS = [
  "github",
  "gitlab",
  "bitbucket",
  "contentful",
  "intercom",
] as const satisfies readonly ContentSyncProvider[];
export type WorkflowSyncProvider = (typeof WORKFLOW_SYNC_PROVIDERS)[number];

/** What people choose to set up a sync of each service. */
export const SERVICE_SYNC_SETUP: Record<
  ServiceSyncProvider,
  {
    /** Runs with a connection of the workspace, or with the account of who chose the content. */
    account: "workspace" | "own";
    /** The content is inside something chosen first: a Help Center, or a dataset. */
    hasContainer: boolean;
    /** Nothing chosen is not the same as everything. */
    needsItems: boolean;
  }
> = {
  zendesk: { account: "workspace", hasContainer: false, needsItems: false },
  intercom: { account: "own", hasContainer: true, needsItems: false },
  notion: { account: "own", hasContainer: false, needsItems: true },
  google_drive: { account: "own", hasContainer: false, needsItems: true },
  sanity: { account: "own", hasContainer: true, needsItems: true },
  webflow: { account: "workspace", hasContainer: false, needsItems: true },
  storyblok: { account: "workspace", hasContainer: false, needsItems: false },
  braze: { account: "own", hasContainer: false, needsItems: true },
  iterable: { account: "own", hasContainer: false, needsItems: true },
  customer_io: { account: "own", hasContainer: false, needsItems: true },
  loops: { account: "own", hasContainer: false, needsItems: false },
  hubspot: { account: "own", hasContainer: false, needsItems: true },
  mailchimp: { account: "own", hasContainer: false, needsItems: false },
};

export function isServiceSyncProvider(value: unknown): value is ServiceSyncProvider {
  return SERVICE_SYNC_PROVIDERS.some((provider) => provider === value);
}

/**
 * The providers a content sync automation or workflow step can run with. The others would fail on
 * every run, so they aren't saved.
 */
export const RUNNABLE_CONTENT_SYNC_PROVIDERS: ReadonlySet<ContentSyncProvider> = new Set([
  "github",
  "gitlab",
  "bitbucket",
]);

/** The providers a sync on a project's Sync page can run with. */
export const PROJECT_CONTENT_SYNC_PROVIDERS: ReadonlySet<ContentSyncProvider> = new Set([
  ...RUNNABLE_CONTENT_SYNC_PROVIDERS,
  "contentful",
  ...SERVICE_SYNC_PROVIDERS,
]);

/** The upload surfaces of source file versions a GitLab or Bitbucket sync stores. */
export const GITLAB_CONTENT_SYNC_UPLOAD_SURFACE = "gitlab_content_sync";
export const BITBUCKET_CONTENT_SYNC_UPLOAD_SURFACE = "bitbucket_content_sync";
/** GitHub syncs keep the surface they stored files under before they shared GitLab's pipeline. */
export const GITHUB_CONTENT_SYNC_UPLOAD_SURFACE = "content_sync";

export const CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE = "contentful_content_sync";

/** `{{locale}}` marks where a file's language code sits in its path. */
export const CONTENT_SYNC_LOCALE_PLACEHOLDER = "{{locale}}";

/** What a sync writes without a message of its own. The same in every language. */
export const DEFAULT_SYNC_COMMIT_MESSAGE = "chore(i18n): update translations";

/** The longest commit message of a sync. It is also a review's title, which GitLab cuts at 255. */
export const SYNC_COMMIT_MESSAGE_MAX_LENGTH = 200;

/** One line, because it is also the title of the pull or merge request. */
export const syncCommitMessageSchema = z
  .string()
  .trim()
  .max(SYNC_COMMIT_MESSAGE_MAX_LENGTH)
  .regex(/^\P{Cc}*$/u, "invalid_commit_message");

const folderPathSchema = z
  .string()
  .trim()
  .max(512)
  .regex(/^[^\\:*?"<>|]*$/, "invalid_folder_path");

/**
 * The most sections, pages or folders of a service that one sync brings in. No higher than what an
 * automation of any of the services can hold, because the sync runs through one.
 */
export const CONTENT_SYNC_MAX_ITEMS = 50;

/** Something people choose in a connected service: a Zendesk section, a Notion page. */
export const contentSyncItemSchema = z.object({
  kind: z.enum([
    "section",
    "page",
    "database",
    "folder",
    "file",
    "collection",
    "document_type",
    "template",
    "content_block",
    "campaign",
    "canvas",
    "snippet",
    "broadcast",
    "newsletter",
    "transactional",
    "workflow",
    "email",
    "form",
    "blog_post",
  ]),
  // The folders of Storyblok have their whole path as an id.
  id: z.string().trim().min(1).max(512),
  /** As it was when it was chosen, to name it when the service doesn't answer. */
  title: z.string().trim().max(500).default(""),
});
export type ContentSyncItem = z.infer<typeof contentSyncItemSchema>;

/** Some services number each kind of message on its own, so an id alone isn't enough. */
export function isSameSyncItem(left: ContentSyncItem, right: ContentSyncItem): boolean {
  return left.kind === right.kind && left.id === right.id;
}

export const contentSyncConfigSchema = z.object({
  provider: contentSyncProviderSchema,
  connectionId: z.string().trim().min(1).max(256),
  resourceKey: z.string().trim().min(1).max(512),
  providerFolder: folderPathSchema.default(""),
  projectFolder: folderPathSchema.min(1),
  /** Contentful: the content types whose entries come in. */
  contentTypeIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
  /** Intercom: the Help Center. Sanity: the dataset, as `project/dataset`. */
  container: z
    .object({
      id: z.string().trim().min(1).max(256),
      /** As it was when it was chosen. */
      title: z.string().trim().max(500).default(""),
    })
    .optional(),
  /** Connected services: what comes in. See `needsItems` for what an empty list means. */
  items: z.array(contentSyncItemSchema).max(CONTENT_SYNC_MAX_ITEMS).optional(),
  /** Zendesk, Intercom and Sanity: bring in content that isn't published yet. */
  includeDrafts: z.boolean().optional(),
  /** Zendesk and Webflow: publish translations right away, instead of saving them as drafts. */
  publishTranslations: z.boolean().optional(),
  /** Notion: bring in the pages inside the chosen ones too. */
  includeSubpages: z.boolean().optional(),
  /** Git providers: the branch to read; the repository's default branch when empty. */
  branch: z.string().trim().max(256).optional(),
  /**
   * Git providers: where each language's files sit under the provider folder, with
   * `{{locale}}` for the language code, e.g. `{{locale}}.json` or `{{locale}}/pages/*.html`.
   * The source locale's files are the source files; nothing else is imported as source. A
   * code names a project locale the way the other integrations match them (`fr` for `fr-FR`).
   */
  pathTemplate: z.string().trim().max(512).optional(),
  /**
   * Git providers: the message of the sync's commits and the title of the reviews it opens; ours
   * when empty. A save that leaves it out keeps the saved one, for apps that don't know it.
   */
  commitMessage: syncCommitMessageSchema.optional(),
  /**
   * GitLab: the workspace connection the sync runs with, chosen in the Sync panel and filled in
   * when a sync is saved. A sync saved without one (a visual workflow step, or one from before
   * connections had names) runs with the workspace's default connection.
   */
  gitlabConnectionId: z.string().uuid().optional(),
  /**
   * Import the translations the repository or the service already has while the project has
   * no translations for them (onboarding), so they aren't translated again.
   */
  importExistingTranslations: z.boolean().optional(),
  /** The status imported existing translations get; in review unless set to approved. */
  existingTranslationStatus: z.enum(["needs_review", "approved"]).optional(),
  /** Git providers: run the sync whenever the branch it reads is pushed to. */
  syncOnPush: z.boolean().optional(),
  /**
   * Bitbucket: the push webhook the sync registered on the repository, so it can be removed.
   * Set by the server only.
   */
  bitbucketWebhookId: z.string().trim().max(128).optional(),
  /**
   * GitLab: the push webhook the sync added to the repository. `key` is in the address GitLab
   * delivers to, and `serverUrl` is the server that `id` belongs to. Set by the server only.
   */
  gitlabWebhook: z
    .object({
      id: z.number().int(),
      key: z.string().max(64),
      serverUrl: z.string().max(2048),
    })
    .optional(),
});
export type ContentSyncConfig = z.infer<typeof contentSyncConfigSchema>;

export function resolveWorkspaceAutomationKind(value: unknown): WorkspaceAutomationKind {
  const parsed = workspaceAutomationKindSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_WORKSPACE_AUTOMATION_KIND;
}

export function normalizeContentSyncConfig(
  value: Record<string, unknown> | null | undefined,
): ContentSyncConfig | null {
  if (!value || Object.keys(value).length === 0) {
    return null;
  }
  const parsed = contentSyncConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function contentSyncNeedsProviderFolder(provider: ContentSyncProvider): boolean {
  return provider === "github" || provider === "gitlab" || provider === "bitbucket";
}

/**
 * Git syncs name each language's files, so a translated file is never read as source and a
 * delivered language file is never imported again.
 */
export function contentSyncNeedsPathTemplate(provider: ContentSyncProvider): boolean {
  return provider === "github" || provider === "gitlab" || provider === "bitbucket";
}

export function defaultContentSyncProjectFolder(input: {
  provider: ContentSyncProvider;
  resourceKey: string;
}): string {
  const resource = input.resourceKey
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^A-Za-z0-9._\-/]+/g, "-")
    .replace(/\/+/g, "/")
    .slice(0, 180);
  return resource.length > 0 ? `${input.provider}/${resource}` : input.provider;
}

export function defaultContentSyncName(input: {
  provider: ContentSyncProvider;
  resourceKey: string;
}): string {
  return `Sync ${input.resourceKey}`;
}

export function buildDefaultContentSyncTriggerMode(
  provider: ContentSyncProvider,
): "github" | "contentful" | "manual" {
  if (provider === "github") {
    return "github";
  }
  if (provider === "contentful") {
    return "contentful";
  }
  return "manual";
}
