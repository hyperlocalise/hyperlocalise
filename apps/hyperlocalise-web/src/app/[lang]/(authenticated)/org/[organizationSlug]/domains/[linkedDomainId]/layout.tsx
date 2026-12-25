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

import { requireAppCapability } from "@/lib/workos/app-auth";

export default function DomainDetailLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ organizationSlug: string; linkedDomainId: string }>;
}) {
  return <DomainDetailLayoutLoader params={params}>{children}</DomainDetailLayoutLoader>;
}

async function DomainDetailLayoutLoader({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ organizationSlug: string; linkedDomainId: string }>;
}) {
  const { organizationSlug } = await params;
  await requireAppCapability("projects:read", { organizationSlug });

  return children;
}
