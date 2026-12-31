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
import type { ReactNode } from "react";

import { requireWorkspaceFeatureFlag, workspaceEvalsFlag } from "@/lib/flags/workspace-flags";
import { requireAppCapability } from "@/lib/workos/app-auth";

export default function EvalsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ organizationSlug: string }>;
}) {
  return <EvalsLayoutLoader params={params}>{children}</EvalsLayoutLoader>;
}

async function EvalsLayoutLoader({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  // Reviewers open only the comparison page. The other pages ask for more.
  const auth = await requireAppCapability("reviews:approve", { organizationSlug });
  await requireWorkspaceFeatureFlag(workspaceEvalsFlag, auth);

  return children;
}
