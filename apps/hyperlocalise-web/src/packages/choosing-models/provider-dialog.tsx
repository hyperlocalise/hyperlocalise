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
import { LinkBreakIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { PasswordInput } from "@/components/ui/password-input";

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
    if (!provider || !key.trim() || busy) return;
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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle icon={provider ? <ProviderLogo provider={provider.id} large /> : undefined}>
            {provider
              ? t(
                  saved
                    ? m.connectedTitle
                    : manage
                      ? m.manageTitle
                      : replace
                        ? m.replace
                        : m.connectTitle,
                  { provider: name },
                )
              : t(m.chooseProvider)}
          </DialogTitle>
          <DialogDescription>
            {!provider
              ? t(m.providersHint)
              : saved
                ? t(m.success)
                : manage && provider.usedBy.length
                  ? t(m.blocked, { tasks: formatList(provider.usedBy) })
                  : t(m.keyInfo, { provider: name })}
          </DialogDescription>
        </DialogHeader>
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
              </Button>
            ))}
          </Rows>
        ) : manage || saved ? (
          <>
            <Box
              borderRadius="medium"
              border="standard"
              background="muted"
              paddingX="1.5u"
              paddingY="1u"
              textSize="small"
            >
              {provider.connection?.keyHint}
            </Box>
            <DialogFooter>
              {saved ? (
                <>
                  <Button variant="outline" onClick={close}>
                    {t(m.done)}
                  </Button>
                  <Button onClick={() => onClose(true)}>{t(m.choose)}</Button>
                </>
              ) : (
                <>
                  {!provider.usedBy.length && (
                    <Button variant="destructive" onClick={() => setConfirm(true)}>
                      {t(m.remove)}
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setReplace(true)}>
                    {t(m.replace)}
                  </Button>
                  {provider.usedBy.length > 0 && (
                    <Button onClick={() => onClose(true)}>{t(m.preferences)}</Button>
                  )}
                </>
              )}
            </DialogFooter>
          </>
        ) : (
          <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void save();
            }}
          >
            <Field>
              <FieldLabel htmlFor={id}>{t(m.apiKey)}</FieldLabel>
              <PasswordInput
                id={id}
                autoComplete="off"
                size="lg"
                value={key}
                disabled={busy}
                onChange={(e) => {
                  setKey(e.target.value);
                  if (failed) setStatus("idle");
                }}
                placeholder={t(m.placeholder, { provider: name })}
                showLabel={t(m.showKey)}
                hideLabel={t(m.hideKey)}
              />
              {failed ? (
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
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                {t(m.cancel)}
              </Button>
              <Button
                type="submit"
                pending={busy}
                pendingLabel={t(m.validating)}
                disabled={!key.trim()}
              >
                {t(m.validate)}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
