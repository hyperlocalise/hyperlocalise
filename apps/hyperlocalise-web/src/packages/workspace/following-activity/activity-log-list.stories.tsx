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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import {
  V1_ACTIVITY_EVENT_TYPES,
  type V1ActivityEventType,
} from "@/lib/activity-log/activity-log-contract";

import { ActivityLogList, type ActivityLogItem } from "./activity-log-list";

const targetKindByEventType: Record<V1ActivityEventType, ActivityLogItem["target"]["kind"]> = {
  member_invited: "invitation",
  member_invite_resent: "invitation",
  member_invite_revoked: "invitation",
  member_joined: "membership",
  member_role_changed: "membership",
  member_removed: "membership",
  member_left: "membership",
  workspace_updated: "organization",
  workspace_archived: "organization",
  personal_access_token_created: "personal_access_token",
  personal_access_token_revoked: "personal_access_token",
  integration_connected: "integration",
  integration_disconnected: "integration",
  integration_credential_revealed: "integration",
  integration_credential_rotated: "integration",
  project_created: "project",
  project_deleted: "project",
  project_settings_changed: "project",
  project_strings_updated: "project",
  glossary_created: "glossary",
  glossary_deleted: "glossary",
  glossary_imported: "glossary",
  glossary_exported: "glossary",
  glossary_project_attached: "project",
  glossary_project_detached: "project",
  translation_memory_created: "translation_memory",
  translation_memory_deleted: "translation_memory",
  translation_memory_imported: "translation_memory",
  translation_memory_exported: "translation_memory",
  translation_memory_entries_deleted: "translation_memory",
  translation_memory_project_attached: "project",
  translation_memory_project_detached: "project",
  translation_memory_promoted: "translation_memory",
  translation_memory_action_rejected: "translation_memory",
};

const storyNow = new Date("2026-09-04T10:00:00.000Z").getTime();

const allCategoryActivityLogs: ActivityLogItem[] = V1_ACTIVITY_EVENT_TYPES.map(
  (eventType, index) => ({
    actor: {
      credentialId: index % 5 === 0 ? "key_storybook" : null,
      credentialName: index % 5 === 0 ? "CLI deploy" : null,
      displayName: index % 3 === 0 ? "Story Book" : index % 3 === 1 ? "System" : "Translation bot",
      keyPrefix: index % 5 === 0 ? "hl_abc12" : null,
      kind:
        index % 5 === 0
          ? "api_key"
          : index % 3 === 0
            ? "user"
            : index % 3 === 1
              ? "system"
              : "agent",
      userId: index % 3 === 0 || index % 5 === 0 ? "user_storybook" : null,
    },
    createdAt: new Date(storyNow - (index + 1) * 60 * 60 * 1000).toISOString(),
    eventType,
    id: `activity_${eventType}`,
    payload: eventType.includes("integration")
      ? { integrationKind: "GitHub" }
      : eventType.includes("token")
        ? { keyPrefix: "hl_prod" }
        : {},
    target: {
      displayName:
        eventType === "workspace_updated"
          ? "Hyperlocalise"
          : eventType.includes("project")
            ? "Website localization"
            : eventType.includes("glossary")
              ? "Product terminology"
              : eventType.includes("translation_memory")
                ? "Approved translations"
                : eventType.includes("integration") || eventType.includes("token")
                  ? null
                  : "Alex Johnson",
      href: "/settings",
      kind: targetKindByEventType[eventType],
    },
  }),
);

const meta = {
  title: "Packages/Workspace/Following activity/Activity log list",
  component: ActivityLogList,
  parameters: {
    layout: "padded",
  },
  args: {
    activityLogs: allCategoryActivityLogs,
    now: storyNow,
    links: { renderTarget: (href, props) => <a href={href} {...props} /> },
  },
} satisfies Meta<typeof ActivityLogList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllEventCategories: Story = {
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText(/invited a member/)).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText(/updated workspace settings/)).length).toBeGreaterThan(
      0,
    );
    await expect(
      (await canvas.findAllByText(/created a personal access token/)).length,
    ).toBeGreaterThan(0);
    await expect((await canvas.findAllByText(/connected an integration/)).length).toBeGreaterThan(
      0,
    );
    await expect((await canvas.findAllByText(/created a project/)).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText(/created a glossary/)).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText(/created translation memory/)).length).toBeGreaterThan(
      0,
    );
    await expect(await canvas.findAllByRole("listitem")).toHaveLength(
      V1_ACTIVITY_EVENT_TYPES.length,
    );
  },
};
