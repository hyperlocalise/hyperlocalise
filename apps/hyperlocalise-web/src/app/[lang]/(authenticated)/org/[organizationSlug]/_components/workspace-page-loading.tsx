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
import { usePathname } from "next/navigation";

import {
  isOrganizationSettingsPath,
  parseContentEditorRoute,
  parseProjectRoute,
} from "@/components/app-shell/navigation-config";
import { SkeletonTransition } from "@/components/app-shell/page-transition";
import { PageShell } from "@/components/ui/page-shell";
import { ContentEditorCompactWorkspaceSkeleton } from "@/packages/content-editor/arranging-panels/panel-skeletons";
import { SettingsLayoutFrame } from "@/packages/workspace/browsing-settings/settings-layout";
import {
  ListPageSkeleton,
  SettingsMenuSkeleton,
  SettingsPageSkeleton,
} from "@/packages/workspace/loading-pages/page-skeleton";

import { EarlyPage } from "./early-page";

/**
 * What every `loading.tsx` under the workspace shows as soon as a link is clicked.
 *
 * Next.js shows the `loading.tsx` of the folder in which the two pages part, so a folder needs its
 * own when people move between the pages in it. That file does not know which page opens, so the
 * address decides here: the page itself in its loading state (`EarlyPage`), or a shape close to it.
 */
export function WorkspacePageLoading() {
  const pathname = usePathname();

  if (parseContentEditorRoute(pathname)) {
    return (
      <EarlyPage
        fallback={
          <PageShell layout="panes" aria-busy="true">
            <ContentEditorCompactWorkspaceSkeleton />
          </PageShell>
        }
      />
    );
  }

  return (
    <SkeletonTransition>
      <PageSkeleton pathname={pathname} />
    </SkeletonTransition>
  );
}

/** What the `loading.tsx` files between two settings pages show. The menu stays in place. */
export function SettingsPageLoading() {
  return (
    <SkeletonTransition>
      <SettingsPageSkeleton />
    </SkeletonTransition>
  );
}

function PageSkeleton({ pathname }: { pathname: string }) {
  // The app shell leaves the menu, padding and scrolling of settings pages to them.
  if (isOrganizationSettingsPath(pathname)) {
    return (
      <SettingsLayoutFrame nav={<SettingsMenuSkeleton />}>
        <SettingsPageSkeleton />
      </SettingsLayoutFrame>
    );
  }
  // Project settings show no menu until the project has loaded.
  if (parseProjectRoute(pathname)?.section === "settings") {
    return (
      <SettingsLayoutFrame nav={null}>
        <SettingsPageSkeleton />
      </SettingsLayoutFrame>
    );
  }

  return <EarlyPage fallback={<ListPageSkeleton />} />;
}
