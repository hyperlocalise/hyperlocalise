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
import { useMemo, type ReactNode } from "react";

import {
  NavigationPreviewsProvider,
  type NavigationPreviews,
} from "@/components/app-shell/navigation-previews";

import { InboxPreview } from "./inbox-preview";
import { MyJobsPreview } from "./my-jobs-preview";
import { QaPreview } from "./qa-preview";
import { QueriesPreview } from "./queries-preview";

/** What the icon rail shows about each page that can hold something for the person. */
export function WorkspaceNavigationPreviews({
  organizationSlug,
  children,
}: {
  organizationSlug: string;
  children: ReactNode;
}) {
  const previews = useMemo<NavigationPreviews>(
    () => ({
      inbox: <InboxPreview organizationSlug={organizationSlug} />,
      "my-work": <MyJobsPreview organizationSlug={organizationSlug} />,
      issues: <QueriesPreview organizationSlug={organizationSlug} />,
      qa: <QaPreview organizationSlug={organizationSlug} />,
    }),
    [organizationSlug],
  );
  return <NavigationPreviewsProvider previews={previews}>{children}</NavigationPreviewsProvider>;
}
