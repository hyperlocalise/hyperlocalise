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
import {
  BITBUCKET_CONTENT_SYNC_UPLOAD_SURFACE,
  CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE,
  GITHUB_CONTENT_SYNC_UPLOAD_SURFACE,
  GITLAB_CONTENT_SYNC_UPLOAD_SURFACE,
} from "@/lib/agents/content-sync/content-sync-types";

import type { ContentFileOrigin } from "./project-content-sources";

const ORIGIN_BY_SURFACE: Record<string, ContentFileOrigin> = {
  [GITHUB_CONTENT_SYNC_UPLOAD_SURFACE]: "github",
  github_automation: "github",
  [GITLAB_CONTENT_SYNC_UPLOAD_SURFACE]: "gitlab",
  [BITBUCKET_CONTENT_SYNC_UPLOAD_SURFACE]: "bitbucket",
  [CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE]: "contentful",
  sanity_automation: "sanity",
  webflow_automation: "webflow",
  storyblok_automation: "storyblok",
  intercom_automation: "intercom",
  zendesk_automation: "zendesk",
  notion_automation: "notion",
  google_drive: "google_drive",
  braze_automation: "braze",
  iterable_automation: "iterable",
  customer_io_automation: "customer_io",
  loops_automation: "loops",
  hubspot_automation: "hubspot",
  mailchimp_automation: "mailchimp",
  files_page: "uploads",
  files_page_translation_import: "uploads",
  markdown_editor: "uploads",
  iris: "uploads",
  figma_plugin: "figma",
  canva_integration: "canva",
  sanity_plugin: "sanity_plugin",
  public_api: "api",
  public_api_translation_import: "api",
  mcp: "agent",
  chat: "agent",
  web_chat: "agent",
  slack_agent: "agent",
  agent_post: "agent",
  inbox_reply: "agent",
  translation_as_source: "translations",
  sample_workspace: "sample",
};

/** Who or what stored a source file version, by its `upload_surface`. Null when we don't know. */
export function uploadSurfaceOrigin(surface: string | null): ContentFileOrigin | null {
  return surface !== null && Object.hasOwn(ORIGIN_BY_SURFACE, surface)
    ? ORIGIN_BY_SURFACE[surface]
    : null;
}
