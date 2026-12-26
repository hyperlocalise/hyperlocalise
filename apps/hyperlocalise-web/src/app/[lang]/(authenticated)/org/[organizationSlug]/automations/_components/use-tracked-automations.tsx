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
import {
  ArrowsClockwiseIcon,
  ClockIcon,
  GithubLogoIcon,
  GoogleDriveLogoIcon,
  HandTapIcon,
  UploadSimpleIcon,
  WebhooksLogoIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useMemo } from "react";
import { useIntl } from "react-intl";

import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { AutomationsIcon, ChatIcon } from "@/components/ui/app-icons";
import {
  isContentSyncAutomation,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationTriggerConfig,
} from "@/lib/agents/workspace-automation-types";
import type { VisualWorkflowRecord } from "@/lib/visual-workflows/visual-workflow-types";
import type { TrackedAutomation } from "@/packages/automations/tracking-automations/tracked-automation";

import {
  resolveAgentAutomationSummary,
  resolveAutomationListItems,
  resolveVisualWorkflowSummary,
  resolveVisualWorkflowTriggerKind,
  type AutomationListItem,
  type VisualWorkflowTriggerKind,
} from "./automations-page-view-model";

/** The same icons the trigger menu in the editor uses. */
const TRIGGER_MODE_ICONS: Record<WorkspaceAutomationTriggerConfig["mode"], Icon> = {
  manual: HandTapIcon,
  scheduled: ClockIcon,
  github: GithubLogoIcon,
  contentful: WebhooksLogoIcon,
  source_upload: UploadSimpleIcon,
  web_chat: ChatIcon,
  google_drive: GoogleDriveLogoIcon,
};

const WORKFLOW_TRIGGER_ICONS: Record<VisualWorkflowTriggerKind, Icon> = {
  "trigger.manual": HandTapIcon,
  "trigger.scheduled": ClockIcon,
  "trigger.github": GithubLogoIcon,
  "trigger.source_upload": UploadSimpleIcon,
  "trigger.webhook": WebhooksLogoIcon,
  "trigger.job_changed": ArrowsClockwiseIcon,
};

function triggerIconOf(item: AutomationListItem): Icon {
  if (item.type === "workflow") {
    const triggerKind = resolveVisualWorkflowTriggerKind(item.workflow);
    return triggerKind ? WORKFLOW_TRIGGER_ICONS[triggerKind] : AutomationsIcon;
  }
  return isContentSyncAutomation(item.automation)
    ? ArrowsClockwiseIcon
    : TRIGGER_MODE_ICONS[item.automation.triggerConfig.mode];
}

/** The workspace's agents and workflows as one list, with the names, icons and links it shows. */
export function useTrackedAutomations({
  organizationSlug,
  projectId,
  automations,
  visualWorkflows,
}: {
  organizationSlug: string;
  projectId?: string;
  automations: WorkspaceAutomationRecord[];
  visualWorkflows: VisualWorkflowRecord[];
}): TrackedAutomation[] {
  const intl = useIntl();

  return useMemo(() => {
    const automationsBasePath = buildAutomationsPath(organizationSlug, { projectId });
    return resolveAutomationListItems(automations, visualWorkflows, projectId).map((item) => {
      const { type, id, name, status } = item;
      const TriggerIcon = triggerIconOf(item);
      const shared = {
        type,
        id,
        name,
        status,
        projectId: item.projectId,
        triggerIcon: <TriggerIcon aria-hidden className="size-4" />,
      };
      if (item.type === "workflow") {
        return {
          ...shared,
          summary: resolveVisualWorkflowSummary(intl, item.workflow),
          // The workflow list does not carry runs yet; they are on the workflow's canvas.
          lastRun: null,
          // Workflows belong to the workspace, so their address has no project in it.
          href: `${buildAutomationsPath(organizationSlug)}/visual-workflows/${id}`,
        };
      }
      return {
        ...shared,
        summary: resolveAgentAutomationSummary(intl, item.automation),
        lastRun: {
          status: item.automation.lastRunStatus ?? null,
          at: item.automation.lastRunAt ?? null,
        },
        href: `${automationsBasePath}/${id}`,
      };
    });
  }, [automations, intl, organizationSlug, projectId, visualWorkflows]);
}
