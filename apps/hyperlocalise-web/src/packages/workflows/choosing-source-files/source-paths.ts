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
/** At most this many of a project's files are read. */
export const SOURCE_PATH_LIMIT = 1_000;

/** The source file paths of a project, as the app loads them. */
export type SourcePaths = {
  /** Undefined until they are loaded. */
  paths: readonly string[] | undefined;
  failed: boolean;
  onRetry: () => void;
};
