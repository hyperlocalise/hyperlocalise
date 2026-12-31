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
 * Answers 404 for an image that does not exist. Without this, the request falls through to the
 * not-found page, whose layout calls withAuth(). The proxy skips /images, so that throws and
 * answers 500. Files in `public/images` and more specific routes still win.
 */
export function GET() {
  return new Response(null, { status: 404 });
}
