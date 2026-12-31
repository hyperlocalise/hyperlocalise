"use client";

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
let loadCode: ((href: string) => void) | undefined;

/** Sets what loads the code of an org page. The route folder calls it, which knows the pages. */
export function setPageCodeLoader(loader: typeof loadCode) {
  loadCode = loader;
}

/**
 * Loads the code of an org page that someone is about to open, so that its loading state can show
 * at once.
 */
export function loadPageCode(href: string) {
  loadCode?.(href);
}
