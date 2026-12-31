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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { buildHyperlabPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { SearchMatch } from "@/components/ui/search-match";

/**
 * Where a shared library lives: in one project's Releases, or in Hyperlab. The items are the same
 * workspace items in both.
 */
export function libraryPaths(
  organizationSlug: string,
  resource: "audiences" | "flags",
  projectId?: string,
) {
  const releases = projectId && buildProjectPath(organizationSlug, projectId, "releases");
  const base = releases ? `${releases}/${resource}` : buildHyperlabPath(organizationSlug, resource);
  return {
    list: releases ? `${releases}?tab=${resource}` : base,
    item: (id: string) => `${base}/${encodeURIComponent(id)}`,
  };
}

/** The links that Hyperlab's pages show. Those without content get it from the button around them. */
export function hyperlabLinks(organizationSlug: string) {
  const experiment = (id: string) =>
    buildHyperlabPath(organizationSlug, `experiments/${encodeURIComponent(id)}`);
  return {
    renderExperimentLink: ({ id, name }: { id: string; name: string }) => (
      <OrgNavLink
        href={experiment(id)}
        className="font-medium break-words underline-offset-4 hover:underline"
      >
        <SearchMatch text={name} />
      </OrgNavLink>
    ),
    /** In a sentence about a problem, where only the underline tells that it is a link. */
    renderIssueLink: (id: string, name: string | undefined) => (
      <OrgNavLink href={experiment(id)} className="underline underline-offset-4">
        {name}
      </OrgNavLink>
    ),
    renderAudienceLink: (id: string) => (
      <OrgNavLink href={libraryPaths(organizationSlug, "audiences").item(id)} />
    ),
  };
}
