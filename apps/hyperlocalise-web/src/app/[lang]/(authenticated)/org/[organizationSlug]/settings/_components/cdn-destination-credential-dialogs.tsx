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
import { useEffect, useId, useState, type FormEvent } from "react";
import { CheckCircleIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import type { CdnDestination } from "@/lib/go-svc/go-svc-settings-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List, ListItem } from "@/components/ui/list";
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
  const formId = useId();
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
  const canSubmit =
    !replace.isPending && draft.accessKeyId.trim() !== "" && draft.secretAccessKey.trim() !== "";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    const found = credentialErrors(draft);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      replace.mutate();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !replace.isPending) {
          onClose();
        }
      }}
    >
      <DialogContent scroll="content">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...formMessages.replaceTitle} values={{ name: destination.name }} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...formMessages.replaceDescription}
              values={{ count: destination.activeDistributionCount ?? 0 }}
            />
          </DialogDescription>
        </DialogHeader>
        <form id={formId} noValidate className="grid gap-4" onSubmit={submit}>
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
          {replace.isError ? <DestinationFailure error={replace.error} /> : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={replace.isPending} onClick={onClose}>
            <FormattedMessage {...formMessages.cancel} />
          </Button>
          <Button
            type="submit"
            form={formId}
            pending={replace.isPending}
            pendingLabel={<FormattedMessage {...formMessages.verifying} />}
            disabled={!canSubmit}
          >
            <FormattedMessage
              {...(replace.isError ? formMessages.retry : formMessages.verifyAndReplace)}
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage
              {...(test.isSuccess
                ? messages.testPassedTitle
                : test.isError
                  ? messages.testFailedTitle
                  : messages.testRunningTitle)}
            />
          </DialogTitle>
          <DialogDescription>
            {destination.name} · {destination.bucket}
          </DialogDescription>
        </DialogHeader>
        <Box display="grid" spacing="2u" aria-live="polite" aria-busy={isRunning}>
          {isRunning ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...formMessages.testing} />
            </Text>
          ) : test.isError ? (
            <DestinationFailure error={test.error} />
          ) : (
            <>
              <List spacing="1u" size="small">
                {CHECKS.map((check) => (
                  <ListItem key={check.id}>
                    <Row spacing="1u" alignY="center">
                      <CheckCircleIcon aria-hidden className="size-4 shrink-0 text-success" />
                      <FormattedMessage {...check} />
                    </Row>
                  </ListItem>
                ))}
              </List>
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.publicUrlNotTested} />
              </Text>
            </>
          )}
        </Box>
        <DialogFooter>
          {test.isError ? (
            <Button type="button" variant="outline" onClick={() => mutate()}>
              <FormattedMessage {...formMessages.retry} />
            </Button>
          ) : null}
          <Button type="button" onClick={onClose}>
            <FormattedMessage {...messages.close} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
