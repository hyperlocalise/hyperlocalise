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
/**
 * What "Try again" does on a route's error page. When the page's code did not download, such as
 * after a lost connection or a deploy, the browser app remembers the failed download and rendering
 * the route again fails at once, so the whole page is loaded again.
 */
export function routeRetry(error: Error, renderAgain: () => void): () => void {
  return error.name === "ChunkLoadError" ? () => window.location.reload() : renderAgain;
}
