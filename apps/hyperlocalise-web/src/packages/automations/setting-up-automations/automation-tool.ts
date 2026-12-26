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
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";

/** The tools whose values and settings load something of their own, which the app does. */
export type ConnectedAutomationTool =
  | "knowledge_files"
  | "slack"
  | "intercom"
  | "google_drive"
  | "sanity"
  | "webflow"
  | "storyblok"
  | "zendesk"
  | "notion"
  | "braze"
  | "braze_campaigns"
  | "customer_io"
  | "iterable"
  | "hubspot"
  | "mailchimp";

/** Every tool that can be added to an automation. */
export type AutomationToolId =
  | ConnectedAutomationTool
  | "guideline"
  | "github"
  | "gitlab"
  | "bitbucket"
  | "github_sync"
  | "github_comment"
  | "email"
  | "contentful"
  | "loops"
  | "crowdin"
  | "create_job"
  | "translate_with_agent"
  | "list_queries"
  | "create_query"
  | "mcp"
  | "semrush"
  | "zernio"
  | "ahrefs"
  | "web_search";

export type AutomationToolSettings = {
  form: WorkspaceAutomationFormState;
  errors: Record<string, string | undefined>;
  disabled?: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
  /** The languages of the project the automation is in. */
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
};
