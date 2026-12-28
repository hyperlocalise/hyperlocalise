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

import type { CustomFieldValues } from "@/packages/custom-fields/defining-fields/custom-field";

/** What a job's strings add up to, as the service counts them. */
export type JobNumbers = {
  /** Source words, each string once however many languages the job has. */
  words: number;
  /** Strings to translate, once for each language. */
  strings: number;
  translatedStrings: number;
  approvedStrings: number;
  /** Comment threads that are not resolved. */
  openComments: number;
};

/** One job, with everything the list and the board show. The app makes it from its own job. */
export type TrackedJob = {
  id: string;
  name: string;
  /** What kind of work it is, such as "translation". */
  kind: string;
  /** The id people know it by: the provider's task, or the job's own. */
  taskId: string;
  status: string;
  /** The status in words, or null for a status this app doesn't know. */
  statusLabel: string | null;
  projectName: string | null;
  source: {
    name: string;
    /** The logo alone, for a card. */
    mark: ReactNode;
    /** The logo with its name, for a row. */
    label: ReactNode;
  };
  locales: string[];
  dueDate: string | null;
  updatedAt: string;
  completedAt: string | null;
  /** The whole job is marked as urgent, or this many of its files. */
  urgent?: boolean;
  urgentFileCount?: number;
  assigneeNames: string[];
  /** Agent does the work. */
  isAgent: boolean;
  /** Why the job, or a part of it, failed. */
  failureReason: string | null;
  /** The languages that did not finish, as a sentence. */
  unfinishedLocales: string | null;
  /** Null for a job without strings of ours. The list loads them after the jobs. */
  numbers?: JobNumbers | null | "loading" | "failed";
  detailHref: string | null;
  editorHref: string | null;
  /** The values of the workspace's own fields, by field ID. */
  fieldValues?: CustomFieldValues;
  /** Whether the person may change them. */
  canEditFields?: boolean;
};

/**
 * `quiet` is a low-emphasis editor link for finished or background work, so the rows that need
 * someone keep the only primary buttons.
 */
type JobLinkKind =
  | "title"
  /** A plain link, for a card or the name of a table row. */
  | "card"
  | "details"
  | "content-editor"
  /** The same in a row of a table, as low as the row allows. */
  | "row-content-editor"
  | "card-content-editor"
  /** A plain link without content, for an item of a menu. */
  | "menu"
  | "quiet";

export type JobLinkRenderer = (props: {
  href: string;
  kind: JobLinkKind;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}) => ReactNode;
