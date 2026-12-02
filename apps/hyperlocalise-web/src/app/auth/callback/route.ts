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
import { handleAuth } from "@workos-inc/authkit-nextjs";
import { NextResponse } from "next/server";

import { env } from "@/lib/env";

const publicAppOrigin = env.HYPERLOCALISE_PUBLIC_APP_URL
  ? new URL(env.HYPERLOCALISE_PUBLIC_APP_URL).origin
  : undefined;

export const GET = handleAuth({
  returnPathname: "/dashboard",
  ...(publicAppOrigin ? { baseURL: publicAppOrigin } : {}),
  onError: async ({ request }) =>
    NextResponse.redirect(new URL("/auth/access-denied?reason=callback", request.url)),
});
