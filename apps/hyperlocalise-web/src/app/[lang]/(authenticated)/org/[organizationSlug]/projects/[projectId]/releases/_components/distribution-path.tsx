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
"use client";

import type { ComponentProps } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import {
  useAppShellBreadcrumbAppend,
  useAppShellBreadcrumbOverride,
} from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { releasesStatesMessages } from "@/packages/releases/browsing-distributions/releases-states.messages";

import type { DistributionsScope } from "./distributions-api";

/** Where Releases stands in the path: after Projects and the project. */
const RELEASES_CRUMB = 2;

/** Puts a distribution, and a page under it, in the path of the app shell. */
export function DistributionPath({
  scope,
  name,
  isLoading,
  distributionHref,
  page,
}: {
  scope: DistributionsScope;
  /** Undefined while it loads. */
  name: string | undefined;
  isLoading: boolean;
  distributionHref: string;
  /** The page under the distribution that is open, such as "Language mapping". */
  page: string | undefined;
}) {
  const intl = useIntl();
  useAppShellBreadcrumbOverride({
    id: "releases",
    index: RELEASES_CRUMB,
    label: intl.formatMessage(releasesStatesMessages.pageTitle),
    href: buildProjectPath(scope.organizationSlug, scope.projectId, "releases"),
  });
  useAppShellBreadcrumbAppend({
    id: "distribution",
    label: name,
    href: page === undefined ? undefined : distributionHref,
    isLoading,
  });
  // The path follows the order in which names arrive, so this one arrives again after a new name.
  useAppShellBreadcrumbAppend({ id: `distribution-page:${name}`, label: page });
  return null;
}

/** A link inside the Releases page. A plain click opens it at once, without asking the server. */
export function ReleasesLink({
  onOpen,
  ...props
}: ComponentProps<typeof OrgNavLink> & { onOpen: () => void }) {
  return (
    <OrgNavLink
      {...props}
      onClick={(event) => {
        props.onClick?.(event);
        const opensElsewhere =
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.currentTarget.target === "_blank";
        if (event.defaultPrevented || opensElsewhere) return;
        event.preventDefault();
        onOpen();
      }}
    />
  );
}
