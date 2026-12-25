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

/** A version branch of a project's files and strings. */
export type ProjectBranch = {
  id: string;
  /** What it is called in the CLI and API. */
  name: string;
  /** What people see, when it has one. */
  title: string | null;
  isDefault: boolean;
  isProtected: boolean;
  status: "active" | "merged";
  fileCount: number;
  keyCount: number;
};
