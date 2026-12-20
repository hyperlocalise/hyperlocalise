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
import { useState, useId } from "react";
import { useIntl } from "react-intl";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client-instance";
import type { LlmProvider } from "@/lib/database/types";
import {
  defaultModelByProvider,
  llmProviderContentEditoralog as catalog,
} from "@/lib/providers/shared/catalog";
import { capabilities } from "@/lib/providers/shared/model-preferences";
import { formatModelName } from "@/lib/models/format-model-name";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import { ProviderLogo } from "./provider-logo";
import { modelMessages as m } from "./model-picker.messages";
import type { ModelSettings } from "./model-picker";

export const visibleProviders = ["openai", "anthropic", "gemini"] as const;
export function ProviderDialog({
  organizationSlug,
  settings,
  initialProvider,
  onClose,
}: {
  organizationSlug: string;
  settings: ModelSettings;
  initialProvider?: LlmProvider;
  onClose: (choose?: boolean) => void;
}) {
  const { formatMessage: t, formatList } = useIntl();
  const [provider, setProvider] = useState(initialProvider);
  const [key, setKey] = useState("");
  const [replace, setReplace] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const id = useId();
  const client = useQueryClient();
  const connection = settings.connections.find((k) => k.provider === provider);
  const usage = capabilities.filter(
    (c) =>
      settings.preferences[c].source === "byok" && settings.preferences[c].provider === provider,
  );
  const mutation = useMutation({
    mutationFn: async (action: "save" | "remove") => {
      if (!provider) throw new Error("missing_provider");
      const route = apiClient.api.orgs[":organizationSlug"]["provider-credential"];
      const param = { organizationSlug };
      const response =
        action === "save"
          ? await route.$put({
              param,
              json: {
                provider,
                apiKey: key.trim(),
                defaultModel: defaultModelByProvider[provider],
              },
            })
          : await route.$delete({ param, query: { provider } });
      if (!response.ok) throw new Error("provider_update_failed");
      return action;
    },
    onSuccess: async (action) => {
      setKey("");
      await client.invalidateQueries({ queryKey: ["provider-credential", organizationSlug] });
      if (action === "remove") onClose();
    },
  });
  const saving = mutation.isPending;
  const saved = mutation.data === "save";
  const manage = !!connection && !replace && !saved;
  const name = provider ? catalog[provider].label : "";
  const close = () => {
    if (!saving) onClose();
  };
  if (confirm)
    return (
      <AlertDialog
        open
        onOpenChange={(open) => {
          if (!open && !saving) setConfirm(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t(m.removeTitle, { provider: name })}</AlertDialogTitle>
            <AlertDialogDescription>{t(m.removeInfo)}</AlertDialogDescription>
          </AlertDialogHeader>
          {mutation.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t(m.deleteFailed)}
            </p>
          )}
          <AlertDialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setConfirm(false)}>
              {t(m.cancel)}
            </Button>
            <Button
              variant="destructive"
              disabled={saving}
              onClick={() => mutation.mutate("remove")}
            >
              {t(m.remove)}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="sm:max-w-[476px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {provider && <ProviderLogo provider={provider} large />}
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
                : manage && usage.length
                  ? t(m.blocked, { tasks: formatList(usage.map((c) => t(m[c]))) })
                  : t(m.keyInfo, { provider: name })}
          </DialogDescription>
        </DialogHeader>
        {!provider ? (
          <div className="flex flex-col gap-1">
            {visibleProviders.map((p) => (
              <Button
                key={p}
                variant="ghost"
                className="justify-start"
                onClick={() => setProvider(p)}
              >
                <ProviderLogo provider={p} />
                {catalog[p].label}
              </Button>
            ))}
          </div>
        ) : manage || saved ? (
          <>
            <div className="rounded-lg border bg-muted px-3 py-2 text-sm">
              {connection?.maskedApiKeySuffix}
            </div>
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
                  {!usage.length && (
                    <Button variant="destructive" onClick={() => setConfirm(true)}>
                      {t(m.remove)}
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setReplace(true)}>
                    {t(m.replace)}
                  </Button>
                  {usage.length > 0 && (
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
              if (key.trim() && !saving) mutation.mutate("save");
            }}
          >
            <Field>
              <FieldLabel htmlFor={id}>{t(m.apiKey)}</FieldLabel>
              <PasswordInput
                id={id}
                autoComplete="off"
                size="lg"
                value={key}
                disabled={saving}
                aria-invalid={mutation.isError}
                aria-describedby={id + "-hint"}
                onChange={(e) => {
                  setKey(e.target.value);
                  if (mutation.isError) mutation.reset();
                }}
                placeholder={t(m.placeholder, { provider: name })}
                showLabel={t(m.showKey)}
                hideLabel={t(m.hideKey)}
              />
              <p
                id={id + "-hint"}
                role={mutation.isError ? "alert" : undefined}
                className={
                  mutation.isError ? "text-sm text-destructive" : "text-sm text-muted-foreground"
                }
              >
                {mutation.isError
                  ? t(m.keyError)
                  : t(m.validationHint, {
                      model: formatModelName(defaultModelByProvider[provider]),
                    })}
              </p>
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={close}>
                {t(m.cancel)}
              </Button>
              <Button type="submit" disabled={!key.trim() || saving}>
                {t(saving ? m.validating : m.validate)}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
