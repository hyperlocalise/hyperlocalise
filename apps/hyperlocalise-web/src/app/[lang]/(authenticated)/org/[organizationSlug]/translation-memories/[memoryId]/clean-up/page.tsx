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
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { WorkspaceChooseTranslationsPage } from "./_components/workspace-choose-translations-page";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "translationMemoryCleanUp");
}

export default function TranslationMemoryCleanUpPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; memoryId: string }>;
}) {
  return <TranslationMemoryCleanUpPageLoader params={params} />;
}

async function TranslationMemoryCleanUpPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; memoryId: string }>;
}) {
  const { organizationSlug, memoryId } = await params;
  await requireAppAuthContext({ organizationSlug });

  return (
    <WorkspaceChooseTranslationsPage organizationSlug={organizationSlug} memoryId={memoryId} />
  );
}
