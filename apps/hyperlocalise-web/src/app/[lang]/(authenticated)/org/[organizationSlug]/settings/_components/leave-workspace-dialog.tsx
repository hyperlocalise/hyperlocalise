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
import { KeyIcon, SignOutIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { finishLeavingWorkspaceAction } from "@/app/auth/leave-workspace/actions";
import { AutomationsIcon } from "@/components/ui/app-icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { clearSavedRowsForSignOut } from "@/lib/harmonia/saved-rows";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { leaveWorkspaceDialogMessages as messages } from "./leave-workspace-dialog.messages";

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
  const intl = useIntl();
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
  const canLeave = isNoLongerMember || (Boolean(preview.data) && !preview.isFetching);
  const close = () => {
    leave.reset();
    onClose();
    // So that the next opening loads afresh. What is on screen stays while the dialog fades out.
    queryClient.removeQueries({ queryKey: leaveWorkspacePreviewQueryKey(organizationSlug) });
  };
  const {
    apiKeys = [],
    automations = [],
    apiKeyTotal = 0,
    automationTotal = 0,
  } = preview.data ?? {};
  const more = (total: number, shown: number) =>
    total > shown ? (
      <FormattedMessage {...messages.moreItems} values={{ count: total - shown }} />
    ) : null;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !next && close()}
      title={<FormattedMessage {...messages.title} values={{ name: organizationName }} />}
      description={
        isNoLongerMember ? (
          <FormattedMessage {...messages.noLongerMember} />
        ) : (
          <>
            <FormattedMessage {...messages.description} />
            {isOnlyWorkspace ? (
              <>
                {" "}
                <FormattedMessage {...messages.onlyWorkspace} />
              </>
            ) : null}
          </>
        )
      }
      warning={
        isNoLongerMember ? null : (
          <FormattedMessage {...(isLastAdmin ? messages.lastAdmin : messages.comeBack)} />
        )
      }
      destructive={!isNoLongerMember}
      icon={SignOutIcon}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={
        <FormattedMessage
          {...(isLeaving
            ? messages.leaving
            : isNoLongerMember
              ? messages.continue
              : messages.leave)}
        />
      }
      confirmDisabled={!canLeave}
      // The only admin is on the Members page already, where they can promote someone.
      insteadOfConfirm={isLastAdmin ? null : undefined}
      pending={isLeaving}
      failure={
        leave.isError && !isLastAdmin ? (
          <FailureNotice title={intl.formatMessage(messages.leaveFailed)} />
        ) : null
      }
      onConfirm={() => leave.mutate()}
    >
      {open && preview.isPending ? (
        <Text tone="subtle" size="small" role="status">
          <FormattedMessage {...messages.checking} />
        </Text>
      ) : null}
      {preview.isError && !isNoLongerMember ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.checkFailed} />}
          onRetry={() => void preview.refetch()}
          retrying={preview.isFetching}
        />
      ) : null}
      {!isLastAdmin && apiKeys.length > 0 ? (
        <DeleteDialogAffected
          title={<FormattedMessage {...messages.apiKeys} values={{ count: apiKeyTotal }} />}
          icon={KeyIcon}
          items={apiKeys.map((key) => ({
            id: key.keyPrefix,
            name: (
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
                <Text tagName="span" size="inherit" breakBehavior="word">
                  {key.name}
                </Text>
                <Text tagName="span" size="xsmall" font="mono" tone="subtle">
                  {key.keyPrefix}…
                </Text>
              </Row>
            ),
          }))}
          note={more(apiKeyTotal, apiKeys.length)}
        />
      ) : null}
      {!isLastAdmin && automations.length > 0 ? (
        <DeleteDialogAffected
          title={<FormattedMessage {...messages.automations} values={{ count: automationTotal }} />}
          icon={AutomationsIcon}
          items={automations}
          note={more(automationTotal, automations.length)}
        />
      ) : null}
    </ConfirmDialog>
  );
}
