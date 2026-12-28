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

import { MentionReaderProvider } from "@/packages/documents/editing-markdown/mention-reader";
import type { InboxCurrentUser } from "@/packages/inbox/following-conversations/conversation";

export type AppShellSession = {
  /** The workspace has the agent in queries, and this person may run it. */
  canAskAgentInQueries?: boolean;
  canDeleteQueries: boolean;
  /** Admins and localization managers select jobs in the list to assign, cancel or delete. */
  canManageJobs?: boolean;
  /** Admins and localization managers, who alone can open the Guideline pages. */
  canManageGuidelines?: boolean;
  /** Admins, localization managers and developers, who set projects up. */
  canWriteProjects?: boolean;
  currentUser: InboxCurrentUser;
  /** An outside person who reaches only their own tasks; pages skip what is closed to them. */
  isVendor?: boolean;
  /**
   * A vendor's own user id. A vendor team's manager also sees the team's tasks given to others,
   * whose editor is not theirs to open.
   */
  vendorUserId?: string;
  /** The workspace as its people call it. */
  workspaceName?: string;
};

const AppShellSessionContext = createContext<AppShellSession | null>(null);

export function AppShellSessionProvider({
  canAskAgentInQueries = false,
  canDeleteQueries,
  canManageGuidelines = false,
  canManageJobs = false,
  canWriteProjects = false,
  children,
  currentUser,
  isVendor = false,
  vendorUserId,
  workspaceName,
}: AppShellSession & { children: ReactNode }) {
  // Present only for a vendor, so the session is unchanged for everyone else.
  const session = useMemo(
    () => ({
      canDeleteQueries,
      // Present only when true, so the session is unchanged for everyone else.
      ...(canAskAgentInQueries ? { canAskAgentInQueries } : {}),
      ...(canManageJobs ? { canManageJobs } : {}),
      ...(canManageGuidelines ? { canManageGuidelines } : {}),
      ...(canWriteProjects ? { canWriteProjects } : {}),
      currentUser,
      ...(isVendor ? { isVendor, vendorUserId } : {}),
      ...(workspaceName ? { workspaceName } : {}),
    }),
    [
      canAskAgentInQueries,
      canDeleteQueries,
      canManageGuidelines,
      canManageJobs,
      canWriteProjects,
      currentUser,
      isVendor,
      vendorUserId,
      workspaceName,
    ],
  );

  return (
    <AppShellSessionContext.Provider value={session}>
      <MentionReaderProvider userId={currentUser.id}>{children}</MentionReaderProvider>
    </AppShellSessionContext.Provider>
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
