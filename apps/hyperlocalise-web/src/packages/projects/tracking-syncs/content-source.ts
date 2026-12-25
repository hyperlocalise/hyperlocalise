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
/** The services that syncs and automations connect a project with. */
export type SourceService =
  | "github"
  | "gitlab"
  | "bitbucket"
  | "contentful"
  | "sanity"
  | "webflow"
  | "storyblok"
  | "intercom"
  | "zendesk"
  | "notion"
  | "google_drive"
  | "braze"
  | "iterable"
  | "customer_io"
  | "loops"
  | "hubspot"
  | "mailchimp";

export type SourceTrigger =
  | "manual"
  | "hourly"
  | "daily"
  | "weekly"
  | "push"
  | "publish"
  | "service_change"
  | "file_added"
  | "chat"
  | "other";

/** What happens to source text once it is in the project. */
export type NewContentHandling = "ai" | "job" | "workflow" | "wait";

export type SourceStatus =
  | "never"
  | "running"
  | "synced"
  | "needs_look"
  | "failed"
  | "skipped"
  | "paused";

/** Why a sync stopped, where the reason is short enough to stand in place of its status. */
export type SyncCause =
  | "sign_in_expired"
  | "could_not_connect"
  | "folder_not_found"
  | "branch_not_found"
  | "repository_not_found"
  | "file_not_found";

/** Something people set up to bring content in, or to send translations back. */
export type ContentSource = {
  id: string;
  /** Where it was set up, which is also where people change it. */
  setUpIn: "sync" | "github_integration" | "automation" | "workflow";
  /** The id of the GitHub repository, automation or workflow, for the link to it. */
  targetId: string;
  service: SourceService;
  /** The repository, or the name people gave the automation. */
  name: string;
  /** The repository, when `name` is a name people gave. */
  resource: string | null;
  branch: string | null;
  serviceFolder: string | null;
  projectFolder: string | null;
  fileCount: number | null;
  bringsIn: boolean;
  sendsBack: boolean;
  trigger: SourceTrigger;
  /** It also runs on every push, next to its schedule. */
  alsoOnPush: boolean;
  nextRunAt: string | null;
  newContent: NewContentHandling;
  status: SourceStatus;
  /** Why the last run stopped, where that is known. */
  cause: SyncCause | null;
  /** How many files the last run couldn't bring in, where that is known. */
  filesSkipped: number | null;
  /** When it last worked, which a failed run doesn't change. */
  lastSyncedAt: string | null;
};

/** Who or what added files without a sync that is listed. */
export type FileOrigin =
  | SourceService
  | "uploads"
  | "figma"
  | "canva"
  | "sanity_plugin"
  | "api"
  | "agent"
  | "translations"
  | "sample"
  | "other";

/** The files of one origin. */
export type AddedFileGroup = {
  origin: FileOrigin;
  fileCount: number;
  peopleCount: number;
  /** The API keys that added them, where the person may see their names. */
  apiKeyNames: string[];
  projectFolder: string | null;
  lastAddedAt: string | null;
};

/** Everything that feeds a project. */
export type ProjectSources = {
  sources: ContentSource[];
  files: AddedFileGroup[];
  /** What happens to files that no listed source brings in. */
  newContent: NewContentHandling;
};

const SERVICE_NAMES: Record<SourceService, string> = {
  github: "GitHub",
  gitlab: "GitLab",
  bitbucket: "Bitbucket",
  contentful: "Contentful",
  sanity: "Sanity",
  webflow: "Webflow",
  storyblok: "Storyblok",
  intercom: "Intercom",
  zendesk: "Zendesk",
  notion: "Notion",
  google_drive: "Google Drive",
  braze: "Braze",
  iterable: "Iterable",
  customer_io: "Customer.io",
  loops: "Loops",
  hubspot: "HubSpot",
  mailchimp: "Mailchimp",
};

/** The service's own name, which is the same in every language. */
export function serviceName(service: SourceService): string {
  return SERVICE_NAMES[service];
}

export function isService(origin: FileOrigin): origin is SourceService {
  return Object.hasOwn(SERVICE_NAMES, origin);
}
