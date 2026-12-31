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
import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { isWorkspaceOperatorRole } from "@/api/auth/policy";
import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { apiClient } from "@/lib/api-client-instance";
import { readApiError } from "@/lib/api-error";
import type { MemberRecord } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  AutomationOwnerPicker,
  type AutomationOwner,
} from "@/packages/automations/editing-automations/automation-owner-picker";
import { automationOwnerPickerMessages as messages } from "@/packages/automations/editing-automations/automation-owner-picker.messages";

function isAssignableAutomationOwner(member: MemberRecord) {
  return member.status === "active" && isWorkspaceOperatorRole(member.role);
}

function toAutomationOwner(member: MemberRecord): AutomationOwner {
  return {
    id: member.userId,
    name: member.displayName.trim() || member.email,
    email: member.email,
    userId: member.userId,
    avatarUrl: member.avatarUrl,
    isCurrentUser: member.isCurrentUser,
  };
}

/** Loads who can own an automation, and saves the one that is chosen. */
export function AutomationOwnerField({
  organizationSlug,
  automationId,
  authorUserId,
  authorName,
  disabled = false,
  failure,
}: {
  organizationSlug: string;
  automationId: string;
  authorUserId: string | null;
  authorName?: string | null;
  disabled?: boolean;
  /** Shows that the owner was not changed. The place the field is in renders its `notice`. */
  failure: FailureNoticeState;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();

  const membersQuery = useQuery({
    queryKey: ["workspace-members", organizationSlug],
    queryFn: async () => {
      try {
        return await goSvcClient.member.list(organizationSlug);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  const people = useMemo(
    () =>
      (membersQuery.data?.members ?? []).filter(isAssignableAutomationOwner).map(toAutomationOwner),
    [membersQuery.data?.members],
  );

  const saveOwner = async (nextAuthorUserId: string) => {
    const response = await apiClient.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$patch({
      param: { organizationSlug, automationId },
      json: { authorUserId: nextAuthorUserId },
    });
    if (response.status !== 200) {
      throw new Error(await readApiError(response, intl.formatMessage(messages.saveFailed)));
    }
    await queryClient.invalidateQueries({
      queryKey: ["workspace-automation", organizationSlug, automationId],
    });
    await queryClient.invalidateQueries({
      queryKey: ["workspace-automations", organizationSlug],
    });
  };

  return (
    <AutomationOwnerPicker
      people={people}
      status={membersQuery.isLoading ? "loading" : membersQuery.isError ? "failed" : "ready"}
      ownerId={authorUserId}
      ownerName={authorName}
      disabled={disabled}
      failure={failure}
      onSave={saveOwner}
    />
  );
}
