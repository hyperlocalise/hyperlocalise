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
import { redirect } from "next/navigation";

/** Teams moved into Settings; this keeps old links working. */
export default async function TeamDetailPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; teamId: string }>;
}) {
  const { organizationSlug, teamId } = await params;
  redirect(`/org/${organizationSlug}/settings/teams/${encodeURIComponent(teamId)}`);
}
