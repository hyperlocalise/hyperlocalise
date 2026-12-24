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
import { createContext, useContext, type ReactNode } from "react";

/** The workspace pages whose icon shows what is waiting there, by the page's path. */
export type NavigationPreviewPage = "inbox" | "my-work" | "issues" | "qa";

export type NavigationPreviews = Partial<Record<NavigationPreviewPage, ReactNode>>;

const NO_PREVIEWS: NavigationPreviews = {};

const NavigationPreviewsContext = createContext<NavigationPreviews>(NO_PREVIEWS);

/**
 * Gives the icon rail its previews. The pages own them, because they read the pages' data, and the
 * shell only decides when to show one. A preview is mounted while its card is open, so it loads
 * nothing before that.
 */
export function NavigationPreviewsProvider({
  previews,
  children,
}: {
  previews: NavigationPreviews;
  children: ReactNode;
}) {
  return <NavigationPreviewsContext value={previews}>{children}</NavigationPreviewsContext>;
}

export function useNavigationPreviews() {
  return useContext(NavigationPreviewsContext);
}
