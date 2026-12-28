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
import { EyeIcon, type Icon } from "@phosphor-icons/react";

import { WORKSPACE_ROLE_ICONS } from "@/components/role-icons/role-icons";

import type { ProjectGrantRole } from "./project-sharing";
import { projectPeoplePanelMessages as messages } from "./project-sharing.messages";

export const GRANT_ROLES: ProjectGrantRole[] = ["viewer", "translator", "reviewer", "manager"];

export const ROLE_LABELS = {
  viewer: messages.roleViewer,
  translator: messages.roleTranslator,
  reviewer: messages.roleReviewer,
  manager: messages.roleManager,
} as const satisfies Record<ProjectGrantRole, typeof messages.roleViewer>;

export const ROLE_DESCRIPTIONS = {
  viewer: messages.roleViewerDescription,
  translator: messages.roleTranslatorDescription,
  reviewer: messages.roleReviewerDescription,
  manager: messages.roleManagerDescription,
} as const satisfies Record<ProjectGrantRole, typeof messages.roleViewer>;

export const ROLE_ICONS = {
  viewer: EyeIcon,
  translator: WORKSPACE_ROLE_ICONS.translator,
  reviewer: WORKSPACE_ROLE_ICONS.reviewer,
  manager: WORKSPACE_ROLE_ICONS.localization_manager,
} as const satisfies Record<ProjectGrantRole, Icon>;
