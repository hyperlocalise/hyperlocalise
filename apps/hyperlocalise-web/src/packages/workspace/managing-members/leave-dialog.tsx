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
import { FormattedMessage, useIntl } from "react-intl";

import { AutomationsIcon } from "@/components/ui/app-icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { LoadingText } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";

import { leaveWorkspaceDialogMessages as messages } from "./leave-dialog.messages";

/** What stops working when someone leaves. The totals can be higher than what the lists hold. */
export type LeaveImpact = {
  apiKeys: { name: string; keyPrefix: string }[];
  automations: { id: string; name: string }[];
  apiKeyTotal: number;
  automationTotal: number;
};

/** Asks before someone leaves a workspace, and says what stops working. */
export function LeaveDialog({
  open,
  workspaceName,
  isOnlyWorkspace,
  impact,
  isChecking,
  checkFailed,
  isCheckingAgain,
  isLastAdmin,
  isNoLongerMember,
  isLeaving,
  leaveFailed,
  onRetryCheck,
  onLeave,
  onClose,
}: {
  open: boolean;
  workspaceName: string;
  isOnlyWorkspace: boolean;
  impact: LeaveImpact | undefined;
  isChecking: boolean;
  checkFailed: boolean;
  /** What is shown may be old, so leaving waits. */
  isCheckingAgain: boolean;
  isLastAdmin: boolean;
  /** They lost access since the menu was opened, for example by leaving in another tab. */
  isNoLongerMember: boolean;
  isLeaving: boolean;
  leaveFailed: boolean;
  onRetryCheck: () => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const canLeave = isNoLongerMember || (Boolean(impact) && !isCheckingAgain);
  const { apiKeys = [], automations = [], apiKeyTotal = 0, automationTotal = 0 } = impact ?? {};
  const more = (total: number, shown: number) =>
    total > shown ? (
      <FormattedMessage {...messages.moreItems} values={{ count: total - shown }} />
    ) : null;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={<FormattedMessage {...messages.title} values={{ name: workspaceName }} />}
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
        leaveFailed && !isLastAdmin ? (
          <FailureNotice title={intl.formatMessage(messages.leaveFailed)} />
        ) : null
      }
      onConfirm={onLeave}
    >
      {open && isChecking ? (
        <LoadingText label={<FormattedMessage {...messages.checking} />} lines={2} />
      ) : null}
      {checkFailed && !isNoLongerMember ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.checkFailed} />}
          onRetry={onRetryCheck}
          retrying={isCheckingAgain}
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
