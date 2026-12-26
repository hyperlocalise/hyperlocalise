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
import type { ReactNode } from "react";

import type { OverviewJobKind, OverviewResolvedTitle } from "./overview";

export type OverviewLinkRenderer = (props: {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
}) => ReactNode;

/** Where the buttons and section links of the overview lead. */
export type OverviewLinks = {
  jobs: string;
  myJobs: string;
  projects: string;
  queries: string;
  automations: string;
  createProject: string;
  inviteTeammates: string;
  files: (projectId: string) => string;
  sync: (projectId: string) => string;
  /** Opens the New job dialog of a project. */
  newJob: (projectId: string) => string;
  importMemory: string;
  importGlossary: string;
};

/** What a job is called, in the words the rest of the app uses for jobs. */
export type OverviewJobNames = {
  title: (title: OverviewResolvedTitle) => string;
  kind: (jobKind: OverviewJobKind | null, jobType: string | null) => string | null;
};
