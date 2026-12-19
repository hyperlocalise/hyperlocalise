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
import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { InboxCurrentUser } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-types";

export type AppShellSession = {
  canDeleteQueries: boolean;
  /** Admins and localization managers select jobs in the list to assign, cancel or delete. */
  canManageJobs?: boolean;
  currentUser: InboxCurrentUser;
  /** The signed-in member's user id, to tell their own comments from others'. */
  currentUserId?: string;
  /** An outside person who reaches only their own tasks; pages skip what is closed to them. */
  isVendor?: boolean;
  /**
   * A vendor's own user id. A vendor team's manager also sees the team's tasks given to others,
   * whose editor is not theirs to open.
   */
  vendorUserId?: string;
};

const AppShellSessionContext = createContext<AppShellSession | null>(null);

export function AppShellSessionProvider({
  canDeleteQueries,
  canManageJobs = false,
  children,
  currentUser,
  currentUserId,
  isVendor = false,
  vendorUserId,
}: AppShellSession & { children: ReactNode }) {
  // Present only for a vendor, so the session is unchanged for everyone else.
  const session = useMemo(
    () => ({
      canDeleteQueries,
      // Present only when true, so the session is unchanged for everyone else.
      ...(canManageJobs ? { canManageJobs } : {}),
      currentUser,
      ...(currentUserId ? { currentUserId } : {}),
      ...(isVendor ? { isVendor, vendorUserId } : {}),
    }),
    [canDeleteQueries, canManageJobs, currentUser, currentUserId, isVendor, vendorUserId],
  );

  return (
    <AppShellSessionContext.Provider value={session}>{children}</AppShellSessionContext.Provider>
  );
}

export function useAppShellSession() {
  const session = useContext(AppShellSessionContext);
  if (!session) {
    throw new Error("useAppShellSession must be used within AppShellSessionProvider");
  }

  return session;
}

export function useOptionalAppShellSession() {
  return useContext(AppShellSessionContext);
}
