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

/**
 * Answers 404 for a well-known address the app does not serve. Without this, the request falls
 * through to /[lang], whose layout calls withAuth(). The proxy skips /.well-known, so that throws
 * and answers 500. More specific routes and files in `public` still win.
 */
export function GET() {
  return new Response(null, { status: 404 });
}
