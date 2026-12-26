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
import { useState } from "react";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { ResultList } from "@/components/ui/result-list";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { useAction } from "@/hooks/use-action";

import { CredentialFields, DestinationFailure } from "../filling-forms/destination-fields";
import { cdnDestinationFormMessages as formMessages } from "../destination-form.messages";
import {
  credentialErrors,
  credentialsInput,
  EMPTY_CREDENTIALS,
  type FieldErrors,
} from "../destination-form";
import { cdnDestinationsPageContentMessages as messages } from "../destinations.messages";
import type { DestinationChange, StorageDestination } from "../destinations";

/** Replaces the saved keys. The server keeps the current ones unless the new ones work. */
export function ReplaceCredentialsDialog({
  destination,
  onClose,
  onReplace,
}: {
  destination: StorageDestination;
  onClose: () => void;
  /** Rejects with a `DestinationError` when the new keys do not work. */
  onReplace: (change: DestinationChange) => Promise<void>;
}) {
  const [draft, setDraft] = useState(EMPTY_CREDENTIALS);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const replace = useAction({
    onStart: () => setFailure(null),
    run: () => onReplace(credentialsInput(draft)),
    onFail: (_input: void, error) => setFailure({ error }),
  });
  const canSubmit = draft.accessKeyId.trim() !== "" && draft.secretAccessKey.trim() !== "";

  function submit() {
    const found = credentialErrors(draft);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      replace.start();
    }
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open && !replace.isPending) {
          onClose();
        }
      }}
      title={
        <FormattedMessage {...formMessages.replaceTitle} values={{ name: destination.name }} />
      }
      description={
        <FormattedMessage
          {...formMessages.replaceDescription}
          values={{ count: destination.activeDistributionCount ?? 0 }}
        />
      }
      showDescription
      failure={failure ? <DestinationFailure error={failure.error} /> : null}
      note={replace.isPending ? <FormattedMessage {...formMessages.testing} /> : null}
      submitLabel={
        <FormattedMessage {...(failure ? formMessages.retry : formMessages.verifyAndReplace)} />
      }
      submitDisabled={!canSubmit}
      pending={replace.isPending}
      onSubmit={submit}
    >
      <CredentialFields
        draft={draft}
        errors={errors}
        disabled={replace.isPending}
        onChange={(next) => {
          setDraft((current) => ({ ...current, ...next }));
          setErrors({});
          setFailure(null);
        }}
      />
    </FormDialog>
  );
}

const CHECKS = [messages.checkListed, messages.checkWritten, messages.checkDeleted];

/** How a check of the bucket with the saved keys went. The page starts it. */
export function TestConnectionDialog({
  destination,
  isRunning,
  failure,
  onRetry,
  onClose,
}: {
  destination: StorageDestination;
  isRunning: boolean;
  /** Why the last check failed. */
  failure: { error: unknown } | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  const isFailed = !isRunning && failure !== null;
  const isPassed = !isRunning && failure === null;

  return (
    <FormDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={
        <FormattedMessage
          {...(isPassed
            ? messages.testPassedTitle
            : isFailed
              ? messages.testFailedTitle
              : messages.testRunningTitle)}
        />
      }
      description={
        <>
          {destination.name} · {destination.bucket}
        </>
      }
      showDescription
      failure={isFailed ? <DestinationFailure isTest error={failure.error} /> : null}
      otherAction={
        isFailed ? (
          <Button type="button" variant="outline" onClick={onRetry}>
            <ArrowClockwiseIcon data-icon="inline-start" />
            <FormattedMessage {...formMessages.retry} />
          </Button>
        ) : null
      }
      closeOnly={<FormattedMessage {...messages.close} />}
    >
      {isRunning ? (
        <Row spacing="1u" alignY="center" role="status">
          <Spinner aria-hidden />
          <Text size="small">
            <FormattedMessage {...formMessages.testing} />
          </Text>
        </Row>
      ) : null}
      {isPassed ? (
        <>
          <ResultList
            lines={CHECKS.map((check) => ({
              id: check.id,
              status: "done",
              text: <FormattedMessage {...check} />,
            }))}
          />
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.publicUrlNotTested} />
          </Text>
        </>
      ) : null}
    </FormDialog>
  );
}
