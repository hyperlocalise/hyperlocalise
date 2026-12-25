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

/** The longest mark the account takes. */
const MARK_LENGTH = 64;

const mark = (name: string, organizationSlug: string) =>
  `getstarted:${name}:${organizationSlug.toLowerCase()}`.slice(0, MARK_LENGTH);

/**
 * What an account remembers about Get started in one workspace, in its list of things seen
 * (`editorTipsSeen`): that the person hid it, and that they downloaded a translated file, which the
 * service doesn't record for a single file.
 */
export const getStartedHiddenMark = (organizationSlug: string) => mark("hidden", organizationSlug);
export const getStartedDownloadedMark = (organizationSlug: string) =>
  mark("downloaded", organizationSlug);
