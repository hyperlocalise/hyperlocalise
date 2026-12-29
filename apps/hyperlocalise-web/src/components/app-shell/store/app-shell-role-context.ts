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
import { createContext, useContext } from "react";

import type { OrganizationMembershipRole } from "@/lib/database/types";

const AppShellRoleContext = createContext<OrganizationMembershipRole | null>(null);

export const AppShellRoleProvider = AppShellRoleContext.Provider;

/** The person's role in the workspace, as the shell last heard it. `null` in the vendor portal. */
export function useAppShellRole() {
  return useContext(AppShellRoleContext);
}
