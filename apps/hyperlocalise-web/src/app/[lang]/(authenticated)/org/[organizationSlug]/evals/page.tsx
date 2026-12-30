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
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { requireAppCapability } from "@/lib/workos/app-auth";

import { evalsCapability } from "./_components/evals-capability";
import { EvalsPageContent } from "./_components/evals-page-content";

type EvalsPageParams = Promise<{ organizationSlug: string }>;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "evals");
}

export default function EvalsPage({ params }: { params: EvalsPageParams }) {
  return <EvalsPageLoader params={params} />;
}

async function EvalsPageLoader({ params }: { params: EvalsPageParams }) {
  const { organizationSlug } = await params;
  // Admins and localization managers, as in go-svc.
  await requireAppCapability(evalsCapability, { organizationSlug });
  return <EvalsPageContent organizationSlug={organizationSlug} />;
}
