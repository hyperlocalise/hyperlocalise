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
import { CheckIcon, EyeIcon, XCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { FailureNotice } from "@/components/ui/failure-notice";
import { useIsPhone } from "@/components/ui/use-is-phone";
import { Button } from "@/components/ui/button";
import { FormDialog, FormDialogText } from "@/components/ui/form-dialog";
import { Row } from "@/components/ui/layout/row";

import { taskAnswerMessages as messages } from "./task-answer.messages";

/** The same limit as `maxDeclineReasonLength` in go-svc. */
const MAX_REASON_LENGTH = 500;

/**
 * What the reader may answer to a task: `offered` when it was given to them and they have not
 * answered, `available` when they could claim it, `accepted` when it is theirs and they said yes.
 */
export type TaskAnswerState = "offered" | "available" | "accepted";

/** Accept and Decline on a task's page, and Give back once it is accepted. */
export function TaskAnswerActions({
  state,
  disabled,
  pending,
  onAccept,
  declining,
  onDecliningChange,
  reason,
  onReasonChange,
  declineFailed,
  onDecline,
}: {
  state: TaskAnswerState;
  disabled: boolean;
  /** An answer is on its way. */
  pending: boolean;
  onAccept: () => void;
  /** The dialog that asks why is open. */
  declining: boolean;
  onDecliningChange: (declining: boolean) => void;
  reason: string;
  onReasonChange: (reason: string) => void;
  declineFailed: boolean;
  onDecline: () => void;
}) {
  const intl = useIntl();
  // The main button is the last one in the bar of a phone.
  const isPhone = useIsPhone();
  const declineLabel = state === "accepted" ? messages.giveBack : messages.decline;

  const accept =
    state === "offered" ? (
      <Button size="sm" disabled={disabled || pending} onClick={onAccept}>
        <CheckIcon />
        <FormattedMessage {...messages.accept} />
      </Button>
    ) : null;

  return (
    <>
      {isPhone ? null : accept}
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || pending}
        onClick={() => onDecliningChange(true)}
      >
        <XCircleIcon />
        <FormattedMessage {...declineLabel} />
      </Button>
      {isPhone ? accept : null}
      <FormDialog
        open={declining}
        onOpenChange={(next) => {
          if (!pending) onDecliningChange(next);
        }}
        size="lg"
        title={
          <FormattedMessage
            {...(state === "accepted" ? messages.giveBackTitle : messages.declineTitle)}
          />
        }
        description={<FormattedMessage {...messages.declineDescription} />}
        showDescription
        failure={
          declineFailed ? (
            <FailureNotice title={intl.formatMessage(messages.declineFailed)} />
          ) : null
        }
        note={
          <Row spacing="1u" alignY="center" width="auto">
            <EyeIcon aria-hidden className="size-4 shrink-0" />
            <FormattedMessage {...messages.reasonHelp} />
          </Row>
        }
        submitIcon={<XCircleIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...declineLabel} />}
        pending={pending}
        onSubmit={onDecline}
      >
        <FormDialogText
          label={intl.formatMessage(messages.reasonLabel)}
          placeholder={intl.formatMessage(messages.reasonPlaceholder)}
          value={reason}
          maxLength={MAX_REASON_LENGTH}
          disabled={pending}
          onValueChange={onReasonChange}
        />
      </FormDialog>
    </>
  );
}
