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
 * Pages that read data on the server, which people change in the app. The browser must not keep
 * them, or it shows the data from before a change. Each also exports `unstable_dynamicStaleTime = 0`,
 * but that does not cover a page fetched ahead, so nothing fetches these ahead.
 */
const READ_ON_SERVER = [
  "/settings/account",
  "/automations/visual-workflows/[visualWorkflowId]",
  "/integrations/github/repositories/[githubRepositoryId]/automation",
  "/projects/[projectId]/jobs/[jobId]/strings",
].map((route) => new RegExp(`/org/[^/]+${route.replace(/\[\w+\]/g, "[^/]+")}/?$`));

/** Whether an org page, given by its address or its route, reads data on the server. */
export function isReadOnServer(href: string) {
  const [path = ""] = href.split(/[?#]/, 1);
  return READ_ON_SERVER.some((route) => route.test(path));
}
