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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { finishLeavingWorkspaceAction } from "@/app/auth/leave-workspace/actions";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { clearSavedRowsForSignOut } from "@/lib/harmonia/saved-rows";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { LeaveDialog } from "@/packages/workspace/managing-members/leave-dialog";

export function leaveWorkspacePreviewQueryKey(organizationSlug: string) {
  return ["leave-workspace-preview", organizationSlug] as const;
}

class LastAdminError extends Error {}

function isAlreadyLeft(error: unknown) {
  // go-svc refuses a caller who is no longer a member, for example after leaving in
  // another tab; a leave racing that one finds no membership left to remove.
  return (
    error instanceof GoSvcClientError &&
    (error.code === "organization_access_denied" || error.code === "member_not_found")
  );
}

/** Loads what stops working when the person leaves, each time it opens. */
export function LeaveWorkspaceDialog({
  open,
  organizationSlug,
  organizationName,
  isOnlyWorkspace,
  onClose,
}: {
  open: boolean;
  organizationSlug: string;
  organizationName: string;
  isOnlyWorkspace: boolean;
  onClose: () => void;
}) {
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();

  const preview = useQuery({
    queryKey: leaveWorkspacePreviewQueryKey(organizationSlug),
    queryFn: () => client.member.leavePreview(organizationSlug),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  const leave = useMutation({
    mutationFn: async () => {
      try {
        await client.member.leave(organizationSlug);
      } catch (error) {
        if (error instanceof GoSvcClientError && error.code === "last_admin_protected") {
          throw new LastAdminError("last_admin_protected", { cause: error });
        }
        if (!isAlreadyLeft(error)) {
          throw error;
        }
      }
      // The person has left; from here on only where they land can go wrong.
      let redirectTo = "/dashboard";
      try {
        ({ redirectTo } = await finishLeavingWorkspaceAction(organizationSlug));
      } catch {
        // The dashboard finds the person's next workspace on its own.
      }
      // A full load: memberships and the session cookie have changed under this page.
      if (redirectTo.startsWith("/auth/sign-out")) await clearSavedRowsForSignOut();
      window.location.assign(redirectTo);
    },
  });

  const isLastAdmin =
    preview.data?.blockedReason === "last_admin" || leave.error instanceof LastAdminError;
  // Lost access since the menu was opened, for example by leaving in another tab.
  const isNoLongerMember = isAlreadyLeft(preview.error);
  const isLeaving = leave.isPending || leave.isSuccess;
  const close = () => {
    leave.reset();
    onClose();
    // So that the next opening loads afresh. What is on screen stays while the dialog fades out.
    queryClient.removeQueries({ queryKey: leaveWorkspacePreviewQueryKey(organizationSlug) });
  };

  return (
    <LeaveDialog
      open={open}
      workspaceName={organizationName}
      isOnlyWorkspace={isOnlyWorkspace}
      impact={preview.data}
      isChecking={preview.isPending}
      checkFailed={preview.isError}
      isCheckingAgain={preview.isFetching}
      isLastAdmin={isLastAdmin}
      isNoLongerMember={isNoLongerMember}
      isLeaving={isLeaving}
      leaveFailed={leave.isError}
      onRetryCheck={() => void preview.refetch()}
      onLeave={() => leave.mutate()}
      onClose={close}
    />
  );
}
