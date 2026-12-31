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
import { isReadOnServer } from "./read-on-server";

type Loader = (href: string) => void;

const ORG_PAGE = /^(?:\/[^/]+)?\/org\//;

const loaders = new Set<Loader>();

/** Adds something that loads a part of an org page ahead. Returns a function that removes it. */
export function addPageLoader(loader: Loader) {
  loaders.add(loader);
  return () => void loaders.delete(loader);
}

/**
 * Loads an org page that someone is about to open, so that it shows at once: its answer from the
 * server, its code, and the data that the browser does not have. The route folder adds what loads
 * them, because it knows the pages. Does nothing for a page that must not be fetched ahead, or that
 * is not part of a workspace.
 */
export function loadPageAhead(href: string) {
  if (!ORG_PAGE.test(href) || isReadOnServer(href)) return;
  for (const load of loaders) load(href);
}
