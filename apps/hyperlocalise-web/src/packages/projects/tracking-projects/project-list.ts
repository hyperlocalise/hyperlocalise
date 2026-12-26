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
import type { ComponentProps, ReactElement } from "react";

import type { CustomFieldValues } from "@/packages/custom-fields/defining-fields/custom-field";
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";

/** One project in the list, ours or a TMS's. */
export type ProjectListRow = {
  id: string;
  name: string;
  identifier: string;
  key: string;
  description: string;
  descriptionValue: string;
  translationContext: string;
  translationContextValue: string;
  /** An ISO date and time, or a sentence that says there is none. Format it to show it. */
  created: string;
  /** Like `created`. */
  updated: string;
  source: "native" | "external_tms";
  externalProviderKind: "crowdin" | "smartling" | "phrase" | "lokalise" | null;
  externalProjectId: string | null;
  sourceLocale: string | null;
  targetLocales: string[];
  externalProjectUrl: string | null;
  isActive: boolean;
  logoUrl: string | null;
  lastActivityAt: string | null;
  /** ISO, because the overview compares it with the clock and formats it for the person. */
  lastSyncedAt: string | null;
  lastSyncErrorAt: string | null;
  lastSyncErrorMessage: string | null;
  openJobCount: number;
  /** The job template the create-job dialog preselects. Native projects only. */
  defaultJobTemplateId?: string | null;
  /** The icon people picked; null shows one picked from the project ID. */
  icon?: ProjectIcon | null;
  /** When the whole project is due, as ISO. Native projects only. */
  dueAt?: string | null;
  /** The person keeps it at the top of their own list. */
  isPinned?: boolean;
  /** True once the project has strings, translations or source files; the source locale is fixed. */
  sourceLocaleLocked?: boolean;
  /** Values of the workspace's own fields, by field ID. Native projects only. */
  customFieldValues?: CustomFieldValues;
};

/** How loading one of the lists goes. */
export type ProjectListQuery = {
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  /** Loads the list again after it failed. */
  onRetry?: () => void;
};

type ProjectLinkProps = Pick<
  ComponentProps<"a">,
  "aria-label" | "children" | "className" | "onClick"
> & {
  projectId: string;
  /** Loads the page before people open it. */
  prefetch?: boolean;
};

/** The app makes the links, because it knows its addresses. */
export type ProjectListLinks = {
  project: (props: ProjectLinkProps) => ReactElement;
  /** The project's jobs. */
  jobs: (props: ProjectLinkProps) => ReactElement;
  /** An empty link to the page where people connect a TMS. */
  integrations: ReactElement;
};
