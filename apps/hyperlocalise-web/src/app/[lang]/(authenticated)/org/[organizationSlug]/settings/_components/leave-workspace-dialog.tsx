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
import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";

import { finishLeavingWorkspaceAction } from "@/app/auth/leave-workspace/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { clearSavedRowsForSignOut } from "@/lib/harmonia/saved-rows";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";

import { leaveWorkspaceDialogMessages as messages } from "./leave-workspace-dialog.messages";
import { SignOutIcon } from "@phosphor-icons/react";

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
  // Refused as the last admin: the focused Leave button goes away, so focus moves to Cancel.
  const cancelRef = useRef<HTMLButtonElement>(null);
  const refusedAsLastAdmin = leave.error instanceof LastAdminError;
  useEffect(() => {
    if (refusedAsLastAdmin) {
      cancelRef.current?.focus();
    }
  }, [refusedAsLastAdmin]);
  const canLeave = isNoLongerMember || (Boolean(preview.data) && !preview.isFetching);
  const close = () => {
    if (isLeaving) {
      return;
    }
    leave.reset();
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      onOpenChangeComplete={(isOpen) => {
        // Once it has faded out, so the next opening loads afresh instead of showing these lists.
        if (!isOpen) {
          queryClient.removeQueries({ queryKey: leaveWorkspacePreviewQueryKey(organizationSlug) });
        }
      }}
    >
      <DialogContent showCloseButton={!isLeaving} scroll="content">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} values={{ name: organizationName }} />
          </DialogTitle>
          <DialogDescription>
            {isNoLongerMember ? null : <FormattedMessage {...messages.description} />}
            {isOnlyWorkspace && !isNoLongerMember ? (
              <>
                {" "}
                <FormattedMessage {...messages.onlyWorkspace} />
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <Rows spacing="2u" textSize="small">
          {preview.isPending ? (
            <Text tone="subtle" size="inherit" role="status">
              <FormattedMessage {...messages.checking} />
            </Text>
          ) : null}

          {isNoLongerMember ? (
            <Text size="inherit" role="alert">
              <FormattedMessage {...messages.noLongerMember} />
            </Text>
          ) : null}

          {preview.isError && !isNoLongerMember ? (
            <Row spacing="1.5u" alignX="spaceBetween" alignY="center" role="alert">
              <Text tone="critical" size="inherit">
                <FormattedMessage {...messages.checkFailed} />
              </Text>
              <Button type="button" variant="outline" size="sm" onClick={() => preview.refetch()}>
                <FormattedMessage {...messages.tryAgain} />
              </Button>
            </Row>
          ) : null}

          {isLastAdmin ? (
            <Text size="inherit" role="alert">
              <FormattedMessage {...messages.lastAdmin} />
            </Text>
          ) : null}

          {!isLastAdmin && preview.data && preview.data.apiKeys.length > 0 ? (
            <Rows tagName="section" spacing="0.75u">
              <Text weight="medium" size="inherit">
                <FormattedMessage
                  {...messages.apiKeys}
                  values={{ count: preview.data.apiKeyTotal }}
                />
              </Text>
              <List spacing="0.5u" tone="subtle">
                {preview.data.apiKeys.map((key) => (
                  <ListItem key={key.keyPrefix}>
                    <Row spacing="1u">
                      <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
                        {key.name}
                      </Text>
                      <code className="shrink-0 font-mono text-xs">{key.keyPrefix}…</code>
                    </Row>
                  </ListItem>
                ))}
                <MoreItems total={preview.data.apiKeyTotal} shown={preview.data.apiKeys.length} />
              </List>
            </Rows>
          ) : null}

          {!isLastAdmin && preview.data && preview.data.automations.length > 0 ? (
            <Rows tagName="section" spacing="0.75u">
              <Text weight="medium" size="inherit">
                <FormattedMessage
                  {...messages.automations}
                  values={{ count: preview.data.automationTotal }}
                />
              </Text>
              <List spacing="0.5u" tone="subtle">
                {preview.data.automations.map((automation) => (
                  <ListItem key={automation.id}>
                    <Text lineClamp={1} size="inherit">
                      {automation.name}
                    </Text>
                  </ListItem>
                ))}
                <MoreItems
                  total={preview.data.automationTotal}
                  shown={preview.data.automations.length}
                />
              </List>
            </Rows>
          ) : null}

          {leave.isError && !(leave.error instanceof LastAdminError) ? (
            <Text tone="critical" size="inherit" role="alert">
              <FormattedMessage {...messages.leaveFailed} />
            </Text>
          ) : null}
        </Rows>

        <DialogFooter>
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            disabled={isLeaving}
            onClick={close}
          >
            <FormattedMessage {...messages.cancel} />
          </Button>
          {/* The only admin is on the Members page already, where they can promote someone. */}
          {isLastAdmin ? null : (
            <Button
              type="button"
              variant="destructive"
              pending={isLeaving}
              pendingLabel={<FormattedMessage {...messages.leaving} />}
              disabled={!canLeave}
              onClick={() => leave.mutate()}
            >
              <SignOutIcon data-icon="inline-start" />
              <FormattedMessage {...(isNoLongerMember ? messages.continue : messages.leave)} />
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MoreItems({ total, shown }: { total: number; shown: number }) {
  if (total <= shown) {
    return null;
  }
  return (
    <ListItem>
      <FormattedMessage {...messages.moreItems} values={{ count: total - shown }} />
    </ListItem>
  );
}
