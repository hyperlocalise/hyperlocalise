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

import { HyperlabFlagDetail } from "../../../../../hyperlab/_components/hyperlab-flag-detail";
import { requireReleasesLibraryAccess } from "../../_components/releases-library-access";

type RouteParams = Promise<{ organizationSlug: string; projectId: string; flagId: string }>;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "hyperlabFlagDetail");
}

export default function ReleasesFlagRoute({ params }: { params: RouteParams }) {
  return <ReleasesFlagLoader params={params} />;
}

async function ReleasesFlagLoader({ params }: { params: RouteParams }) {
  const { flagId, ...project } = await params;
  const access = await requireReleasesLibraryAccess(project, "flags");
  return <HyperlabFlagDetail {...access} flagId={flagId} />;
}
