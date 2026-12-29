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
import type { ReactNode } from "react";

import { useWorkspaceSavedViews } from "@/components/saved-views/use-workspace-saved-views";
import type { SavedViews } from "@/packages/workspace/saving-views/saved-views-store";

import type { AutomationFilters } from "@/packages/automations/tracking-automations/tracked-automation";
import { automationsViewFormat } from "@/packages/automations/tracking-automations/automations-view-format";

/** Gives the toolbar above the automations the person's saved views. */
export function AutomationsSavedViews({
  organizationSlug,
  offersProject,
  offersType,
  filters,
  onOpen,
  children,
}: {
  organizationSlug: string;
  offersProject: boolean;
  offersType: boolean;
  filters: AutomationFilters;
  onOpen: (filters: AutomationFilters) => void;
  children: (savedViews: SavedViews) => ReactNode;
}) {
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: "automations",
    format: automationsViewFormat({ offersProject, offersType }),
    state: filters,
    onOpen,
  });
  return children(savedViews);
}
