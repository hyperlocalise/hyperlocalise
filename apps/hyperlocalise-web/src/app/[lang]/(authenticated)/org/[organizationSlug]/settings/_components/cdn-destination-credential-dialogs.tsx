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
import { useEffect, useState } from "react";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { ResultList } from "@/components/ui/result-list";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import type { CdnDestination } from "@/lib/go-svc/go-svc-settings-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Row } from "@/components/ui/layout/row";

import { CredentialFields, DestinationFailure } from "./cdn-destination-fields";
import { cdnDestinationFormMessages as formMessages } from "./cdn-destination-form.messages";
import {
  credentialErrors,
  credentialsInput,
  EMPTY_CREDENTIALS,
  type FieldErrors,
} from "./cdn-destination-form-model";
import { cdnDestinationsPageContentMessages as messages } from "./cdn-destinations-page-content.messages";

/** Replaces the saved keys. The server keeps the current ones unless the new ones work. */
export function ReplaceCredentialsDialog({
  organizationSlug,
  destination,
  onClose,
  onReplaced,
}: {
  organizationSlug: string;
  destination: CdnDestination;
  onClose: () => void;
  onReplaced: () => Promise<void>;
}) {
  const { client } = useGoSvcClient();
  const [draft, setDraft] = useState(EMPTY_CREDENTIALS);
  const [errors, setErrors] = useState<FieldErrors>({});
  const replace = useMutation({
    mutationFn: () =>
      client.settings.updateCdnDestination(
        organizationSlug,
        destination.id,
        credentialsInput(draft),
      ),
    onSuccess: onReplaced,
  });
  const canSubmit = draft.accessKeyId.trim() !== "" && draft.secretAccessKey.trim() !== "";

  function submit() {
    const found = credentialErrors(draft);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      replace.mutate();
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
      failure={replace.isError ? <DestinationFailure error={replace.error} /> : null}
      note={replace.isPending ? <FormattedMessage {...formMessages.testing} /> : null}
      submitLabel={
        <FormattedMessage
          {...(replace.isError ? formMessages.retry : formMessages.verifyAndReplace)}
        />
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
          replace.reset();
        }}
      />
    </FormDialog>
  );
}

const CHECKS = [messages.checkListed, messages.checkWritten, messages.checkDeleted];

/** Checks the bucket with the saved keys as soon as it opens. */
export function TestConnectionDialog({
  organizationSlug,
  destination,
  onClose,
  onTested,
}: {
  organizationSlug: string;
  destination: CdnDestination;
  onClose: () => void;
  /** Runs after every check, because a failure is saved too. */
  onTested: () => Promise<void>;
}) {
  const { client } = useGoSvcClient();
  const test = useMutation({
    mutationFn: () => client.settings.testCdnDestination(organizationSlug, destination.id),
    onSettled: onTested,
  });
  const { mutate } = test;
  useEffect(() => mutate(), [mutate]);
  const isRunning = !test.isSuccess && !test.isError;

  return (
    <FormDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={
        <FormattedMessage
          {...(test.isSuccess
            ? messages.testPassedTitle
            : test.isError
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
      failure={test.isError ? <DestinationFailure isTest error={test.error} /> : null}
      otherAction={
        test.isError ? (
          <Button type="button" variant="outline" onClick={() => mutate()}>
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
      {test.isSuccess ? (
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
