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
import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { AccountSettingsPageContent } from "../_components/settings-pages";

// The name is read here, so the browser must not show an earlier copy.
export const unstable_dynamicStaleTime = 0;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "settingsAccount");
}

export default function AccountSettingsPage({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  return <AccountSettingsPageLoader params={params} />;
}

async function AccountSettingsPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  // The session keeps the name from sign-in until its token is renewed, so a reload right after a
  // change would show the old name.
  const [saved] = await db
    .select({ firstName: schema.users.firstName, lastName: schema.users.lastName })
    .from(schema.users)
    .where(eq(schema.users.id, auth.user.localUserId));
  const { firstName, lastName } = saved ?? auth.sessionUser;

  return (
    <AccountSettingsPageContent
      organizationSlug={organizationSlug}
      userEmail={auth.sessionUser.email}
      firstName={firstName ?? ""}
      lastName={lastName ?? ""}
    />
  );
}
