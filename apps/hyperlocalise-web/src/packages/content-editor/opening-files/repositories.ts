"use client";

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
/** Repository select value that searches every repository of the project. */
export const ALL_CONTENT_EDITOR_REPOSITORIES = "__all__";

/** Which service a `provider:fullName` key belongs to, and the name to show for it. */
export function parseRepositorySelectValue(value: string) {
  const separator = value.indexOf(":");
  const provider = separator > 0 ? value.slice(0, separator) : "github";
  return {
    provider: (provider === "gitlab" || provider === "bitbucket" ? provider : "github") as
      | "github"
      | "gitlab"
      | "bitbucket",
    fullName: separator > 0 ? value.slice(separator + 1) : value,
  };
}
