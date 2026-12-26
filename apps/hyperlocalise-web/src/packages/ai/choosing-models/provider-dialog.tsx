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
import { CheckCircleIcon, KeyIcon, LinkBreakIcon, PlugIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OptionRow } from "@/components/ui/option-row";
import { PasswordInput } from "@/components/ui/password-input";

import { Text } from "@/components/ui/typography";

import { providerDialogMessages as m } from "./provider-dialog.messages";
import { ProviderLogo, type ModelProvider } from "./provider-logo";

export type ConnectableProvider<Id extends ModelProvider = ModelProvider> = {
  id: Id;
  name: string;
  /** The model a new key is checked with. Leave it out for a provider without models. */
  checkedWith?: string;
  /** Which key to use, in place of the hint about `checkedWith`. */
  keyHelp?: string;
  /** Set once a key is saved. `keyHint` is its last few characters. */
  connection?: { keyHint?: string };
  /** The tasks that run on this key. It can't be disconnected while there are any. */
  usedBy: string[];
};

/** Connects a provider's API key, replaces it or disconnects it. */
export function ProviderDialog<Id extends ModelProvider>({
  providers,
  initialProvider,
  onSave,
  onRemove,
  onClose,
}: {
  providers: ConnectableProvider<Id>[];
  /** Opens on this provider. Without it, the dialog asks which one first. */
  initialProvider?: Id;
  /** Checks and saves the key. Rejects when the key doesn't work. */
  onSave: (provider: Id, apiKey: string) => Promise<unknown>;
  onRemove: (provider: Id) => Promise<unknown>;
  /** `chooseModel` is true when the person wants to pick a model next. */
  onClose: (chooseModel?: boolean) => void;
}) {
  const { formatMessage: t, formatList } = useIntl();
  const [providerId, setProviderId] = useState(initialProvider);
  const [key, setKey] = useState("");
  const [replace, setReplace] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState<"idle" | "busy" | "failed" | "saved">("idle");
  const [showErrors, setShowErrors] = useState(false);
  const id = useId();
  const provider = providers.find((item) => item.id === providerId);
  const busy = status === "busy";
  const failed = status === "failed";
  const saved = status === "saved";
  const manage = !!provider?.connection && !replace && !saved;
  const name = provider?.name ?? "";
  const close = () => {
    if (!busy) onClose();
  };
  const save = async () => {
    if (!provider || busy) return;
    if (!key.trim()) {
      setStatus("idle");
      setShowErrors(true);
      return;
    }
    setStatus("busy");
    try {
      await onSave(provider.id, key.trim());
    } catch {
      setStatus("failed");
      return;
    }
    setKey("");
    setStatus("saved");
  };
  const remove = async () => {
    if (!provider || busy) return;
    setStatus("busy");
    try {
      await onRemove(provider.id);
    } catch {
      setStatus("failed");
      return;
    }
    onClose();
  };
  if (confirm)
    return (
      <DeleteDialog
        open
        onOpenChange={(open) => {
          if (open || busy) return;
          setConfirm(false);
          setStatus("idle");
        }}
        title={t(m.removeTitle, { provider: name })}
        description={t(m.removeInfo)}
        warning={t(m.removeWarning)}
        icon={LinkBreakIcon}
        confirmLabel={t(m.removeConfirm, { provider: name })}
        pending={busy}
        failure={
          failed ? (
            <FailureNotice
              title={t(m.deleteFailed, { provider: name })}
              reason={t(m.deleteFailedReason)}
            />
          ) : null
        }
        onConfirm={() => void remove()}
      />
    );
  const inUse = !!provider?.usedBy.length;
  const missing = showErrors && !key.trim();
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      size="lg"
      title={
        provider ? (
          <Row tagName="span" spacing="1u" alignY="center" width="auto">
            <ProviderLogo provider={provider.id} large />
            {t(
              saved
                ? m.connectedTitle
                : manage
                  ? m.manageTitle
                  : replace
                    ? m.replaceTitle
                    : m.connectTitle,
              { provider: name },
            )}
            {saved ? (
              <CheckCircleIcon aria-hidden weight="fill" className="size-5 shrink-0 text-success" />
            ) : null}
          </Row>
        ) : (
          t(m.chooseProvider)
        )
      }
      description={
        !provider
          ? t(m.providersHint)
          : saved
            ? t(m.success)
            : manage && inUse
              ? t(m.blocked, { tasks: formatList(provider.usedBy) })
              : t(m.keyInfo, { provider: name })
      }
      showDescription
      closeOnly={saved ? t(m.done) : provider ? undefined : t(m.cancel)}
      otherAction={
        saved ? (
          <Button variant="outline" onClick={() => onClose(true)}>
            {t(m.choose)}
          </Button>
        ) : !manage ? null : inUse ? (
          <Button variant="outline" onClick={() => onClose(true)}>
            {t(m.preferences)}
          </Button>
        ) : (
          <Button variant="destructive" onClick={() => setConfirm(true)}>
            <LinkBreakIcon data-icon="inline-start" />
            {t(m.remove)}
          </Button>
        )
      }
      submitIcon={
        manage ? <KeyIcon data-icon="inline-start" /> : <PlugIcon data-icon="inline-start" />
      }
      submitLabel={t(manage ? m.replace : m.validate)}
      pending={busy}
      onSubmit={() => {
        if (manage) setReplace(true);
        else void save();
      }}
    >
      {!provider ? (
        <Rows spacing="0.5u">
          {providers.map((item) => (
            <Button
              key={item.id}
              variant="ghost"
              align="start"
              onClick={() => setProviderId(item.id)}
            >
              <ProviderLogo provider={item.id} />
              {item.name}
              {item.connection ? (
                <CheckCircleIcon
                  weight="fill"
                  className="text-success"
                  aria-label={t(m.connected)}
                />
              ) : null}
            </Button>
          ))}
        </Rows>
      ) : manage || saved ? (
        <OptionRow label={t(m.apiKey)}>
          <Box paddingStart="1u">
            <Row spacing="1u" alignY="center" width="auto">
              <KeyIcon aria-hidden className="size-4 shrink-0" />
              <Text font="mono">{provider.connection?.keyHint}</Text>
            </Row>
          </Box>
        </OptionRow>
      ) : (
        <Field invalid={failed || missing}>
          <FieldLabel htmlFor={id}>{t(m.apiKey)}</FieldLabel>
          <PasswordInput
            id={id}
            autoFocus
            autoComplete="off"
            icon={<KeyIcon aria-hidden />}
            value={key}
            disabled={busy}
            aria-invalid={failed || missing || undefined}
            onChange={(e) => {
              setKey(e.target.value);
              if (failed) setStatus("idle");
            }}
            placeholder={t(m.placeholder, { provider: name })}
            showLabel={t(m.showKey)}
            hideLabel={t(m.hideKey)}
          />
          {missing ? (
            <FieldError>{t(m.keyRequired)}</FieldError>
          ) : failed ? (
            <FieldError>{t(provider.checkedWith ? m.keyError : m.keyErrorNoModel)}</FieldError>
          ) : (
            <FieldDescription>
              {provider.keyHelp ??
                (provider.checkedWith
                  ? t(m.validationHint, { model: provider.checkedWith })
                  : null)}
            </FieldDescription>
          )}
        </Field>
      )}
    </FormDialog>
  );
}
