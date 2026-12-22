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
import { useId, useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";

import { cdnDestinationFormMessages as messages } from "./cdn-destination-form.messages";
import {
  blockedDistributions,
  isProbeFailure,
  MIN_KEY_LENGTH,
  probeFailureMessage,
  type CredentialsDraft,
  type FieldErrors,
} from "./cdn-destination-form-model";

export function DestinationTextField({
  label,
  help,
  error,
  value,
  disabled,
  inputMode,
  onChange,
}: {
  label: MessageDescriptor;
  help?: MessageDescriptor;
  error?: MessageDescriptor;
  value: string;
  disabled: boolean;
  inputMode?: "url";
  onChange: (value: string) => void;
}) {
  const id = useId();
  const describedBy = error ? `${id}-error` : help ? `${id}-help` : undefined;
  return (
    <Field className="gap-1.5" data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>
        <FormattedMessage {...label} />
      </FieldLabel>
      <Input
        id={id}
        value={value}
        disabled={disabled}
        inputMode={inputMode}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <FieldError id={`${id}-error`}>
          <FormattedMessage {...error} />
        </FieldError>
      ) : help ? (
        <FieldDescription id={`${id}-help`}>
          <FormattedMessage {...help} />
        </FieldDescription>
      ) : null}
    </Field>
  );
}

function SecretField({
  label,
  help,
  error,
  value,
  disabled,
  onChange,
}: {
  label: MessageDescriptor;
  help?: MessageDescriptor;
  error?: MessageDescriptor;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  const id = useId();
  const field = intl.formatMessage(label);
  return (
    <Field className="gap-1.5" data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{field}</FieldLabel>
      <PasswordInput
        id={id}
        value={value}
        disabled={disabled}
        autoComplete="new-password"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : help ? `${id}-help` : undefined}
        showLabel={intl.formatMessage(messages.showSecret, { field })}
        hideLabel={intl.formatMessage(messages.hideSecret, { field })}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <FieldError id={`${id}-error`}>
          <FormattedMessage {...error} values={{ count: MIN_KEY_LENGTH }} />
        </FieldError>
      ) : help ? (
        <FieldDescription id={`${id}-help`}>
          <FormattedMessage {...help} />
        </FieldDescription>
      ) : null}
    </Field>
  );
}

export function Disclosure({
  label,
  defaultOpen = false,
  children,
}: {
  label: MessageDescriptor;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="grid gap-3">
      <CollapsibleTrigger
        render={
          <Button type="button" variant="quiet" size="sm" className="-ms-2 justify-self-start">
            <CaretDownIcon
              data-icon="inline-start"
              className={open ? "transition-transform" : "-rotate-90 transition-transform"}
            />
            <FormattedMessage {...label} />
          </Button>
        }
      />
      <CollapsibleContent className="grid gap-4">{children}</CollapsibleContent>
    </Collapsible>
  );
}

export function CredentialFields({
  draft,
  errors,
  disabled,
  onChange,
}: {
  draft: CredentialsDraft;
  errors: FieldErrors;
  disabled: boolean;
  onChange: (next: Partial<CredentialsDraft>) => void;
}) {
  const intl = useIntl();
  const accessKeyId = useId();
  return (
    <>
      <Field className="gap-1.5" data-invalid={Boolean(errors.accessKeyId)}>
        <FieldLabel htmlFor={accessKeyId}>
          <FormattedMessage {...messages.accessKeyLabel} />
        </FieldLabel>
        <Input
          id={accessKeyId}
          value={draft.accessKeyId}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(errors.accessKeyId)}
          aria-describedby={errors.accessKeyId ? `${accessKeyId}-error` : undefined}
          onChange={(event) => onChange({ accessKeyId: event.target.value })}
        />
        {errors.accessKeyId ? (
          <FieldError id={`${accessKeyId}-error`}>
            {intl.formatMessage(errors.accessKeyId, { count: MIN_KEY_LENGTH })}
          </FieldError>
        ) : null}
      </Field>
      <SecretField
        label={messages.secretKeyLabel}
        value={draft.secretAccessKey}
        error={errors.secretAccessKey}
        disabled={disabled}
        onChange={(secretAccessKey) => onChange({ secretAccessKey })}
      />
      <Disclosure label={messages.addSessionToken} defaultOpen={draft.sessionToken.length > 0}>
        <SecretField
          label={messages.sessionTokenLabel}
          help={messages.sessionTokenHelp}
          value={draft.sessionToken}
          disabled={disabled}
          onChange={(sessionToken) => onChange({ sessionToken })}
        />
      </Disclosure>
    </>
  );
}

/** Why a check or a save failed. Nothing was saved, and what was typed stays. */
export function DestinationFailure({ error }: { error: unknown }) {
  const intl = useIntl();
  const isProbe = isProbeFailure(error);
  const distributions = blockedDistributions(error);
  return (
    <Alert announce="urgent" intent="destructive">
      <AlertTitle>
        <FormattedMessage {...(isProbe ? messages.notVerifiedTitle : messages.notSavedTitle)} />
      </AlertTitle>
      <AlertDescription>
        <p>
          {isProbe
            ? intl.formatMessage(probeFailureMessage(error))
            : goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed))}
        </p>
        {distributions.length > 0 ? (
          <p>
            <FormattedMessage
              {...messages.blockedDistributions}
              values={{ names: intl.formatList(distributions, { type: "conjunction" }) }}
            />
          </p>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
