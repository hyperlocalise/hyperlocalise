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
/** Something the app loads, as a page needs it. `data` stays while it is loaded again. */
export type Loaded<T> = {
  data: T | undefined;
  /** Nothing has come yet. */
  isPending: boolean;
  /** Set when the last try failed, also when older data is still there. */
  error: Error | null;
  onRetry: () => void;
};
