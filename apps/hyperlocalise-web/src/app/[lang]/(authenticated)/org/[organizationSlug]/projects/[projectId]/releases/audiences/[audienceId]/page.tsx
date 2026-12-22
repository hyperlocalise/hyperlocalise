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

import { HyperlabAudienceDetail } from "../../../../../hyperlab/_components/hyperlab-audience-detail";
import { requireReleasesLibraryAccess } from "../../_components/releases-library-access";

type RouteParams = Promise<{ organizationSlug: string; projectId: string; audienceId: string }>;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "hyperlabAudienceDetail");
}

export default function ReleasesAudienceRoute({ params }: { params: RouteParams }) {
  return <ReleasesAudienceLoader params={params} />;
}

async function ReleasesAudienceLoader({ params }: { params: RouteParams }) {
  const { audienceId, ...project } = await params;
  const access = await requireReleasesLibraryAccess(project, "audiences");
  return (
    <HyperlabAudienceDetail {...access} audienceId={audienceId === "new" ? null : audienceId} />
  );
}
